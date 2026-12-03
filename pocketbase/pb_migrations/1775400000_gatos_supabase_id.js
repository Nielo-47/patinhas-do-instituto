// gatos.supabase_id — rastreabilidade da migração: UUID original do Supabase,
// único e oculto. Permite reexecutar migrate-from-supabase.mjs sem duplicar.
migrate((app) => {
  const gatos = app.findCollectionByNameOrId("gatos")
  gatos.fields.add(new Field({
    type: "text", name: "supabase_id", hidden: true, max: 40,
  }))
  gatos.indexes = [
    ...gatos.indexes.filter((i) => !i.includes("gatos_supabase_id")),
    "CREATE UNIQUE INDEX gatos_supabase_id_unique ON gatos (supabase_id) WHERE supabase_id != ''",
  ]
  app.save(gatos)
}, (app) => {
  const gatos = app.findCollectionByNameOrId("gatos")
  gatos.fields.removeByName("supabase_id")
  gatos.indexes = gatos.indexes.filter((i) => !i.includes("gatos_supabase_id"))
  app.save(gatos)
})
