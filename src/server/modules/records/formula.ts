import { badRequest } from "@/server/common/errors"

type Operator = "+" | "-" | "*" | "/"

type Token =
  | { type: "number"; value: number }
  | { type: "ref"; value: string }
  | { type: "identifier"; value: string }
  | { type: "op"; value: Operator }
  | { type: "paren"; value: "(" | ")" }
  | { type: "comma" }

type FormulaNode =
  | { type: "number"; value: number }
  | { type: "ref"; value: string }
  | { type: "unary"; op: "+" | "-"; value: FormulaNode }
  | { type: "binary"; op: Operator; left: FormulaNode; right: FormulaNode }
  | { type: "call"; name: FormulaFunctionName; args: FormulaNode[] }

type FormulaFunction = {
  minArgs: number
  maxArgs: number
  apply: (args: number[]) => number | null
}

const formulaFunctions = {
  ABS: {
    minArgs: 1,
    maxArgs: 1,
    apply: ([value]) => Math.abs(value)
  },
  AVG: {
    minArgs: 1,
    maxArgs: 50,
    apply: (args) => args.reduce((sum, value) => sum + value, 0) / args.length
  },
  MAX: {
    minArgs: 1,
    maxArgs: 50,
    apply: (args) => Math.max(...args)
  },
  MIN: {
    minArgs: 1,
    maxArgs: 50,
    apply: (args) => Math.min(...args)
  },
  ROUND: {
    minArgs: 1,
    maxArgs: 2,
    apply: ([value, digits = 0]) => {
      const precision = Math.max(-6, Math.min(6, Math.trunc(digits)))
      const factor = 10 ** precision
      return Math.round(value * factor) / factor
    }
  },
  SUM: {
    minArgs: 1,
    maxArgs: 50,
    apply: (args) => args.reduce((sum, value) => sum + value, 0)
  }
} satisfies Record<string, FormulaFunction>

type FormulaFunctionName = keyof typeof formulaFunctions

function isOperator(value: string): value is Operator {
  return value === "+" || value === "-" || value === "*" || value === "/"
}

function isIdentifierStart(value: string) {
  return /[A-Za-z_]/.test(value)
}

function isIdentifierPart(value: string) {
  return /[A-Za-z0-9_]/.test(value)
}

function tokenize(expression: string) {
  const tokens: Token[] = []
  let index = 0

  while (index < expression.length) {
    const char = expression[index]
    if (/\s/.test(char)) {
      index += 1
      continue
    }
    if (char === "{") {
      const end = expression.indexOf("}", index + 1)
      if (end === -1) throw badRequest("Formula field reference is missing a closing brace")
      const value = expression.slice(index + 1, end).trim()
      if (!value) throw badRequest("Formula field reference cannot be empty")
      tokens.push({ type: "ref", value })
      index = end + 1
      continue
    }
    if (/\d|\./.test(char)) {
      const match = expression.slice(index).match(/^(?:\d+(?:\.\d*)?|\.\d+)/)
      if (!match) throw badRequest(`Invalid formula number near ${char}`)
      const number = Number(match[0])
      if (!Number.isFinite(number)) throw badRequest(`Invalid formula number: ${match[0]}`)
      tokens.push({ type: "number", value: number })
      index += match[0].length
      continue
    }
    if (isIdentifierStart(char)) {
      let end = index + 1
      while (end < expression.length && isIdentifierPart(expression[end])) end += 1
      tokens.push({ type: "identifier", value: expression.slice(index, end) })
      index = end
      continue
    }
    if (isOperator(char)) {
      tokens.push({ type: "op", value: char })
      index += 1
      continue
    }
    if (char === "(" || char === ")") {
      tokens.push({ type: "paren", value: char })
      index += 1
      continue
    }
    if (char === ",") {
      tokens.push({ type: "comma" })
      index += 1
      continue
    }
    throw badRequest(`Unsupported formula token near ${char}`)
  }

  return tokens
}

function normalizeFunctionName(name: string): FormulaFunctionName {
  const normalized = name.toUpperCase()
  if (!(normalized in formulaFunctions)) throw badRequest(`Unsupported formula function: ${name}`)
  return normalized as FormulaFunctionName
}

function validateFunctionArity(name: FormulaFunctionName, count: number) {
  const definition = formulaFunctions[name]
  if (count < definition.minArgs || count > definition.maxArgs) {
    const expected = definition.minArgs === definition.maxArgs ? String(definition.minArgs) : `${definition.minArgs}-${definition.maxArgs}`
    throw badRequest(`${name} expects ${expected} argument${definition.maxArgs === 1 ? "" : "s"}`)
  }
}

class FormulaParser {
  private index = 0

  constructor(private readonly tokens: Token[]) {}

  parse() {
    if (this.tokens.length === 0) throw badRequest("Formula is incomplete")
    const expression = this.parseExpression()
    if (!this.isAtEnd()) throw badRequest(`Unexpected formula token near ${this.describe(this.peek())}`)
    return expression
  }

  private parseExpression(): FormulaNode {
    return this.parseAdditive()
  }

  private parseAdditive(): FormulaNode {
    let node = this.parseMultiplicative()
    while (this.matchOp("+", "-")) {
      const operator = this.previous().value as "+" | "-"
      const right = this.parseMultiplicative()
      node = { type: "binary", op: operator, left: node, right }
    }
    return node
  }

  private parseMultiplicative(): FormulaNode {
    let node = this.parseUnary()
    while (this.matchOp("*", "/")) {
      const operator = this.previous().value as "*" | "/"
      const right = this.parseUnary()
      node = { type: "binary", op: operator, left: node, right }
    }
    return node
  }

  private parseUnary(): FormulaNode {
    if (this.matchOp("+", "-")) {
      const operator = this.previous().value as "+" | "-"
      return { type: "unary", op: operator, value: this.parseUnary() }
    }
    return this.parsePrimary()
  }

  private parsePrimary(): FormulaNode {
    if (this.isAtEnd()) throw badRequest("Formula is incomplete")
    if (this.match("number")) return { type: "number", value: this.previous().value as number }
    if (this.match("ref")) return { type: "ref", value: this.previous().value as string }
    if (this.match("identifier")) return this.parseFunctionCall(this.previous().value as string)
    if (this.matchParen("(")) {
      const expression = this.parseExpression()
      this.consumeParen(")", "Formula has mismatched parentheses")
      return expression
    }
    if (this.peek().type === "comma") throw badRequest("Formula function arguments cannot be empty")
    throw badRequest(`Unexpected formula token near ${this.describe(this.peek())}`)
  }

  private parseFunctionCall(rawName: string): FormulaNode {
    const name = normalizeFunctionName(rawName)
    this.consumeParen("(", "Formula function must be followed by parentheses")
    const args: FormulaNode[] = []

    if (!this.matchParen(")")) {
      do {
        if (this.isAtEnd()) throw badRequest("Formula has mismatched parentheses")
        const token = this.peek()
        if (token.type === "comma" || (token.type === "paren" && token.value === ")")) {
          throw badRequest("Formula function arguments cannot be empty")
        }
        args.push(this.parseExpression())
      } while (this.match("comma"))
      this.consumeParen(")", "Formula has mismatched parentheses")
    }

    validateFunctionArity(name, args.length)
    return { type: "call", name, args }
  }

  private match(...types: Token["type"][]) {
    if (this.isAtEnd() || !types.includes(this.peek().type)) return false
    this.index += 1
    return true
  }

  private matchOp(...operators: Operator[]) {
    if (this.isAtEnd()) return false
    const token = this.peek()
    if (token.type !== "op" || !operators.includes(token.value)) return false
    this.index += 1
    return true
  }

  private matchParen(value: "(" | ")") {
    if (this.isAtEnd()) return false
    const token = this.peek()
    if (token.type !== "paren" || token.value !== value) return false
    this.index += 1
    return true
  }

  private consumeParen(value: "(" | ")", message: string) {
    if (this.matchParen(value)) return
    throw badRequest(message)
  }

  private previous() {
    return this.tokens[this.index - 1] as Token & { value?: unknown }
  }

  private peek() {
    return this.tokens[this.index]
  }

  private isAtEnd() {
    return this.index >= this.tokens.length
  }

  private describe(token: Token) {
    if (token.type === "number" || token.type === "ref" || token.type === "identifier" || token.type === "op" || token.type === "paren") return token.value
    return ","
  }
}

function parseFormula(expression: string) {
  return new FormulaParser(tokenize(expression)).parse()
}

function numberValue(value: unknown) {
  if (value === null || value === undefined || value === "") return 0
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "boolean") return value ? 1 : 0
  if (typeof value === "string" && Number.isFinite(Number(value))) return Number(value)
  return 0
}

function evaluateNode(node: FormulaNode, valueForRef: (reference: string) => unknown): number | null {
  if (node.type === "number") return node.value
  if (node.type === "ref") return numberValue(valueForRef(node.value))
  if (node.type === "unary") {
    const value = evaluateNode(node.value, valueForRef)
    if (value === null) return null
    return node.op === "-" ? -value : value
  }
  if (node.type === "binary") {
    const left = evaluateNode(node.left, valueForRef)
    const right = evaluateNode(node.right, valueForRef)
    if (left === null || right === null) return null
    if (node.op === "+") return left + right
    if (node.op === "-") return left - right
    if (node.op === "*") return left * right
    if (right === 0) return null
    return left / right
  }

  const args = node.args.map((arg) => evaluateNode(arg, valueForRef))
  if (args.some((value) => value === null)) return null
  return formulaFunctions[node.name].apply(args as number[])
}

export function formulaReferences(expression: string) {
  const refs: string[] = []
  for (const token of tokenize(expression)) {
    if (token.type === "ref" && !refs.includes(token.value)) refs.push(token.value)
  }
  return refs
}

export function validateFormulaExpression(expression: string) {
  parseFormula(expression)
}

export function evaluateFormula(expression: string, valueForRef: (reference: string) => unknown) {
  const value = evaluateNode(parseFormula(expression), valueForRef)
  return value !== null && Number.isFinite(value) ? value : null
}
