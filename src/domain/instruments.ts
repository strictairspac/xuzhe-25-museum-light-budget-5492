import type { Instrument } from '../core/types'

export function emptyInstrument(): Instrument {
  return { id: '', name: '', faultStart: '', faultEnd: '', factor: 1, note: '' }
}

export const seedInstruments: Instrument[] = [
  {
    id: 'LX-02', name: '北柜照度计', factor: 1.08,
    faultStart: '2026-03-04T09:30', faultEnd: '2026-03-04T17:00',
    note: '送检后读数偏低约 8%，故障期内读数按系数修正。',
  },
  {
    id: 'LX-05', name: '东柜照度计', factor: 1.05,
    faultStart: '2026-02-20T08:00', faultEnd: '2026-02-22T18:00',
    note: '二月送检期间自检漂移，已补记录。',
  },
]

function stamp(value: string) {
  const time = new Date(String(value).trim()).getTime()
  return Number.isFinite(time) ? time : undefined
}

export function validateInstrument(source: Instrument, existing: Instrument[]) {
  const id = source.id.trim()
  const name = source.name.trim()
  if (!id) return '请填写仪器编号。'
  if (!name) return '请填写仪器名称。'
  if (existing.some(item => item.id.toLocaleUpperCase() === id.toLocaleUpperCase() && item.id !== source.id)) return '仪器编号已存在，请改用其他编号。'
  if (!source.faultStart || !source.faultEnd) return '请填写故障起止时间。'
  const start = stamp(source.faultStart)
  const end = stamp(source.faultEnd)
  if (start === undefined || end === undefined) return '故障起止时间需要有效日期与时刻。'
  if (end <= start) return '故障终点须晚于故障起点。'
  if (typeof source.factor !== 'number' || !Number.isFinite(source.factor)) return '请填写有效校正系数。'
  if (source.factor < 0.5 || source.factor > 2) return '校正系数应在 0.5 至 2 之间。'
  return ''
}
