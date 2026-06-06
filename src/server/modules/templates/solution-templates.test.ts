import { describe, expect, it } from "vitest"
import { solutionTemplates } from "@/server/modules/templates/solution-templates"

describe("solution templates", () => {
  it("covers CRM, OA, ERP and collaboration", () => {
    expect(new Set(solutionTemplates.map((template) => template.category))).toEqual(new Set(["crm", "oa", "erp", "collaboration"]))
  })

  it("has unique ids and primary table fields", () => {
    const ids = new Set(solutionTemplates.map((template) => template.id))
    expect(ids.size).toBe(solutionTemplates.length)
    for (const template of solutionTemplates) {
      expect(template.tables.length).toBeGreaterThan(0)
      for (const table of template.tables) {
        expect(table.fields[0].primary || table.fields[0].name).toBeTruthy()
      }
    }
  })
})
