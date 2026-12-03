// pedidos_adocao — public adoption requests, protetor-managed status.
//
// The old frontend inserted `id: <gato id>` and relied on drifted prod
// plumbing to link the gato; here the relation is explicit (`gato` field),
// and FormularioAdocao sets it. One deviation from the SQL migrations:
// `status` values in the frontend are Pendente/Aprovado/Rejeitado.
//
// RLS translation:
//   anonymous create, authenticated view/update, no delete
migrate((app) => {
  const gatos = app.findCollectionByNameOrId("gatos")

  const collection = new Collection({
    type: "base",
    name: "pedidos_adocao",
    listRule: '@request.auth.id != ""',
    viewRule: '@request.auth.id != ""',
    createRule: "",
    updateRule: '@request.auth.id != ""',
    deleteRule: null,
    fields: [
      {
        type: "relation", name: "gato",
        collectionId: gatos.id, maxSelect: 1, cascadeDelete: true, required: true,
      },
      { type: "text", name: "nome_candidato", required: true, max: 120 },
      { type: "text", name: "contato_candidato", required: true, max: 255 },
      { type: "bool", name: "termo_compromisso_aceito" },
      {
        type: "select", name: "status", maxSelect: 1,
        values: ["Pendente", "Aprovado", "Rejeitado"],
      },
      { type: "autodate", name: "created", onCreate: true },
      { type: "autodate", name: "updated", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE INDEX idx_pedidos_gato ON pedidos_adocao (gato)",
      "CREATE INDEX idx_pedidos_created ON pedidos_adocao (created)",
    ],
  })

  app.save(collection)
}, (app) => {
  app.delete(app.findCollectionByNameOrId("pedidos_adocao"))
})
