// 시간에 맞춰 그룹 고르기: 앱을 열 때 지금 시간에 추천을 받는 그룹이 딱 하나면 그 그룹을 보여 준다.
// 예) 평일 점심이면 직장 그룹, 평일 저녁·주말이면 커플 그룹.
import { TIP_TIMES, tipActive, type TipPref } from '@/lib/tipPrefs'

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * 지금이 어느 시간대인지 나타내는 값(날짜 + 아침/점심/저녁/그 밖).
 * 칩을 직접 고르면 이 값을 적어 두고, 같은 시간대 동안은 자동으로 바꾸지 않는다.
 */
export function timeSlot(now: Date): string {
  const hour = now.getHours()
  // 시간대 사이는 "앞에서 끝난 시간대 수"로 나눈다(예: 15시 = after2, 22시 = after3).
  const slot = TIP_TIMES.find((t) => hour >= t.from && hour < t.to)?.value ?? `after${TIP_TIMES.filter((t) => hour >= t.to).length}`
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}:${slot}`
}

/** 지금 시간에 추천을 받는 그룹이 딱 하나면 그 id. 없거나 둘 이상이면 null. */
export function groupForTime(groups: { id: string; pref: TipPref }[], now: Date): string | null {
  const active = groups.filter((g) => tipActive(g.pref, now))
  return active.length === 1 ? active[0].id : null
}

/** 자동으로 바꿀 그룹 id. 바꿀 필요가 없으면 null. */
export function nextScope(input: { current: string; groups: { id: string; pref: TipPref }[]; now: Date; manualSlot: string | null; enabled: boolean }): string | null {
  const { current, groups, now, manualSlot, enabled } = input
  if (!enabled || groups.length < 2) return null
  if (manualSlot === timeSlot(now)) return null // 이 시간대에 직접 고른 그룹은 그대로 둔다
  const id = groupForTime(groups, now)
  return id && id !== current ? id : null
}

/** 알림 문구에 쓸 "평일 점심", "주말" 등. */
export function timeLabel(pref: TipPref, now: Date): string {
  const weekend = now.getDay() === 0 || now.getDay() === 6
  const day = weekend ? pref.weekend : pref.weekday
  const hour = now.getHours()
  const slot = TIP_TIMES.find((t) => day.times.includes(t.value) && hour >= t.from && hour < t.to)
  return `${weekend ? '주말' : '평일'}${slot ? ' ' + slot.label : ''}`
}
