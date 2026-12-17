// 알림 목록: 켜 둔 예약 알림(추천·식사·시즌)이 앞으로 언제 무슨 문구로 울릴지 한데 모은다.
// 폰에 예약하는 것과 같은 계산을 쓰므로, PC 브라우저에서도 같은 목록이 보인다.
import { mealAlertText, mealAlerts } from '@/lib/mealNotify'
import { tipAlertText, tipAlerts } from '@/lib/tipNotify'
import type { TipPref } from '@/lib/tipPrefs'
import { seasonAlertText, seasonAlerts } from '@/lib/wishes'
import type { Wish } from '@/types'

export type AlertKind = 'tip' | 'meal' | 'season'
export const ALERT_KIND_LABEL: Record<AlertKind, string> = { tip: '추천', meal: '식사', season: '시즌' }

export interface UpcomingAlert { key: string; kind: AlertKind; at: Date; title: string; body: string }
export interface AlertSwitches { tip: boolean; meal: boolean; season: boolean }

/** 켜 둔 알림만, 시각 순으로. 시즌 알림은 가장 가까운 한 번씩만(내년 치는 빼고) 보여 준다. */
export function upcomingAlerts(on: AlertSwitches, prefs: TipPref[], eatenAt: Date[], wishes: Wish[], now: Date, limit = 30): UpcomingAlert[] {
  const out: UpcomingAlert[] = []
  if (on.tip) for (const a of tipAlerts(prefs, eatenAt, now)) out.push({ key: `tip-${a.id}`, kind: 'tip', at: a.at, ...tipAlertText(a.time) })
  if (on.meal) for (const a of mealAlerts(prefs, eatenAt, now)) out.push({ key: `meal-${a.id}`, kind: 'meal', at: a.at, ...mealAlertText(a.time) })
  if (on.season) {
    const seen = new Set<number>()
    for (const a of seasonAlerts(wishes, now).sort((x, y) => x.at.getTime() - y.at.getTime())) {
      if (seen.has(a.month)) continue
      seen.add(a.month)
      out.push({ key: `season-${a.id}`, kind: 'season', at: a.at, ...seasonAlertText(a) })
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, limit)
}
