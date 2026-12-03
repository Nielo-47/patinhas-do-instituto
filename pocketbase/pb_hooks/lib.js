// pb_hooks/lib.js — shared helpers, loaded with require() inside handlers.
//
// IMPORTANT (PocketBase JSVM): every hook handler is serialized and executed
// in an isolated context, so top-level functions declared in the .pb.js file
// are NOT visible inside handlers. Shared code must live here and be pulled
// with `require(`${__hooks}/lib.js`)` inside each handler. Modules use a
// shared registry: keep everything stateless.
//
// Pure helpers only — no $app state, no module-level caches.

const GATO_EDITABLE_FIELDS = [
  "nome", "sexo", "status", "castrado", "vacinado",
  "data_ultima_vacinacao", "local_encontrado", "caracteristicas",
  "mensagem", "data_adocao_falecimento",
]

function isPrivileged(e) {
  if (e.hasSuperuserAuth()) return true
  // NOTE: `isNew` is a Go method exposed to the JSVM — it must be called,
  // `record.isNew()`, not read as a property.
  return !!e.auth && !e.auth.isNew() && e.auth.getBool("is_admin")
}

function bumpProtetor(userId, field, delta) {
  if (!userId) return
  let user
  try {
    user = $app.findRecordById("users", userId)
  } catch {
    return
  }
  const next = user.getInt(field) + delta
  user.set(field, next < 0 ? 0 : next)
  try {
    $app.save(user)
  } catch (err) {
    console.log("contador nao atualizado para", userId, field, err)
  }
}

function gatoMudouConteudo(o, f) {
  for (const k of GATO_EDITABLE_FIELDS) {
    if (JSON.stringify(o.get(k)) !== JSON.stringify(f.get(k))) return true
  }
  return JSON.stringify(o.get("fotos")) !== JSON.stringify(f.get("fotos"))
}

function pad2(n) {
  return n < 10 ? "0" + n : "" + n
}

// PocketBase datetimes sort lexicographically in "YYYY-MM-DD HH:MM:SS.mmmZ"
// format; comparisons must use that shape (no "T").
function pbDate(d) {
  return (
    d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate()) +
    " " + pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes()) + ":" +
    pad2(d.getUTCSeconds()) + ".000Z"
  )
}

function firstOfMonth(d) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
}

function countGatos(exprs) {
  return $app.countRecords.apply(null, ["gatos"].concat(exprs))
}

function sendAdoptionEmail(pedido, nomeGato) {
  const key = $os.getenv("RESEND_API_KEY")
  if (!key) {
    console.log("RESEND_API_KEY ausente - e-mail de adocao nao enviado")
    return
  }

  const candidato = pedido.getString("nome_candidato")
  const contato = pedido.getString("contato_candidato")

  try {
    $http.send({
      url: "https://api.resend.com/emails",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key,
      },
      body: JSON.stringify({
        from: "Patinhas do Instituto <onboarding@resend.dev>",
        to: ["patinhasdoinstituto@gmail.com"],
        subject: "Novo Pedido de Adocao Recebido",
        html:
          "<h2>Novo Pedido de Adocao</h2>" +
          "<p><strong>Gato:</strong> " + nomeGato + "</p>" +
          "<p><strong>Nome do Candidato:</strong> " + candidato + "</p>" +
          "<p><strong>Contato:</strong> " + contato + "</p>" +
          "<p>Acesse o sistema para visualizar mais detalhes e gerenciar este pedido.</p>",
      }),
    })
  } catch (err) {
    // The adoption request itself succeeded; e-mail delivery is best-effort.
    console.log("falha ao enviar e-mail de adocao:", err)
  }
}

module.exports = {
  GATO_EDITABLE_FIELDS,
  isPrivileged,
  bumpProtetor,
  gatoMudouConteudo,
  pad2,
  pbDate,
  firstOfMonth,
  countGatos,
  sendAdoptionEmail,
}
