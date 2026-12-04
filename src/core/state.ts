import { fields, normalizeValues, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { seedInstruments, validateInstrument } from '../domain/instruments'
import { correctionAudit, correctionScope, evaluateCorrection, previewSignature } from '../domain/correction'
import { countRevisions, previewInstruments, previewStale } from './correction'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import type { CorrectionPreview, Instrument, Item, Parameters, Role, Snapshot, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? {
    items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator',
    instruments: structuredClone(seedInstruments), correction: {},
  }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, id: source.id ?? '', name: source.name.trim(), group: source.group.trim(), values: normalizeValues(fields, source.values) }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values, true)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    registerInstrument(source: Instrument) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const instrument = {
        id: source.id.trim(), name: source.name.trim(), faultStart: source.faultStart, faultEnd: source.faultEnd,
        factor: source.factor, note: source.note.trim(),
      }
      const error = validateInstrument(instrument, current.instruments)
      if (error) return error
      return commit({ ...current, instruments: [...current.instruments, instrument] })
    },
    updateInstrument(source: Instrument) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      if (!current.instruments.some(item => item.id === source.id)) return '这台照度计已经不在登记册。'
      const instrument = {
        id: source.id.trim(), name: source.name.trim(), faultStart: source.faultStart, faultEnd: source.faultEnd,
        factor: source.factor, note: source.note.trim(),
      }
      const error = validateInstrument(instrument, current.instruments)
      if (error) return error
      const instruments = current.instruments.map(item => item.id === source.id ? instrument : item)
      return commit({ ...current, instruments })
    },
    removeInstrument(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const instruments = current.instruments.filter(item => item.id !== id)
      const preview = current.correction.preview?.instrumentIds.includes(id)
        ? undefined
        : current.correction.preview
      const next = { ...current, instruments, correction: { ...current.correction, preview } }
      return commit(next)
    },
    previewCorrection(instrumentIds: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const instruments = current.instruments.filter(item => instrumentIds.includes(item.id))
      if (!instruments.length) return '请至少选择一台已登记的照度计。'
      const scope = correctionScope(current.items, instruments)
      if (!scope.length) return '所选仪器还没有带编号的测光时段，无法试算。'
      const result = evaluateCorrection(correctionAudit(current.items, instruments), instruments, current.instruments)
      const preview: CorrectionPreview = {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        instrumentIds: instruments.map(item => item.id),
        signature: previewSignature(current.items, instruments),
        result, revisions: 0,
      }
      return commit({ ...current, correction: { ...current.correction, preview } })
    },
    refreshPreview() {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const preview = current.correction.preview
      if (!preview) return '当前没有可重算的试算。'
      const instruments = previewInstruments(current, preview.instrumentIds)
      if (!instruments.length) return '试算所用的照度计已不在登记册，请重新试算。'
      const result = evaluateCorrection(correctionAudit(current.items, instruments), instruments, current.instruments)
      const revisions = countRevisions(preview, result, current.items)
      const next: CorrectionPreview = {
        ...preview, id: crypto.randomUUID(), at: new Date().toISOString(), result, revisions,
        signature: previewSignature(current.items, instruments),
      }
      return commit({ ...current, correction: { ...current.correction, preview: next } })
    },
    activateCorrection() {
      if (current.role !== 'reviewer') return '请切换到复核员确认校正。'
      const preview = current.correction.preview
      if (!preview) return '请先试算校正结果。'
      if (previewStale(current)) return '试算范围已有补录或改动，请先重算再确认。'
      const instruments = previewInstruments(current, preview.instrumentIds)
      if (!instruments.length) return '试算所用的照度计已不在登记册，请重新试算。'
      const at = new Date().toISOString()
      const latest = current.runs[0]
      let runs = current.runs
      if (latest && latest.inputIds?.length) {
        const items = current.items.filter(item => latest.inputIds!.includes(item.id))
        const signed = current.handoffs.some(handoff => handoff.runId === latest.id)
        if (items.length && latest.basis !== 'corrected') {
          const switched: Snapshot = {
            ...latest, basis: 'corrected', instruments: structuredClone(instruments),
            result: evaluate(items, latest.parameters, 'corrected', instruments),
          }
          runs = signed
            ? [{ ...switched, id: crypto.randomUUID(), at }, ...current.runs]
            : [switched, ...current.runs.slice(1)]
        }
      }
      const error = commit({
        ...current,
        runs,
        correction: { preview, active: { at, instruments: structuredClone(instruments) } },
      })
      if (error) return '校正未能保存，排班仍用原值；' + error
      return ''
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      const active = current.correction.active
      const basis = active ? 'corrected' : 'raw'
      const instruments = active?.instruments ?? []
      try {
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          inputIds: items.map(item => item.id),
          basis,
          instruments: structuredClone(instruments),
          result: evaluate(items, parameters, basis, instruments),
        }
        const error = writeState({ ...current, runs: [run, ...current.runs] })
        if (error) return '本次演算未保存，排班保持上一份结果；' + error
        current = { ...current, runs: [run, ...current.runs] }
        for (const refresh of observers) refresh()
        return ''
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}


export const workspace = createWorkspace()
