import { describe, expect, it } from "vitest"
import { can } from "@/server/permissions/policy"

describe("role policy", () => {
  it("keeps viewer read-only", () => {
    expect(can("viewer", "read")).toBe(true)
    expect(can("viewer", "download")).toBe(true)
    expect(can("viewer", "copy")).toBe(false)
    expect(can("viewer", "automate")).toBe(false)
    expect(can("viewer", "import")).toBe(false)
    expect(can("viewer", "update")).toBe(false)
    expect(can("viewer", "delete")).toBe(false)
  })

  it("allows owners to manage", () => {
    expect(can("owner", "manage")).toBe(true)
    expect(can("owner", "import")).toBe(true)
    expect(can("owner", "export")).toBe(true)
    expect(can("owner", "download")).toBe(true)
    expect(can("owner", "copy")).toBe(true)
    expect(can("owner", "automate")).toBe(true)
  })
})
