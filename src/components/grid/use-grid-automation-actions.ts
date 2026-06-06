"use client"

import { useState } from "react"
import type { AutomationCreateInput } from "@/components/grid/automation-panel"
import { apiFetch, formatError } from "@/lib/api"
import type { AutomationRule } from "@/lib/types"

export function appendAutomationRule(rules: AutomationRule[], rule: AutomationRule) {
  return [...rules, rule]
}

export function replaceAutomationRule(rules: AutomationRule[], rule: AutomationRule) {
  return rules.map((item) => (item.id === rule.id ? rule : item))
}

export function removeAutomationRule(rules: AutomationRule[], ruleId: string) {
  return rules.filter((item) => item.id !== ruleId)
}

export function useGridAutomationActions({
  tableId,
  setBusy,
  setError,
  refreshActivities
}: {
  tableId: string
  setBusy: (busy: boolean) => void
  setError: (error: string) => void
  refreshActivities: () => Promise<void>
}) {
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>([])
  const [showAutomations, setShowAutomations] = useState(false)

  async function refreshAutomations() {
    const result = await apiFetch<{ rules: AutomationRule[] }>(`/api/tables/${tableId}/automations`)
    setAutomationRules(result.rules)
  }

  async function openAutomations() {
    setShowAutomations(true)
    try {
      await refreshAutomations()
    } catch (err) {
      setError(formatError(err))
    }
  }

  async function createAutomation(input: AutomationCreateInput) {
    setBusy(true)
    try {
      const result = await apiFetch<{ rule: AutomationRule }>(`/api/tables/${tableId}/automations`, {
        method: "POST",
        body: JSON.stringify(input)
      })
      setAutomationRules((rules) => appendAutomationRule(rules, result.rule))
      await refreshActivities()
    } catch (err) {
      setError(formatError(err))
    } finally {
      setBusy(false)
    }
  }

  async function toggleAutomation(rule: AutomationRule) {
    setBusy(true)
    try {
      const result = await apiFetch<{ rule: AutomationRule }>(`/api/automations/${rule.id}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: !rule.enabled })
      })
      setAutomationRules((rules) => replaceAutomationRule(rules, result.rule))
      await refreshActivities()
    } catch (err) {
      setError(formatError(err))
    } finally {
      setBusy(false)
    }
  }

  async function deleteAutomation(rule: AutomationRule) {
    setBusy(true)
    try {
      await apiFetch(`/api/automations/${rule.id}`, { method: "DELETE" })
      setAutomationRules((rules) => removeAutomationRule(rules, rule.id))
      await refreshActivities()
    } catch (err) {
      setError(formatError(err))
    } finally {
      setBusy(false)
    }
  }

  return {
    automationRules,
    showAutomations,
    setShowAutomations,
    openAutomations,
    createAutomation,
    toggleAutomation,
    deleteAutomation
  }
}
