// 식사 알림: 그룹별 "추천 설정"의 시간대가 끝나 갈 즈음 "식사하셨나요?"를 폰이 스스로 띄운다.
// 위치는 보지 않는다(앱이 꺼져 있을 때 위치를 쓰지 않는다). 알림을 누르면 기록 시트가 열리고,
// 그때 잡은 위치로 "여기가 맞나요?"가 가게를 찾아 준다.
import { TIP_TIMES, type TipPref, type TipTime } from '@/lib/tipPrefs'

export const MEAL_ID_MIN = 8_000_000
export const MEAL_ID_MAX = 8_999_999

/** 시간대마다 알림을 띄울 시각(대개 다 먹었을 즈음). */
export const MEAL_ALERT_AT: Record<TipTime, { hour: number; minute: number; label: string }> = {
  morning: { hour: 9, minute: 0, label: '아침' },
  lunch: { hour: 13, minute: 0, label: '점심' },
  dinner: { hour: 19, minute: 30, label: '저녁' },
}
/** "하루 종일"로 둔 그룹은 점심·저녁에 묻는다(아침까지 묻기엔 너무 잦다). */
const ALL_DAY: TipTime[] = ['lunch', 'dinner']
const DAYS = 7

export interface MealAlert { id: number; at: Date; time: TipTime }

/** 그날 이 시간대에 알림을 받을 그룹이 하나라도 있는가. */
export function slotsFor(prefs: TipPref[], date: Date): Set<TipTime> {
  const weekend = date.getDay() === 0 || date.getDay() === 6
  const out = new Set<TipTime>()
  for (const pref of prefs) {
    if (!pref.on) continue
    const day = weekend ? pref.weekend : pref.weekday
    if (!day.on) continue
    for (const t of day.times.length ? day.times : ALL_DAY) out.add(t)
  }
  return out
}

/** 그 시간대에 이미 기록한 것이 있는가(있으면 묻지 않는다). */
export const recorded = (eatenAt: Date[], date: Date, time: TipTime) => {
  const slot = TIP_TIMES.find((t) => t.value === time)!
  return eatenAt.some((d) => d.toDateString() === date.toDateString() && d.getHours() >= slot.from && d.getHours() < slot.to)
}

/** 오늘부터 7일 동안 띄울 알림. 이미 지난 시각과 이미 기록한 시간대는 뺀다. */
export function mealAlerts(prefs: TipPref[], eatenAt: Date[], now: Date): MealAlert[] {
  const out: MealAlert[] = []
  for (let i = 0; i < DAYS; i++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
    const slots = slotsFor(prefs, date)
    TIP_TIMES.forEach((t, k) => {
      if (!slots.has(t.value) || recorded(eatenAt, date, t.value)) return
      const { hour, minute } = MEAL_ALERT_AT[t.value]
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute)
      if (at <= now) return
      const ymd = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()
      out.push({ id: MEAL_ID_MIN + (ymd % 100000) * 10 + k, at, time: t.value })
    })
  }
  return out
}

export function mealAlertText(time: TipTime) {
  return { title: `${MEAL_ALERT_AT[time].label} 맛있게 드셨나요?`, body: '지금 있는 식당을 찾아 바로 기록할 수 있어요.' }
}
