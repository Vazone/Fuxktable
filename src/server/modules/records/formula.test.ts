import { describe, expect, it } from "vitest"
import { evaluateFormula, formulaReferences, validateFormulaExpression } from "@/server/modules/records/formula"

describe("formula evaluator", () => {
  it("evaluates arithmetic with field references", () => {
    const values = new Map<string, unknown>([
      ["数量", 3],
      ["单价", 12],
      ["折扣", 5]
    ])

    expect(evaluateFormula("{数量} * {单价} - {折扣}", (ref) => values.get(ref))).toBe(31)
  })

  it("supports parentheses and unary operators", () => {
    expect(evaluateFormula("-({a} + 2) * 3", (ref) => (ref === "a" ? 4 : 0))).toBe(-18)
  })

  it("returns null for division by zero", () => {
    expect(evaluateFormula("{amount} / {count}", (ref) => (ref === "amount" ? 10 : 0))).toBeNull()
  })

  it("evaluates allowlisted aggregate and numeric functions", () => {
    const values = new Map<string, unknown>([
      ["amount", 10],
      ["tax", 1.235],
      ["refund", -3]
    ])

    const valueForRef = (ref: string) => values.get(ref)

    expect(evaluateFormula("SUM({amount}, 5, ABS({refund}))", valueForRef)).toBe(18)
    expect(evaluateFormula("AVG({amount}, 5, 0)", valueForRef)).toBe(5)
    expect(evaluateFormula("MIN({amount}, 5, 0)", valueForRef)).toBe(0)
    expect(evaluateFormula("MAX({amount}, 5, 0)", valueForRef)).toBe(10)
    expect(evaluateFormula("ROUND({tax}, 2)", valueForRef)).toBe(1.24)
  })

  it("treats function names as case-insensitive", () => {
    expect(evaluateFormula("round(sum({a}, {b}) / 3, 2)", (ref) => (ref === "a" ? 4 : 6))).toBe(3.33)
  })

  it("validates function names and argument counts", () => {
    expect(() => validateFormulaExpression("NOW()")).toThrow(/Unsupported formula function/)
    expect(() => validateFormulaExpression("ROUND()")).toThrow(/ROUND expects/)
    expect(() => validateFormulaExpression("ABS(1, 2)")).toThrow(/ABS expects/)
    expect(() => validateFormulaExpression("SUM(1,,2)")).toThrow(/arguments cannot be empty/)
  })

  it("extracts unique references", () => {
    expect(formulaReferences("ROUND({数量} * {单价} + {数量}, 2)")).toEqual(["数量", "单价"])
  })
})
