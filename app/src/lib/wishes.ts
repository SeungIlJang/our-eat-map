// 먹자 목록 계산: 지금이 철인지, 이번 철에 먹었는지, 어떤 순서로 보여 줄지.
import type { Wish } from '@/types'

const prev = (month: number) => (month === 1 ? 12 : month - 1)

/** 그 달이 먹는 달인가. */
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
