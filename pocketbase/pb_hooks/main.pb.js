// pb_hooks/main.pb.js — server-side logic for Patinhas do Instituto.
//
// Replaces, all at once:
//   * the `notificar-adocao` edge function        (Resend e-mail below)
//   * the `censo-mensal` edge function + pg_cron  (cronAdd below)
//   * the drifted `registrar_censo_mensal` SQL    (cron body below)
//   * parts of the RLS that needed write-guards   (users create/update)
//
// NOTE (PocketBase JSVM): every handler below runs in an isolated context,
// so shared helpers are pulled with require(`${__hooks}/lib.js`) — a plain
// top-level `function` declared in this file is NOT visible inside handlers.
//
// NOTE: `gatos_editados_mes` semantics. The drifted SQL function is only
// recoverable from the production dump; until it is extracted and compared,
// this implementation follows the visible contract: cumulative
// gatos_editados on the protetor, a monthly scratch counter reset by the
// cron, and per-month gatos_cadastrados computed from record `created`.

// ---------------------------------------------------------------------------
// users — protect hook-managed fields
// ---------------------------------------------------------------------------

// Sign-up is public (anyone could create an account); the admin flag and the
// activity counters must not come in through the door.
onRecordCreateRequest((e) => {
  const lib = require(`${__hooks}/lib.js`)
  if (!lib.isPrivileged(e)) {
    e.record.set("is_admin", false)
  }
  e.record.set("gatos_cadastrados", 0)
  e.record.set("gatos_editados", 0)
  e.record.set("gatos_editados_mes", 0)
  e.next()
}, "users")

// Counter fields are owned by the gatos hooks; strip them from user
// submitted updates (superusers bypass: migrations/correções precisam
// ajustar os contadores direto).
onRecordUpdateRequest((e) => {
  if (e.hasSuperuserAuth()) return e.next()
  const orig = e.record.original()
  e.record.set("gatos_cadastrados", orig.getInt("gatos_cadastrados"))
  e.record.set("gatos_editados", orig.getInt("gatos_editados"))
  e.record.set("gatos_editados_mes", orig.getInt("gatos_editados_mes"))
  e.record.set("is_admin", orig.getBool("is_admin"))
  e.next()
}, "users")

// ---------------------------------------------------------------------------
// gatos — ownership stamping + activity counters (server-side, replacing
// whatever the drifted SQL was doing monthly)
// ---------------------------------------------------------------------------

onRecordCreateRequest((e) => {
  // The old frontend never set protetor_id; stamp the author here.
  // NOTE: `isNew` is a method in the JSVM — call it.
  if (!e.record.get("protetor") && e.auth && !e.auth.isNew()) {
    e.record.set("protetor", e.auth.id)
  }
  // The old SQL had DB-level defaults; PB select/bool fields don't.
  if (!e.record.get("sexo")) e.record.set("sexo", "desconhecido")
  if (!e.record.get("status")) e.record.set("status", "no_campus")
  e.next()
}, "gatos")

onRecordAfterCreateSuccess((e) => {
  const lib = require(`${__hooks}/lib.js`)
  lib.bumpProtetor(e.record.get("protetor"), "gatos_cadastrados", 1)
  e.next()
}, "gatos")

// Count a real edit only when a domain field actually changed (no-op saves
// and pure photo re-uploads of identical names do not count).
onRecordAfterUpdateSuccess((e) => {
  const lib = require(`${__hooks}/lib.js`)
  const o = e.record.original()
  const f = e.record.fresh()
  if (lib.gatoMudouConteudo(o, f)) {
    lib.bumpProtetor(f.get("protetor"), "gatos_editados", 1)
    lib.bumpProtetor(f.get("protetor"), "gatos_editados_mes", 1)
  }
  e.next()
}, "gatos")

onRecordAfterDeleteSuccess((e) => {
  const lib = require(`${__hooks}/lib.js`)
  lib.bumpProtetor(e.record.get("protetor"), "gatos_cadastrados", -1)
  e.next()
}, "gatos")

// ---------------------------------------------------------------------------
// pedidos_adocao — adoption request notification (was the notificar-adocao
// edge function: same Resend payload, now hooked to record creation so the
// e-mail can never be skipped by a failed second HTTP call).
// ---------------------------------------------------------------------------

onRecordAfterCreateSuccess((e) => {
  const lib = require(`${__hooks}/lib.js`)

  let nomeGato = "(gato)"
  try {
    nomeGato = $app.findRecordById("gatos", e.record.get("gato")).get("nome") || nomeGato
  } catch {}

  lib.sendAdoptionEmail(e.record, nomeGato)
  e.next()
}, "pedidos_adocao")

// Default status (the old SQL default was 'Pendente').
onRecordCreateRequest((e) => {
  if (!e.record.get("status")) e.record.set("status", "Pendente")
  e.next()
}, "pedidos_adocao")

// ---------------------------------------------------------------------------
// censo-mensal — monthly snapshot, replaces the edge function + pg_cron job
// + GitHub keep-alive workflow.
// Runs 00:00 UTC on the 1st, snapshotting the PREVIOUS month.
// ---------------------------------------------------------------------------

cronAdd("censo-mensal", "0 0 1 * *", () => {
  const lib = require(`${__hooks}/lib.js`)

  const now = new Date()
  const monthStart = lib.firstOfMonth(now)
  monthStart.setUTCMonth(monthStart.getUTCMonth() - 1)
  const monthEnd = lib.firstOfMonth(now)
  const start = lib.pbDate(monthStart)
  const end = lib.pbDate(monthEnd)
  const mesAno = monthStart.getUTCFullYear() + "-" + lib.pad2(monthStart.getUTCMonth() + 1) + "-01"

  const novosProtetores = $app.countRecords(
    "users",
    $dbx.exp("created >= {:start} && created < {:end}", { start, end })
  )

  const porSexo = {}
  for (const v of ["macho", "femea", "desconhecido"]) {
    porSexo[v] = lib.countGatos([$dbx.exp("sexo = {:v}", { v })])
  }
  const porStatus = {}
  // Paridade com criar_censo_mensal() do prod: 'falecido' fica fora do
  // breakdown (continua contado no total).
  for (const v of ["no_campus", "em_tratamento", "adotado", "desconhecido"]) {
    porStatus[v] = lib.countGatos([$dbx.exp("status = {:v}", { v })])
  }

  // Upsert the aggregate snapshot (idempotent per month).
  let censo = null
  try {
    censo = $app.findFirstRecordByFilter("censo_mensal", "mes_ano = {:m}", { m: mesAno })
  } catch {}
  if (!censo) {
    censo = new Record($app.findCollectionByNameOrId("censo_mensal"))
    censo.set("mes_ano", mesAno)
  }
  censo.set("total_gatos", $app.countRecords("gatos"))
  censo.set("por_sexo", porSexo)
  censo.set("por_status", porStatus)
  censo.set("total_castrados", lib.countGatos([$dbx.exp("castrado = true")]))
  censo.set("total_vacinados", lib.countGatos([$dbx.exp("vacinado = true")]))
  $app.save(censo)

  // Per-protetor historico + reset of the monthly edit scratch counter.
  const protetores = $app.findRecordsByFilter("users", "", "-created", 0, 0)
  for (const p of protetores) {
    const cadastradosMes = $app.countRecords(
      "gatos",
      $dbx.exp("protetor = {:pid} && created >= {:start} && created < {:end}", {
        pid: p.id, start, end,
      })
    )
    const editadosMes = p.getInt("gatos_editados_mes")

    let hist = null
    try {
      hist = $app.findFirstRecordByFilter(
        "protetor_atividade_historico",
        "protetor = {:pid} && data_referencia = {:d}",
        { pid: p.id, d: mesAno }
      )
    } catch {}
    if (!hist) {
      hist = new Record($app.findCollectionByNameOrId("protetor_atividade_historico"))
      hist.set("protetor", p.id)
      hist.set("data_referencia", mesAno)
    }
    hist.set("gatos_cadastrados_mes", cadastradosMes)
    hist.set("gatos_editados_mes", editadosMes)
    hist.set("novos_protetores_cadastrados_mes", novosProtetores)
    $app.save(hist)

    if (editadosMes > 0) {
      p.set("gatos_editados_mes", 0)
      $app.save(p)
    }
  }

  console.log("censo mensal registrado para", mesAno)
})
