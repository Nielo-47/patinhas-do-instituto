// protetor_atividade_historico — monthly per-protetor activity snapshot.
// Written exclusively by the censo cron in pb_hooks/main.pb.js (server-side);
// the frontend only reads.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users")

  const collection = new Collection({
    type: "base",
    name: "protetor_atividade_historico",
    listRule: "",
    viewRule: "",
    createRule: '@request.auth.id != ""',
    updateRule: null,
    deleteRule: null,
    fields: [
      {
        type: "relation", name: "protetor",
        collectionId: users.id, maxSelect: 1, cascadeDelete: true, required: true,
      },
      { type: "date", name: "data_referencia", required: true },
      { type: "number", name: "gatos_cadastrados_mes", onlyInt: true, min: 0 },
      { type: "number", name: "gatos_editados_mes", onlyInt: true, min: 0 },
      { type: "number", name: "novos_protetores_cadastrados_mes", onlyInt: true, min: 0 },
      { type: "autodate", name: "created", onCreate: true },
      { type: "autodate", name: "updated", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE UNIQUE INDEX proto_hist_unique ON protetor_atividade_historico (protetor, data_referencia)",
      "CREATE INDEX idx_hist_proto_data ON protetor_atividade_historico (protetor, data_referencia DESC)",
    ],
  })

  app.save(collection)
}, (app) => {
  app.delete(app.findCollectionByNameOrId("protetor_atividade_historico"))
})
