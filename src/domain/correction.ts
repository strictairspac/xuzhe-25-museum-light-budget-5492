import type { CorrectionLine, CorrectionLineState, CorrectionResult, Instrument, Item } from '../core/types'

const readings = (items: Item[]) => items.filter(item => item.values.kind === '照度时段')

function minutes(value: number) {
  return Math.max(0, Math.min(1440, Number.isFinite(value) ? value : 0))
}

function dateParts(value: unknown) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? '').trim())
  if (!match) return
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isFinite(date.getTime()) ? date : undefined
}

function stampParts(value: unknown) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(value ?? '').trim())
  if (!match) return
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]))
  return Number.isFinite(date.getTime()) ? date : undefined
}

function faultWindow(instrument: Instrument) {
  const start = stampParts(instrument.faultStart)
  const end = stampParts(instrument.faultEnd)
  if (!start || !end || end.getTime() <= start.getTime()) return
  return { start: start.getTime(), end: end.getTime() }
}

type ReadingWindow = {
  dayStart: number
  start: number
  end: number
  startLux: number
  endLux: number
}

function readingWindow(item: Item): ReadingWindow | undefined {
  const measuredAt = dateParts(item.values.measuredAt)
  if (!measuredAt) return
  const start = minutes(Number(item.values.start))
  const end = minutes(Number(item.values.end))
  const startLux = Number(item.values.startLux)
  const endLux = Number(item.values.endLux)
  if (!Number.isFinite(startLux) || !Number.isFinite(endLux)) return
  return { dayStart: measuredAt.getTime(), start, end, startLux, endLux }
}

function luxAt(window: ReadingWindow, minute: number) {
  const span = window.end - window.start
  if (span <= 0) return window.startLux
  const ratio = Math.max(0, Math.min(1, (minute - window.start) / span))
  return window.startLux + (window.endLux - window.startLux) * ratio
}

function segmentDose(window: ReadingWindow, from: number, to: number) {
  if (to <= from) return 0
  return (luxAt(window, from) + luxAt(window, to)) / 2 * (to - from) / 60
}

function rawDose(window: ReadingWindow) {
  return (window.startLux + window.endLux) / 2 * Math.max(0, window.end - window.start) / 60
}

function sameInstrument(value: unknown, id: string) {
  return String(value ?? '').trim().toLocaleUpperCase() === id.trim().toLocaleUpperCase()
}

export type ReadingCorrection = {
  state: CorrectionLineState
  reason: string
  instrument: string
  rawDose: number
  correctedDose: number
  overlapMinutes: number
}

export function correctReading(item: Item, instruments: Instrument[], legacyRegistered: Instrument[] = instruments): ReadingCorrection {
  const instrumentLabel = String(item.values.instrument ?? '').trim()
  const window = readingWindow(item)
  const raw = window ? rawDose(window) : 0
  const blank = { instrument: instrumentLabel, rawDose: raw, correctedDose: 0, overlapMinutes: 0 }
  if (!instrumentLabel) {
    return { ...blank, state: 'pending', reason: '无仪器编号的旧记录，标待核。' }
  }
  const instrument = instruments.find(entry => sameInstrument(instrumentLabel, entry.id))
  if (!instrument) {
    if (legacyRegistered.some(entry => sameInstrument(instrumentLabel, entry.id))) {
      return { ...blank, state: 'none', reason: '照度计已登记但未纳入本次试算，保留原值。' }
    }
    return { ...blank, state: 'pending', reason: '照度计未登记，标待核。' }
  }
  if (!window) {
    return { ...blank, instrument: instrument.id, state: 'pending', reason: '缺测量日期或时段无效，标待核。' }
  }
  const fault = faultWindow(instrument)
  if (!fault) {
    return { ...blank, instrument: instrument.id, state: 'none', reason: '仪器故障区间无效，保留原值。' }
  }
  const faultFrom = (fault.start - window.dayStart) / 60000
  const faultTo = (fault.end - window.dayStart) / 60000
  const from = Math.max(window.start, faultFrom)
  const to = Math.min(window.end, faultTo)
  const duration = window.end - window.start
  const overlap = Math.max(0, to - from)
  if (duration <= 0 || overlap <= 0) {
    return { ...blank, instrument: instrument.id, state: 'none', reason: '测光时段不在故障期，保留原值。' }
  }
  const inside = segmentDose(window, from, to)
  const corrected = raw - inside + inside * instrument.factor
  const whole = overlap >= duration - 1e-6
  return {
    ...blank,
    instrument: instrument.id,
    state: whole ? 'full' : 'partial',
    rawDose: raw,
    correctedDose: corrected,
    overlapMinutes: overlap,
    reason: whole
      ? `整段落在故障期，按系数 ${instrument.factor} 校正。`
      : `仅故障期的 ${Math.round(overlap)} 分钟按系数 ${instrument.factor} 校正，其余保留原值。`,
  }
}

export function scheduledDose(item: Item, mode: 'raw' | 'corrected', instruments: Instrument[]) {
  if (mode === 'corrected' && instruments.length) {
    const correction = correctReading(item, instruments)
    if (correction.state === 'full' || correction.state === 'partial') return correction.correctedDose
  }
  return  (minutes(Number(item.values.end)) - minutes(Number(item.values.start)))
    * (Math.max(0, Math.min(300, Number(item.values.startLux) || 0)) + Math.max(0, Math.min(300, Number(item.values.endLux) || 0))) / 120
}

export function evaluateCorrection(items: Item[], instruments: Instrument[], registry: Instrument[] = instruments): CorrectionResult {
  const lines: CorrectionLine[] = []
  for (const item of readings(items)) {
    const correction = correctReading(item, instruments, registry)
    lines.push({
      itemId: item.id,
      name: item.name,
      caseName: String(item.values.case ?? ''),
      instrument: correction.instrument,
      measuredAt: String(item.values.measuredAt ?? ''),
      state: correction.state,
      reason: correction.reason,
      rawDose: correction.rawDose,
      correctedDose: correction.correctedDose,
      overlapMinutes: correction.overlapMinutes,
    })
  }
  const rawTotal = lines.reduce((sum, line) => sum + line.rawDose, 0)
  const correctedTotal = lines.reduce((sum, line) => sum + line.correctedDose, 0)
  return {
    lines,
    rawDose: rawTotal,
    correctedDose: correctedTotal,
    affected: lines.filter(line => line.state === 'full' || line.state === 'partial').length,
    readings: lines.length,
  }
}

function inScope(item: Item, selected: Instrument[]) {
  if (item.values.kind !== '照度时段') return false
  const id = String(item.values.instrument ?? '').trim()
  return Boolean(id) && selected.some(instrument => sameInstrument(id, instrument.id))
}

export function correctionScope(items: Item[], selected: Instrument[]) {
  return readings(items).filter(item => inScope(item, selected))
}

export function correctionAudit(items: Item[], selected: Instrument[]) {
  return readings(items).filter(item => !String(item.values.instrument ?? '').trim() || inScope(item, selected))
}

export function previewSignature(items: Item[], selected: Instrument[]) {
  const shape = (item: Item) => ({
    id: item.id,
    k: item.values.kind,
    c: item.values.case,
    s: item.values.start,
    e: item.values.end,
    a: item.values.startLux,
    b: item.values.endLux,
    d: item.values.measuredAt,
    i: item.values.instrument,
  })
  return JSON.stringify({
    instruments: selected.map(entry => ({
      id: entry.id, name: entry.name, faultStart: entry.faultStart, faultEnd: entry.faultEnd, factor: entry.factor,
    })),
    readings: readings(items).filter(item => inScope(item, selected)).map(shape).sort((a, b) => a.id.localeCompare(b.id)),
  })
}

export function readingStateLabel(state: CorrectionLineState, active: boolean) {
  if (state === 'pending') return '待核'
  if (state === 'none') return '原值'
  if (state === 'full') return active ? '全段校正' : '全段待校正'
  return active ? '部分校正' : '部分待校正'
}

export function readingStateTone(state: CorrectionLineState): 'good' | 'warn' | 'neutral' {
  if (state === 'pending') return 'warn'
  if (state === 'none') return 'neutral'
  return 'good'
}
