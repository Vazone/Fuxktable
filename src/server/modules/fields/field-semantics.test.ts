import { describe, expect, it } from "vitest"
import { inferFieldSemantic, listFieldSemantics } from "@/server/modules/fields/field-semantics"

describe("field semantics", () => {
  it("separates storage type, business role and format", () => {
    expect(inferFieldSemantic("审批状态", "singleSelect")).toMatchObject({
      valueType: "enum",
      format: "badge",
      role: "approvalState",
      stateModel: { id: "approvalState" }
    })
    expect(inferFieldSemantic("预算金额", "number")).toMatchObject({
      valueType: "number",
      format: "currency",
      role: "amount"
    })
  })

  it("exposes state models for clients and agents", () => {
    const semantics = listFieldSemantics()
    expect(semantics.stateModels.map((model) => model.id)).toContain("taskStatus")
    expect(semantics.businessRoles).toContain("customer")
  })
})
