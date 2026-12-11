// 그룹마다 정하는 추천 설정: 추천을 받을지, 평일과 주말에 각각 언제 받을지.
// 예) 직장 그룹은 "평일 점심"에만, 커플 그룹은 "평일 저녁 · 주말 하루 종일".

export type TipTime = 'morning' | 'lunch' | 'dinner'
/** 평일 또는 주말 하루의 설정. on = 그날 받는지, times = 받는 시간(비어 있으면 하루 종일). */
export interface TipDayPref { on: boolean; times: TipTime[] }
export interface TipPref {
  on: boolean
  weekday: TipDayPref
  weekend: TipDayPref
}

export const DEFAULT_TIP_PREF: TipPref = { on: true, weekday: { on: true, times: [] }, weekend: { on: true, times: [] } }
/** 시간대(시작 시 ~ 끝 시 직전). */
export const TIP_TIMES: { value: TipTime; label: string; hours: string; from: number; to: number }[] = [
  { value: 'morning', label: '아침', hours: '6~10시', from: 6, to: 10 },
  { value: 'lunch', label: '점심', hours: '11~14시', from: 11, to: 14 },
  { value: 'dinner', label: '저녁', hours: '17~21시', from: 17, to: 21 },
]

const cleanTimes = (value: unknown): TipTime[] => TIP_TIMES.map((t) => t.value).filter((t) => Array.isArray(value) && value.includes(t))
/** 받지 않는 날에는 시간을 남기지 않는다. */
const day = (on: boolean, times: TipTime[]): TipDayPref => ({ on, times: on ? times : [] })
const cleanDay = (value: unknown): TipDayPref => {
  const v = (value ?? {}) as Partial<TipDayPref>
  return day(v.on !== false, cleanTimes(v.times))
}

/** 저장해 둔 값을 읽을 때: 모르는 값은 기본값으로. 예전 꼴(days: 매일/평일/주말 + times 하나)도 읽는다. */
export function cleanTipPref(value: unknown): TipPref {
  const v = (value ?? {}) as Record<string, unknown>
  if (typeof v.days === 'string' || (Array.isArray(v.times) && !v.weekday && !v.weekend)) {
    const times = cleanTimes(v.times)
    return { on: v.on !== false, weekday: day(v.days !== 'weekend', times), weekend: day(v.days !== 'weekday', times) }
  }
  return { on: v.on !== false, weekday: cleanDay(v.weekday), weekend: cleanDay(v.weekend) }
}

/** 지금 이 그룹의 추천을 보여 줄 때인가. */
export function tipActive(pref: TipPref, now: Date): boolean {
  if (!pref.on) return false
  const day = now.getDay() === 0 || now.getDay() === 6 ? pref.weekend : pref.weekday
  if (!day.on) return false
  if (!day.times.length) return true
  const hour = now.getHours()
  return TIP_TIMES.some((t) => day.times.includes(t.value) && hour >= t.from && hour < t.to)
}

const timesText = (day: TipDayPref) => (day.times.length ? TIP_TIMES.filter((t) => day.times.includes(t.value)).map((t) => t.label).join('·') : '하루 종일')

/** "평일 저녁 · 주말 하루 종일", "매일 하루 종일", "평일 점심", "끔" */
export function tipPrefLabel(pref: TipPref): string {
  const { weekday, weekend } = pref
  if (!pref.on || (!weekday.on && !weekend.on)) return '끔'
  if (weekday.on && weekend.on) {
    const a = timesText(weekday), b = timesText(weekend)
    return a === b ? `매일 ${a}` : `평일 ${a} · 주말 ${b}`
  }
  return weekday.on ? `평일 ${timesText(weekday)}` : `주말 ${timesText(weekend)}`
}
