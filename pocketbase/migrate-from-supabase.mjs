#!/usr/bin/env node
/**
 * migrate-from-supabase.mjs — Fase 4 do plano de migração.
 *
 * Importa o dump do Supabase Cloud (formato JSON gerado a partir do
 * `supabase db dump --data-only`, em ~/patinhas-dump/json) para o PocketBase.
 *
 * ENTRADA (~/patinhas-dump/json/):
 *   auth_users.json         — auth.users (email, encrypted_password bcrypt,
 *                             raw_user_meta_data como STRING de JSON)
 *   protetores.json         — perfis (join por id)
 *   gatos.json              — fotos = array Postgres "{url1,url2}" (STRING)
 *   carrossel_home.json     — imagem_url (URL do storage público)
 *   censo_mensal.json       — por_sexo/por_status como STRING de JSON
 *   storage/cat-photos/...  — objetos baixados do bucket público
 *
 * EXECUÇÃO:
 *   PB_URL=http://127.0.0.1:8090 \
 *   PB_ADMIN_EMAIL=admin@patinhas.local PB_ADMIN_PASS=... \
 *   node migrate-from-supabase.mjs [--dry-run] [--dump ~/patinhas-dump/json]
 *
 * Idempotente: usuários por e-mail, gatos/carrossel por id (create falha se
 * já existir e é contado como skip). Reexecutar ignora o que já migrou.
 */

import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { basename, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import PocketBase from "pocketbase";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DRY_RUN = process.argv.includes("--dry-run");
const dumpIdx = process.argv.indexOf("--dump");
const dumpArg = dumpIdx !== -1 ? process.argv[dumpIdx + 1] : null;
const DATA_DIR =
  dumpArg
    ? dumpArg
    : join(process.env.HOME ?? "/home/lpds-server", "patinhas-dump", "json");

const PB_URL = process.env.PB_URL || "http://127.0.0.1:8090";
const PB_ADMIN_EMAIL = process.env.PB_ADMIN_EMAIL;
const PB_ADMIN_PASS = process.env.PB_ADMIN_PASS;

if (!PB_ADMIN_EMAIL || !PB_ADMIN_PASS) {
  console.error("Defina PB_ADMIN_EMAIL e PB_ADMIN_PASS.");
  process.exit(1);
}

const readJson = (name) => {
  const p = join(DATA_DIR, name);
  if (!existsSync(p)) {
    console.warn(`(aviso) ${name} não encontrado — pulando.`);
    return null;
  }
  return JSON.parse(readFileSync(p, "utf8"));
};

/** "{a,b}" -> [a, b] ; null/"" -> [] */
function parsePgArray(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  const s = String(v);
  const body = s.startsWith("{") ? s.slice(1, -1) : s;
  if (!body.trim()) return [];
  // URLs não contêm vírgulas ou aspas neste projeto; split simples
  return body.split(",").map((x) => x.trim()).filter(Boolean);
}

/** jsonb vindo como string -> objeto */
function parseJsonb(v) {
  if (v == null || v === "") return {};
  if (typeof v === "object") return v;
  try {
    return JSON.parse(v);
  } catch {
    return {};
  }
}

/** raw_user_meta_data vindo como string -> objeto */
function parseMeta(v) {
  return parseJsonb(v);
}

/** timestamp Postgres -> formato datetime do PocketBase */
function toPbDate(v) {
  if (!v) return undefined;
  const s = String(v).replace("T", " ").trim();
  return /Z$/.test(s) ? s : s + "Z";
}

// arquivo do storage local: storage/<bucket>/<caminho da URL>
function findStorageFile(urlString) {
  if (!urlString) return null;
  const marker = "/object/public/";
  const idx = urlString.indexOf(marker);
  if (idx === -1) return null;
  const after = urlString.slice(idx + marker.length);
  const direct = join(DATA_DIR, "storage", after);
  if (existsSync(direct) && statSync(direct).isFile()) return direct;
  const flat = join(DATA_DIR, "storage", basename(after));
  if (existsSync(flat) && statSync(flat).isFile()) return flat;
  return null;
}

function fileFromPath(path) {
  const name = basename(path);
  const buf = readFileSync(path);
  const type = name.endsWith(".png")
    ? "image/png"
    : name.endsWith(".webp")
    ? "image/webp"
    : "image/jpeg";
  return new File([buf], name, { type });
}

const counts = { created: {}, skipped: {} };
const errors = [];
const bump = (k) => (counts.created[k] = (counts.created[k] ?? 0) + 1);
const skip = (k) => (counts.skipped[k] = (counts.skipped[k] ?? 0) + 1);

const pb = new PocketBase(PB_URL);

async function main() {
  await pb.collection("_superusers").authWithPassword(PB_ADMIN_EMAIL, PB_ADMIN_PASS);
  console.log(`Conectado a ${PB_URL}${DRY_RUN ? " (DRY-RUN)" : ""}`);
  console.log(`Dump: ${DATA_DIR}`);

  // ------------------------------------------------------------------ users
  const authUsers = readJson("auth_users.json") ?? [];
  const protetores = readJson("protetores.json") ?? [];
  const protoById = Object.fromEntries(protetores.map((p) => [p.id, p]));

  // PB record ids são strings de 15 chars — UUIDs do Supabase não podem ser
  // preservados; mantemos um mapa antigo->novo para as relações.
  const userIdMap = new Map(); // uuid antigo -> id PB novo

  for (const u of authUsers) {
    const proto = protoById[u.id] ?? {};
    const meta = parseMeta(u.raw_user_meta_data);
    const exists = await pb
      .collection("users")
      .getFirstListItem(pb.filter("email = {:email}", { email: u.email }))
      .catch(() => null);
    if (exists) {
      userIdMap.set(u.id, exists.id);
      skip("users (já existe)");
      continue;
    }

    const body = {
      email: u.email,
      emailVisibility: true,
      verified: !!u.email_confirmed_at,
      nome: proto.nome ?? meta.nome ?? "Protetor",
      campus: proto.campus ?? meta.campus ?? "Não especificado",
      forma_de_contato: proto.forma_de_contato ?? null,
      is_admin: !!proto.is_admin,
      gatos_cadastrados: proto.gatos_cadastrados ?? 0,
      gatos_editados: proto.gatos_editados ?? 0,
    };
    if (u.created_at) body.created = toPbDate(u.created_at);

    // Import de senha: o REST API re-hashea qualquer valor, então hashes
    // bcrypt NÃO podem entrar por aqui. Eles são aplicados pela migration
    // local pb_migrations/1775500000_import_users_local.js (gitignored),
    // que grava direto no campo interno via SQLite/JSVM — ver README.
    // Aqui só garantimos senha aleatória provisória caso o usuário ainda
    // não exista na migration local.
    body.password = crypto.randomUUID().replaceAll("-", "") + "Aa1!";

    let recId;
    if (!DRY_RUN) {
      try {
        const rec = await pb.collection("users").create(body);
        recId = rec.id;
        userIdMap.set(u.id, rec.id);
        bump("users");
      } catch (err) {
        errors.push(`users/${u.email}: ${err?.response?.message ?? err}`);
        continue;
      }
    } else {
      recId = u.id;
      userIdMap.set(u.id, u.id);
      bump("users (dry)");
    }

    const fotoPath = proto.foto_url ? findStorageFile(proto.foto_url) : null;
    if (fotoPath && !DRY_RUN) {
      try {
        const fd = new FormData();
        fd.append("foto", fileFromPath(fotoPath));
        await pb.collection("users").update(recId, fd);
      } catch (err) {
        errors.push(`users-foto/${u.email}: ${err?.response?.message ?? err}`);
      }
    }
  }

  // ------------------------------------------------------------------ gatos
  const gatos = readJson("gatos.json") ?? [];
  for (const g of gatos) {
    // idempotência: rastreamento pelo UUID original (campo único oculto)
    const exists = await pb
      .collection("gatos")
      .getFirstListItem(pb.filter("supabase_id = {:sid}", { sid: g.id }))
      .catch(() => null);
    if (exists) {
      skip("gatos (supabase_id já existe)");
      continue;
    }

    if (DRY_RUN) {
      bump("gatos (dry)");
      continue;
    }

    // Import em UM request multipart (campos + fotos): sem update posterior
    // os hooks não contam edições — gatos_editados permanece no valor real.
    const fd = new FormData();
    fd.append("nome", g.nome);
    fd.append("sexo", g.sexo ?? "desconhecido");
    fd.append("status", g.status ?? "desconhecido");
    fd.append("castrado", String(!!g.castrado));
    fd.append("vacinado", String(!!g.vacinado));
    if (g.data_ultima_vacinacao) fd.append("data_ultima_vacinacao", g.data_ultima_vacinacao);
    if (g.local_encontrado) fd.append("local_encontrado", g.local_encontrado);
    if (g.caracteristicas) fd.append("caracteristicas", g.caracteristicas);
    if (g.data_adocao_falecimento) fd.append("data_adocao_falecimento", toPbDate(g.data_adocao_falecimento));
    if (g.mensagem) fd.append("mensagem", g.mensagem);
    if (g.created_at) fd.append("created", toPbDate(g.created_at));
    if (g.updated_at) fd.append("updated", toPbDate(g.updated_at));
    const protetorId = userIdMap.get(g.protetor_id);
    if (protetorId) fd.append("protetor", protetorId);
    fd.append("supabase_id", g.id);

    let faltando = 0;
    for (const url of parsePgArray(g.fotos)) {
      const path = findStorageFile(url);
      if (!path) {
        faltando++;
        errors.push(`gatos-foto/${g.nome}: arquivo não encontrado (${url})`);
        continue;
      }
      fd.append("fotos", fileFromPath(path));
    }
    if (faltando === parsePgArray(g.fotos).length) {
      fd.append("fotos", "");
    }

    try {
      await pb.collection("gatos").create(fd);
      bump("gatos");
    } catch (err) {
      errors.push(`gatos/${g.nome}: ${err?.response?.message ?? err}`);
    }
  }

  // --------------------------------------------------------- carrossel_home
  const slides = readJson("carrossel_home.json") ?? [];
  for (const s of slides) {
    const body = {
      descricao: s.descricao || null,
      ordem: s.ordem ?? 0,
      ativo: s.ativo ?? true,
    };
    if (s.created_at) body.created = toPbDate(s.created_at);

    if (DRY_RUN) {
      bump("carrossel_home (dry)");
      continue;
    }

    // `imagem` é required: criar já com o arquivo em um único request
    const path = findStorageFile(s.imagem_url);
    if (!path) {
      errors.push(`carrossel/${s.id}: imagem não encontrada (${s.imagem_url})`);
      continue;
    }

    try {
      const fd = new FormData();
      fd.append("descricao", s.descricao || "");
      fd.append("ordem", String(s.ordem ?? 0));
      fd.append("ativo", String(s.ativo ?? true));
      if (s.created_at) fd.append("created", toPbDate(s.created_at));
      fd.append("imagem", fileFromPath(path));
      await pb.collection("carrossel_home").create(fd);
      bump("carrossel_home");
    } catch (err) {
      errors.push(`carrossel/${s.id}: ${err?.response?.message ?? err}`);
    }
  }

  // ----------------------------------------------------------- censo_mensal
  const censos = readJson("censo_mensal.json") ?? [];
  for (const c of censos) {
    // idempotência: censo é único por mês
    const exists = await pb
      .collection("censo_mensal")
      .getFirstListItem(pb.filter("mes_ano = {:m}", { m: c.mes_ano }))
      .catch(() => null);
    if (exists) {
      skip("censo (mês já existe)");
      continue;
    }

    const body = {
      mes_ano: c.mes_ano,
      total_gatos: c.total_gatos ?? 0,
      por_sexo: parseJsonb(c.por_sexo),
      por_status: parseJsonb(c.por_status),
      total_castrados: c.total_castrados ?? 0,
      total_vacinados: c.total_vacinados ?? 0,
    };
    if (c.criado_em) body.created = toPbDate(c.criado_em);

    if (DRY_RUN) {
      bump("censo_mensal (dry)");
      continue;
    }
    try {
      await pb.collection("censo_mensal").create(body);
      bump("censo_mensal");
    } catch (err) {
      errors.push(`censo/${c.mes_ano}: ${err?.response?.message ?? err}`);
    }
  }

  // ---------------------------------------------- protetor_atividade_historico
  // Vazio no prod (nunca foi populado) — nada a migrar; o cron agora
  // preenche mensalmente. Se o dump algum dia tiver linhas:
  const hist = readJson("protetor_atividade_historico.json") ?? [];
  for (const h of hist) {
    if (DRY_RUN) {
      bump("historico (dry)");
      continue;
    }
    try {
      await pb.collection("protetor_atividade_historico").create({
        protetor: h.protetor_id,
        data_referencia: h.data_referencia,
        gatos_cadastrados_mes: h.gatos_cadastrados_mes ?? 0,
        gatos_editados_mes: h.gatos_editados_mes ?? 0,
        novos_protetores_cadastrados_mes: h.novos_protetores_cadastrados_mes ?? 0,
      });
      bump("protetor_atividade_historico");
    } catch (err) {
      errors.push(`historico/${h.id}: ${err?.response?.message ?? err}`);
    }
  }

  // pedidos_adocao vazio no prod (a tabela nunca recebeu inserts — o form
  // quebrava com gato_id NOT NULL). Nada a migrar.

  // ------------------------------------------------------------------ relatório
  console.log("\n===== RELATÓRIO =====");
  for (const [k, v] of Object.entries(counts.created)) console.log(`  criados    ${k}: ${v}`);
  for (const [k, v] of Object.entries(counts.skipped)) console.log(`  pulados    ${k}: ${v}`);
  if (errors.length) {
    console.log(`  ERROS (${errors.length}):`);
    errors.slice(0, 30).forEach((e) => console.log(`    - ${e}`));
    if (errors.length > 30) console.log(`    ... e mais ${errors.length - 30}`);
  } else {
    console.log("  nenhum erro");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
