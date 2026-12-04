import type { Field, InputValue, Item, Parameters } from './types'

export function validateFields(fields: Field[], values: Parameters, allowOptional = false) {
  for (const field of fields) {
    const value = values[field.key]
    if (field.type === 'number') {
      if (value === '' || value === undefined) {
        if (allowOptional && field.optional) continue
        return field.label + '需要填写有效数值。'
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) return field.label + '需要填写有效数值。'
      if (field.min !== undefined && value < field.min) return field.label + '应至少为 ' + field.min + '。'
      if (field.max !== undefined && value > field.max) return field.label + '应至多为 ' + field.max + '。'
    } else if (typeof value !== 'string' || !value.trim()) {
      if (allowOptional && field.optional) continue
      return '请填写' + field.label + '。'
    } else if (field.type === 'select' && !field.options?.includes(value)) {
      return '请重新选择' + field.label + '。'
    }
  }
  return ''
}

export function emptyRecord(fields: Field[], kind = '藏品'): Item {
  const values: Record<string, InputValue> = {}
  for (const field of fields) {
    values[field.key] = field.type === 'select' ? (field.options?.[0] ?? '') : ''
  }
  values.kind = kind
  return { id: '', name: '', group: '', values, note: '' }
}

export function fieldValue(raw: string, field: Field): InputValue {
  const text = raw.trim()
  if (field.type === 'number') return text === '' ? '' : Number(text)
  return text
}
