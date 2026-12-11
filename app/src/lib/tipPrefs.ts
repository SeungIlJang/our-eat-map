// 그룹마다 정하는 추천 설정: 추천을 받을지, 어느 요일·어느 시간에 받을지.
// 예) 직장 그룹은 "평일 · 점심"에만, 커플 그룹은 "주말"에만.

export type TipDays = 'all' | 'weekday' | 'weekend'
export type TipTime = 'morning' | 'lunch' | 'dinner'
export interface TipPref {
  on: boolean
  days: TipDays
  /** 비어 있으면 하루 종일. */
  times: TipTime[]
}

export const DEFAULT_TIP_PREF: TipPref = { on: true, days: 'all', times: [] }
export const TIP_DAYS: { value: TipDays; label: string }[] = [{ value: 'all', label: '매일' }, { value: 'weekday', label: '평일' }, { value: 'weekend', label: '주말' }]
/** 시간대(시작 시 ~ 끝 시 직전). */
export const TIP_TIMES: { value: TipTime; label: string; hours: string; from: number; to: number }[] = [
  { value: 'morning', label: '아침', hours: '6~10시', from: 6, to: 10 },
  { value: 'lunch', label: '점심', hours: '11~14시', from: 11, to: 14 },
  { value: 'dinner', label: '저녁', hours: '17~21시', from: 17, to: 21 },
]

/** 저장해 둔 값을 읽을 때: 모르는 값은 기본값으로. */
export function cleanTipPref(value: unknown): TipPref {
  const v = (value ?? {}) as Partial<TipPref>
  return {
    on: v.on !== false,
    days: TIP_DAYS.some((d) => d.value === v.days) ? v.days! : 'all',
    times: TIP_TIMES.map((t) => t.value).filter((t) => Array.isArray(v.times) && v.times.includes(t)),
  }
}

/** 지금 이 그룹의 추천을 보여 줄 때인가. */
export function tipActive(pref: TipPref, now: Date): boolean {
  if (!pref.on) return false
  const weekend = now.getDay() === 0 || now.getDay() === 6
  if (pref.days === 'weekday' && weekend) return false
  if (pref.days === 'weekend' && !weekend) return false
  if (!pref.times.length) return true
  const hour = now.getHours()
  return TIP_TIMES.some((t) => pref.times.includes(t.value) && hour >= t.from && hour < t.to)
}

/** "평일 · 점심", "매일 · 하루 종일", "끔" */
export function tipPrefLabel(pref: TipPref): string {
  if (!pref.on) return '끔'
  const days = TIP_DAYS.find((d) => d.value === pref.days)!.label
  const times = pref.times.length ? TIP_TIMES.filter((t) => pref.times.includes(t.value)).map((t) => t.label).join('·') : '하루 종일'
  return `${days} · ${times}`
}
