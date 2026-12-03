// gatos — the cat registry.
//
// Schema comes from the FRONTEND, which is ahead of the Supabase migrations
// (drifted live DB adds data_adocao_falecimento and mensagem).
//
// RLS translation:
//   "Gatos are viewable by everyone"             -> list/view ""
//   "Authenticated users can insert/update/delete" -> create/update/delete
//                                                   '@request.auth.id != ""'
//
// `fotos` moves from a TEXT[] of storage URLs to a proper multi-file field;
// the Phase-4 data migration rewrites the stored URLs into filenames.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users")

  const collection = new Collection({
    type: "base",
    name: "gatos",
    listRule: "",
    viewRule: "",
    createRule: '@request.auth.id != ""',
    updateRule: '@request.auth.id != ""',
    deleteRule: '@request.auth.id != ""',
    fields: [
      { type: "text", name: "nome", required: true, max: 120 },
      {
        type: "select", name: "sexo", maxSelect: 1,
        values: ["macho", "femea", "desconhecido"],
      },
      {
        type: "select", name: "status", maxSelect: 1,
        values: ["no_campus", "em_tratamento", "adotado", "falecido", "desconhecido"],
      },
      { type: "bool", name: "castrado" },
      { type: "bool", name: "vacinado" },
      { type: "date", name: "data_ultima_vacinacao" },
      { type: "text", name: "local_encontrado", max: 255 },
      { type: "text", name: "caracteristicas", max: 2000 },
      {
        type: "file", name: "fotos",
        maxSelect: 5, maxSize: 10485760,
        mimeTypes: ["image/jpeg", "image/png", "image/webp"],
        thumbs: ["300x300", "600x600"],
      },
      {
        type: "relation", name: "protetor",
        collectionId: users.id, maxSelect: 1, cascadeDelete: false,
      },
      // Drifted live-DB fields present in the frontend.
      { type: "date", name: "data_adocao_falecimento" },
      { type: "text", name: "mensagem", max: 1000 },
      { type: "autodate", name: "created", onCreate: true },
      { type: "autodate", name: "updated", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE INDEX idx_gatos_status ON gatos (status)",
      "CREATE INDEX idx_gatos_protetor ON gatos (protetor)",
      "CREATE INDEX idx_gatos_created ON gatos (created)",
    ],
  })

  app.save(collection)
}, (app) => {
  app.delete(app.findCollectionByNameOrId("gatos"))
})
