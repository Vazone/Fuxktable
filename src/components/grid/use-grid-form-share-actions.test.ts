import { describe, expect, it } from "vitest"
import { buildFormShareUrl } from "@/components/grid/use-grid-form-share-actions"

describe("grid form share actions", () => {
  it("builds public form URLs from a browser origin and share token", () => {
    expect(buildFormShareUrl("http://127.0.0.1:3000", { token: "share-token" })).toBe("http://127.0.0.1:3000/forms/share-token")
    expect(buildFormShareUrl("http://127.0.0.1:3000/", { token: "share-token" })).toBe("http://127.0.0.1:3000/forms/share-token")
  })

  it("returns an empty URL when origin or token is missing", () => {
    expect(buildFormShareUrl("", { token: "share-token" })).toBe("")
    expect(buildFormShareUrl("http://127.0.0.1:3000", null)).toBe("")
  })
})
