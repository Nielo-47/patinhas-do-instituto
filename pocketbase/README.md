# PocketBase — Patinhas do Instituto

Backend único substituindo o Supabase (Postgres + GoTrue + Storage + Edge
Functions + pg_cron). Um binário, um volume (`pb_data/`), um container.

```
Vercel SPA ──► funnel-patinhas (tailscale) ──► patinhas-pocketbase:8090
```

## Estrutura

| Caminho | Papel |
|---|---|
| `pb_migrations/` | Schema versionado (collections, regras, índices) — aplicado automaticamente no boot |
| `pb_hooks/main.pb.js` | Lógica de servidor: proteção de campos, contadores, e-mail de adoção, cron do censo |
| `pb_hooks/lib.js` | Helpers compartilhados (`require()` dentro dos handlers — handlers PB rodam em contexto isolado) |
| `pb_data/` | SQLite + arquivos + backups (**gitignored**, nunca versionar) |
| `Dockerfile` | PB v0.40.6 com checksum fixado |
| `migrate-from-supabase.mjs` | Migração de dados (Fase 4) |

## Como subir

```sh
cd pocketbase
cp .env.example .env          # preencha RESEND_API_KEY
docker compose up -d --build

# superuser (primeira vez) — a senha fica no .env (gitignored)
docker exec patinhas-pocketbase /usr/local/bin/pocketbase \
  superuser upsert admin@patinhas.local "$(grep PB_SUPERUSER_PASS .env | cut -d= -f2)" --dir=/pb_data
```

- API: `http://127.0.0.1:8090/api/`
- Dashboard: `http://127.0.0.1:8090/_/` (superuser)

## Configuração pós-install (Dashboard)

1. **SMTP** (Settings > Mail settings) — sem isso e-mails de confirmação/
   redefinição não saem. Pode usar SMTP do Resend: `smtp.resend.com`,
   usuário `resend`, senha = API key.
2. **RESEND_API_KEY** no `pocketbase/.env` — e-mail de novo pedido de adoção.

## Cutover (após migração de dados)

1. Descomente `networks: [students]` no `docker-compose.yml` e `docker compose up -d`.
2. Edite `hub/core/funnel-students/patinhas/serve.json`: proxy
   `http://patinhas-caddy:80` → `http://patinhas-pocketbase:8090`.
3. Vercel: env `VITE_PB_URL` = URL pública do funnel (HTTPS).
4. Desabilitar `.github/workflows/supabase-keep-alive.yml` (o pausar do
   projeto cloud agora é desejado).
5. Após o período de rollback, apagar o projeto Supabase Cloud.

## Migração de dados (Fase 4)

Exportar do Supabase Cloud para `pocketbase/migration-data/`:

```sql
-- via SQL editor (exportar cada um como JSON):
select json_agg(t) from (select * from auth.users) t;        -- users.json
select json_agg(t) from (select * from protetores) t;        -- protetores.json
select json_agg(t) from (select * from gatos) t;             -- gatos.json
select json_agg(t) from (select * from pedidos_adocao) t;    -- pedidos_adocao.json
select json_agg(t) from (select * from carrossel_home) t;    -- carrossel_home.json
select json_agg(t) from (select * from protetor_atividade_historico) t;
select json_agg(t) from (select * from censo_mensal) t;
```

Arquivos do storage (buckets `cat-photos` e `protetor-photos`) →
`pocketbase/migration-data/storage/` preservando o caminho
(`cat-photos/<id>/<arquivo>`). Depois:

```sh
PB_URL=http://127.0.0.1:8090 \
PB_ADMIN_EMAIL=... PB_ADMIN_PASS=... \
node migrate-from-supabase.mjs
```

Senhas: o PocketBase re-hashea qualquer valor enviado via API, então os
hashes bcrypt originais são aplicados pela migration local
`pb_migrations/1775500000_import_users_local.js` (gitignored — contém os
hashes do dump). Ela grava direto no campo `password` do SQLite e inclui um
usuário de teste com hash conhecido para validar o mecanismo (removido no
down). Fluxo: rodar o migrate script → rodar essa migration (restart do
container) → conferir login.

## Notas de implementação

- `users` = `protetores`: perfil vive no registro de auth (sem trigger).
- `is_admin` e contadores: leitura pública, escrita só via hooks/superuser.
- Status/sexo com defaults no hook (PB não tem default em campo select).
- Fotos: campo `file` do registro (não bucket); URLs
  `/api/files/<collection>/<record>/<arquivo>`.
- Censo mensal: `cronAdd("censo-mensal", "0 0 1 * *")` — snapshot do mês
  anterior em `censo_mensal` + `protetor_atividade_historico`; semanticamente
  substitui o `registrar_censo_mensal` driftado (recuperar a função original
  do dump e conferir os critérios exatos).
- **Handlers PB rodam em contexto isolado**: funções top-level do `main.pb.js`
  não são visíveis dentro dos handlers; compartilhe via `require(lib.js)`.
- `record.isNew()` é MÉTODO no JSVM (não propriedade).
