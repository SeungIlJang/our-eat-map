// 먹자 목록 계산: 지금이 철인지, 이번 철에 먹었는지, 어떤 순서로 보여 줄지.
import type { Wish } from '@/types'

const prev = (month: number) => (month === 1 ? 12 : month - 1)

/** 그 달이 먹는 달인가. */
/** 적어 둔 장소 이름이 같은 가게인가(띄어쓰기·대소문자는 무시). 먹자 목록의 장소를 가 본 가게와 잇는 데 쓴다. */
export const samePlaceName = (a: string, b: string) => {
  const key = (s: string) => s.split(' ').join('').toLowerCase()
  return !!key(a) && key(a) === key(b)
}

export const inSeason = (months: number[], month: number) => months.includes(month)

/** 먹는 달을 읽기 좋게: [11,12,1,2] → "11~2월", [3,4,9] → "3~4월, 9월", 12달 전부 → "1년 내내". */
export function seasonLabel(months: number[]): string {
  const set = new Set(months)
  if (set.size === 0) return ''
  if (set.size === 12) return '1년 내내'
  // 이어진 달끼리 묶는다. 시작은 "앞 달이 없는 달".
  const starts = [...set].filter((m) => !set.has(prev(m))).sort((a, b) => a - b)
  return starts.map((start) => {
    let end = start
    while (set.has(end === 12 ? 1 : end + 1)) end = end === 12 ? 1 : end + 1
    return start === end ? `${start}월` : `${start}~${end}월`
  }).join(', ')
}

/** 지금 철이 시작한 날(그 달 1일). 지금이 철이 아니면 null. */
export function seasonStart(months: number[], now: Date): Date | null {
  let month = now.getMonth() + 1
  if (!months.includes(month)) return null
  let year = now.getFullYear()
  // 앞 달로 거슬러 올라가 이어진 철의 첫 달을 찾는다(1년 내내면 11달 전까지만).
  for (let i = 0; i < 11 && months.includes(prev(month)); i++) {
    month = prev(month)
    if (month === 12) year -= 1
  }
  return new Date(year, month - 1, 1)
}

/** 철이 오기까지 몇 달 남았나. 지금이 철이면 0. */
export function monthsUntil(months: number[], now: Date): number {
  const current = now.getMonth() + 1
  for (let i = 0; i < 12; i++) if (months.includes(((current - 1 + i) % 12) + 1)) return i
  return 12
}

/** 다 먹은 것인가. 담에먹자는 한 번 먹으면 끝, 시즌먹자는 "이번 철에" 먹었을 때만(철이 다시 오면 다시 뜬다). */
export function isDone(wish: Wish, now: Date): boolean {
  if (!wish.doneAt) return false
  if (wish.kind === 'later') return true
  const start = seasonStart(wish.months, now)
  return start !== null && Date.parse(wish.doneAt) >= start.getTime()
}

export interface SeasonView { wish: Wish; inSeason: boolean; done: boolean; until: number }

/** 시즌먹자 보기 순서: 지금 철이고 아직 안 먹은 것 → 지금 철이고 먹은 것 → 곧 오는 순. */
export function seasonList(wishes: Wish[], now: Date): SeasonView[] {
  const rank = (v: SeasonView) => (v.inSeason ? (v.done ? 1 : 0) : 2)
  return wishes.filter((w) => w.kind === 'season')
    .map((wish) => ({ wish, inSeason: inSeason(wish.months, now.getMonth() + 1), done: isDone(wish, now), until: monthsUntil(wish.months, now) }))
    .sort((a, b) => rank(a) - rank(b) || a.until - b.until || Date.parse(b.wish.createdAt) - Date.parse(a.wish.createdAt))
}

/** 담에먹자 보기 순서: 아직 안 먹은 것(최근에 올린 순) / 먹은 것(최근에 먹은 순). */
export function laterList(wishes: Wish[]): { open: Wish[]; done: Wish[] } {
  const later = wishes.filter((w) => w.kind === 'later')
  return {
    open: later.filter((w) => !w.doneAt).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    done: later.filter((w) => w.doneAt).sort((a, b) => Date.parse(b.doneAt!) - Date.parse(a.doneAt!)),
  }
}

export interface SeasonAlert { id: number; at: Date; month: number; titles: string[] }

/**
 * 시즌 알림 계획: 철이 시작하는 달 1일 오전 10시에 "이번 달부터 먹을 철"을 알린다.
 * 같은 달에 시작하는 것은 알림 하나로 묶는다. 앱을 오래 안 열어도 오도록 앞으로 2번(올해·내년)치를 잡아 둔다.
 * 1년 내내인 것은 시작이 없으므로 알리지 않는다.
 */
export function seasonAlerts(wishes: Wish[], now: Date, times = 2): SeasonAlert[] {
  const byMonth = new Map<number, string[]>()
  for (const wish of wishes) {
    if (wish.kind !== 'season') continue
    const set = new Set(wish.months)
    if (set.size === 0 || set.size === 12) continue
    for (const month of set) {
      if (set.has(prev(month))) continue // 철의 첫 달만
      const titles = byMonth.get(month) ?? []
      if (!titles.includes(wish.title)) titles.push(wish.title)
      byMonth.set(month, titles)
    }
  }
  const alerts: SeasonAlert[] = []
  for (const [month, titles] of byMonth) {
    let made = 0
    for (let year = now.getFullYear(); made < times; year++) {
      const at = new Date(year, month - 1, 1, 10, 0, 0)
      if (at.getTime() <= now.getTime()) continue
      // 알림 번호는 "해+달"로 정해 두어, 다시 예약해도 같은 알림이 겹치지 않는다.
      alerts.push({ id: 7_000_000 + (year % 100) * 100 + month, at, month, titles })
      made += 1
    }
  }
  return alerts.sort((a, b) => a.at.getTime() - b.at.getTime())
}

/** 알림 문구: "방어회, 굴 먹을 철이에요" / 많으면 "방어회, 굴, 과메기 외 2개". */
export function seasonAlertText(alert: SeasonAlert): { title: string; body: string } {
  const shown = alert.titles.slice(0, 3).join(', ')
  const rest = alert.titles.length - 3
  return { title: `${alert.month}월, 시즌먹자`, body: `${shown}${rest > 0 ? ` 외 ${rest}개` : ''} 먹을 철이에요` }
}
