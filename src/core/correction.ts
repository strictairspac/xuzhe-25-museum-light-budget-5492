import type { CorrectionPreview, CorrectionResult, Instrument, Item, State } from './types'
import { previewSignature } from '../domain/correction'

export type PreviewStatus = 'none' | 'valid' | 'recalculated'

export function previewStale(state: State) {
  const preview = state.correction.preview
  if (!preview) return false
  const selected = state.instruments.filter(item => preview.instrumentIds.includes(item.id))
  return previewSignature(state.items, selected) !== preview.signature
}

export function previewScopeIds(preview: CorrectionPreview, items: Item[]) {
  const ids = new Set(preview.instrumentIds.map(id => id.toLocaleUpperCase()))
  return items
    .filter(item => item.values.kind === '照度时段' && ids.has(String(item.values.instrument ?? '').trim().toLocaleUpperCase()))
    .map(item => item.id)
}

export function countRevisions(preview: CorrectionPreview, result: CorrectionResult, items: Item[]) {
  const scope = new Set(previewScopeIds(preview, items))
  const before = new Map(preview.result.lines.filter(line => scope.has(line.itemId)).map(line => [line.itemId, line]))
  let changes = 0
  for (const line of result.lines) {
    if (!scope.has(line.itemId)) continue
    const old = before.get(line.itemId)
    if (!old || old.state !== line.state || old.rawDose !== line.rawDose || old.correctedDose !== line.correctedDose || old.overlapMinutes !== line.overlapMinutes) changes++
  }
  return changes
}

export function previewInstruments(state: State, ids: string[]): Instrument[] {
  return state.instruments.filter(item => ids.includes(item.id))
}
