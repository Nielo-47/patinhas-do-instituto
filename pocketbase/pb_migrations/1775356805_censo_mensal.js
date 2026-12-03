// censo_mensal — monthly aggregate snapshot powering the Graficos page.
// This table existed only in the drifted production DB (never in migrations).
// Server-side writes only (cron); public read.
migrate((app) => {
  const collection = new Collection({
    type: "base",
    name: "censo_mensal",
    listRule: "",
    viewRule: "",
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      { type: "text", name: "mes_ano", required: true, max: 10 },
      { type: "number", name: "total_gatos", onlyInt: true, min: 0 },
      { type: "json", name: "por_sexo", maxSize: 2000 },
      { type: "json", name: "por_status", maxSize: 2000 },
      { type: "number", name: "total_castrados", onlyInt: true, min: 0 },
      { type: "number", name: "total_vacinados", onlyInt: true, min: 0 },
      { type: "autodate", name: "created", onCreate: true },
      { type: "autodate", name: "updated", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE UNIQUE INDEX censo_mes_unique ON censo_mensal (mes_ano)",
    ],
  })

  app.save(collection)
}, (app) => {
  app.delete(app.findCollectionByNameOrId("censo_mensal"))
})
