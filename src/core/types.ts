export type InputValue = string | number
export type Field = {
  key: string; label: string; type: 'number' | 'text' | 'select' | 'date' | 'datetime-local'; unit?: string
  min?: number; max?: number; step?: number; options?: string[]; optional?: boolean; emptyLabel?: string
}
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Instrument = {
  id: string
  name: string
  faultStart: string
  faultEnd: string
  factor: number
  note: string
}

export type CorrectionLineState = 'full' | 'partial' | 'pending' | 'none'
export type CorrectionLine = {
  itemId: string
  name: string
  caseName: string
  instrument: string
  measuredAt: string
  state: CorrectionLineState
  reason: string
  rawDose: number
  correctedDose: number
  overlapMinutes: number
}
export type CorrectionResult = {
  lines: CorrectionLine[]
  rawDose: number
  correctedDose: number
  affected: number
  readings: number
}
export type CorrectionPreview = {
  id: string
  at: string
  instrumentIds: string[]
  signature: string
  result: CorrectionResult
  revisions: number
}
export type CorrectionActive = { at: string; instruments: Instrument[] }
export type CorrectionState = { preview?: CorrectionPreview; active?: CorrectionActive }

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = {
  id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]
  inputIds?: string[]; basis?: 'raw' | 'corrected'; instruments?: Instrument[]; result: Result
}
export type Handoff = { runId: string; at: string; note: string }
export type State = {
  items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role
  instruments: Instrument[]; correction: CorrectionState
}
