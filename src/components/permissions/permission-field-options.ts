export type PermissionSelectOption = { id: string; label: string; color: string }
export type PermissionFieldWithOptions = {
  id: string
  type: string
  config?: {
    options?: PermissionSelectOption[]
  }
}

const optionColors = ["gray", "sky", "moss", "gold", "berry"]

export function fieldSupportsOptionManagement(field: { type: string }) {
  return field.type === "singleSelect" || field.type === "multiSelect"
}

export function selectFieldOptions(field: PermissionFieldWithOptions) {
  if (!fieldSupportsOptionManagement(field)) return []
  const options = field.config?.options
  return Array.isArray(options) ? options.filter((option) => option.id && option.label) : []
}

export function fieldOptionsToText(field: PermissionFieldWithOptions) {
  return selectFieldOptions(field)
    .map((option) => option.label)
    .join("\n")
}

function optionId(fieldId: string, index: number) {
  return `opt_${fieldId.slice(-6) || "field"}_${Date.now().toString(36)}_${index + 1}`
}

export function buildSelectFieldOptions(field: PermissionFieldWithOptions, raw: string) {
  const currentOptions = selectFieldOptions(field)
  const usedOptionIds = new Set<string>()
  return raw
    .split(/\r?\n/)
    .map((label) => label.trim())
    .filter(Boolean)
    .map((label, index) => {
      const exact = currentOptions.find((option) => option.label === label && !usedOptionIds.has(option.id))
      const positional = currentOptions[index] && !usedOptionIds.has(currentOptions[index].id) ? currentOptions[index] : undefined
      const current = exact ?? positional
      if (current) usedOptionIds.add(current.id)
      return {
        id: current?.id ?? optionId(field.id, index),
        label,
        color: current?.color ?? optionColors[index % optionColors.length]
      }
    })
}

export function removedSelectFieldOptions(field: PermissionFieldWithOptions, nextOptions: PermissionSelectOption[]) {
  const nextIds = new Set(nextOptions.map((option) => option.id))
  return selectFieldOptions(field).filter((option) => !nextIds.has(option.id))
}
