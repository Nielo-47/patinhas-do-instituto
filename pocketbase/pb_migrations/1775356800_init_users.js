// users — replaces both `auth.users` and the `protetores` table.
//
// The PB system auth collection is extended with the protetor profile fields,
// so the `handle_new_user` trigger and its profile-sync dance disappear:
// the auth record IS the profile.
//
// RLS translation (Supabase -> PB):
//   "viewable by everyone"                    -> list/view rules ""
//   "insert own profile"                      -> create rule "" (signup)
//   "update own profile"                      -> update rule (admin OR self)
//   delete was missing in the old RLS          -> delete rule (admin OR self)
//
// `is_admin` and the activity counters are hidden / hook-managed; see
// pb_hooks/main.pb.js. `authRule: verified = true` reproduces Supabase's
// "email must be confirmed before login".
migrate((app) => {
  const users = app.findCollectionByNameOrId("users")

  // Drop PB's default fields that this app doesn't use.
  users.fields.removeByName("name")
  users.fields.removeByName("avatar")

  users.fields.add(new Field({
    type: "text", name: "nome", required: true, max: 120,
  }))
  users.fields.add(new Field({
    type: "text", name: "campus", required: true, max: 120,
  }))
  users.fields.add(new Field({
    type: "text", name: "forma_de_contato", max: 255,
  }))
  users.fields.add(new Field({
    type: "file", name: "foto",
    maxSelect: 1, maxSize: 5242880,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
    thumbs: ["120x120"],
  }))
  // Public read (como no RLS antigo, que os expunha a todos); a ESCRITA é
  // protegida pelos hooks em pb_hooks/main.pb.js.
  users.fields.add(new Field({
    type: "bool", name: "is_admin",
  }))
  users.fields.add(new Field({
    type: "number", name: "gatos_cadastrados", onlyInt: true, min: 0,
  }))
  users.fields.add(new Field({
    type: "number", name: "gatos_editados", onlyInt: true, min: 0,
  }))
  // Monthly scratch counter the censo cron reads and resets.
  users.fields.add(new Field({
    type: "number", name: "gatos_editados_mes", onlyInt: true, min: 0, hidden: true,
  }))

  users.listRule = ""
  users.viewRule = ""
  users.createRule = ""
  users.updateRule = 'id = @request.auth.id || @request.auth.is_admin = true'
  users.deleteRule = 'id = @request.auth.id || @request.auth.is_admin = true'

  users.authRule = "verified = true"
  users.authAlert.enabled = false
  users.otp.enabled = false
  users.mfa.enabled = false
  // Sessions: 30 days (Supabase refresh tokens lived long; the SPA relies on
  // a persistent login).
  users.authToken.duration = 2592000

  // E-mails in pt-BR, pointing at the SPA routes instead of PB's built-in
  // confirmation pages.
  users.verificationTemplate.subject = "Confirme seu e-mail - Patinhas do Instituto"
  users.verificationTemplate.body =
    "<p>Olá,</p>\n" +
    "<p>Obrigado por fazer parte da Patinhas do Instituto!</p>\n" +
    "<p>Clique no botão abaixo para confirmar seu e-mail e ativar sua conta.</p>\n" +
    "<p>\n  <a class=\"btn\" href=\"{APP_URL}/confirmar-email?token={TOKEN}\" target=\"_blank\" rel=\"noopener\">Confirmar e-mail</a>\n</p>\n" +
    "<p><i>Se você não se cadastrou recentemente, ignore este e-mail.</i></p>\n" +
    "<p>\n  Abraços,<br/>\n  Patinhas do Instituto\n</p>"

  users.resetPasswordTemplate.subject = "Redefinição de senha - Patinhas do Instituto"
  users.resetPasswordTemplate.body =
    "<p>Olá,</p>\n" +
    "<p>Clique no botão abaixo para redefinir a sua senha.</p>\n" +
    "<p>\n  <a class=\"btn\" href=\"{APP_URL}/redefinir-senha?token={TOKEN}\" target=\"_blank\" rel=\"noopener\">Redefinir senha</a>\n</p>\n" +
    "<p><i>Se você não solicitou a redefinição, ignore este e-mail.</i></p>\n" +
    "<p>\n  Abraços,<br/>\n  Patinhas do Instituto\n</p>"

  app.save(users)

  // App identity used in e-mail placeholders ({APP_NAME} / {APP_URL}).
  const settings = app.settings()
  settings.meta.appName = "Patinhas do Instituto"
  settings.meta.appURL = "https://patinhasdoinstituto.vercel.app"
  settings.meta.senderName = "Patinhas do Instituto"
  app.save(settings)
}, (app) => {
  // No-op: the users collection is system-owned; the down migration would
  // only strip fields, which is never desirable in production.
})
