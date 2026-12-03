// carrossel_home — home page slides, admin-managed.
//
// `imagem_url` becomes a real file field. One deliberate relaxation: the
// Supabase SELECT policy (`ativo = true`) hid inactive slides from admins
// too, which made the GerenciarCarrossel page fight its own RLS; here admins
// see everything.
migrate((app) => {
  const collection = new Collection({
    type: "base",
    name: "carrossel_home",
    listRule: 'ativo = true || @request.auth.is_admin = true',
    viewRule: 'ativo = true || @request.auth.is_admin = true',
    createRule: '@request.auth.is_admin = true',
    updateRule: '@request.auth.is_admin = true',
    deleteRule: '@request.auth.is_admin = true',
    fields: [
      {
        type: "file", name: "imagem", required: true,
        maxSelect: 1, maxSize: 10485760,
        mimeTypes: ["image/jpeg", "image/png", "image/webp"],
        thumbs: ["600x600"],
      },
      { type: "text", name: "descricao", max: 500 },
      { type: "number", name: "ordem", onlyInt: true },
      { type: "bool", name: "ativo" },
      { type: "autodate", name: "created", onCreate: true },
      { type: "autodate", name: "updated", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE INDEX idx_carrossel_ordem ON carrossel_home (ordem)",
    ],
  })

  app.save(collection)
}, (app) => {
  app.delete(app.findCollectionByNameOrId("carrossel_home"))
})
