// 추천 알림: 그룹별 "추천 설정"의 시간대가 시작될 즈음 "뭐 먹지?"를 폰이 스스로 띄운다.
// 서버를 거치지 않는 예약 알림이라, 그 시각에 추천을 새로 고르지는 못한다. 그래서 문구만 알리고,
// 누르면 앱이 열리면서 그 순간의 기록·위치로 "지금 뭐 먹지?"를 골라 보여 준다.
import { TIP_TIMES, type TipPref, type TipTime } from '@/lib/tipPrefs'
import { recorded, slotsFor } from '@/lib/mealNotify'

export const TIP_ID_MIN = 9_000_000
export const TIP_ID_MAX = 9_999_999

/** 시간대마다 알림을 띄울 시각(대개 메뉴를 고민하기 시작할 즈음). */
export const TIP_ALERT_AT: Record<TipTime, { hour: number; minute: number; label: string }> = {
  morning: { hour: 7, minute: 30, label: '아침' },
  lunch: { hour: 11, minute: 30, label: '점심' },
  dinner: { hour: 17, minute: 30, label: '저녁' },
}
const DAYS = 7

export interface TipAlert { id: number; at: Date; time: TipTime }

/** 오늘부터 7일 동안 띄울 알림. 이미 지난 시각과, 그 시간대에 이미 먹었다고 기록한 것은 뺀다. */
export function tipAlerts(prefs: TipPref[], eatenAt: Date[], now: Date): TipAlert[] {
  const out: TipAlert[] = []
  for (let i = 0; i < DAYS; i++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
    const slots = slotsFor(prefs, date)
    TIP_TIMES.forEach((t, k) => {
      if (!slots.has(t.value) || recorded(eatenAt, date, t.value)) return
      const { hour, minute } = TIP_ALERT_AT[t.value]
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute)
      if (at <= now) return
      const ymd = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()
      out.push({ id: TIP_ID_MIN + (ymd % 100000) * 10 + k, at, time: t.value })
    })
  }
  return out
}

export function tipAlertText(time: TipTime) {
  return { title: `${TIP_ALERT_AT[time].label} 뭐 먹지?`, body: '눌러서 지금 먹을 만한 곳을 추천받아 보세요.' }
}
