import { describe, expect, it } from "vitest"
import { validateFieldValue, validateRecordValues } from "@/server/modules/fields/field-values"

const statusField = {
  id: "fld_status",
  name: "状态",
  type: "singleSelect",
  isRequired: false,
  config: {
    options: [
      { id: "todo", label: "待处理", color: "gray" },
      { id: "done", label: "完成", color: "moss" }
    ]
  }
}

describe("field value validation", () => {
  it("normalizes numbers and dates", () => {
    expect(validateFieldValue({ id: "n", name: "数量", type: "number", isRequired: false, config: {} }, "12")).toBe(12)
    expect(validateFieldValue({ id: "d", name: "日期", type: "date", isRequired: false, config: {} }, "2026-06-01T00:00:00Z")).toBe(
      "2026-06-01"
    )
  })

  it("rejects unknown select options", () => {
    expect(() => validateFieldValue(statusField, "missing")).toThrow()
  })

  it("validates record values against known fields", () => {
    expect(validateRecordValues([statusField], { fld_status: "todo" })).toEqual({ fld_status: "todo" })
    expect(() => validateRecordValues([statusField], { other: "x" })).toThrow()
  })

  it("validates linked record values as arrays of ids", () => {
    const linkField = { id: "fld_customer", name: "关联客户", type: "linkRecord", isRequired: false, config: { linkedTableId: "tbl_customer" } }

    expect(validateFieldValue(linkField, ["rec_1", "rec_2"])).toEqual(["rec_1", "rec_2"])
    expect(() => validateFieldValue(linkField, "rec_1")).toThrow()
  })

  it("rejects writes to computed fields", () => {
    const lookupField = { id: "fld_lookup", name: "客户名称", type: "lookup", isRequired: false, config: { relationFieldId: "fld_customer", lookupFieldId: "fld_name" } }
    const rollupField = { id: "fld_rollup", name: "订单数", type: "rollup", isRequired: false, config: { relationFieldId: "fld_customer", rollupFunction: "count" } }
    const formulaField = { id: "fld_formula", name: "总价", type: "formula", isRequired: false, config: { formulaExpression: "{数量} * {单价}" } }

    expect(() => validateFieldValue(lookupField, ["辰星科技"])).toThrow(/read-only computed/)
    expect(() => validateFieldValue(lookupField, "")).toThrow(/read-only computed/)
    expect(() => validateFieldValue(rollupField, 2)).toThrow(/read-only computed/)
    expect(() => validateFieldValue(formulaField, 120)).toThrow(/read-only computed/)
  })
})
