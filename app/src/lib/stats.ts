// 랭킹·통계 계산. 기기에 받아 둔 기록만으로 계산하므로 오프라인에서도, 필터를 바꿔도 바로 나온다.
import type { Eat, Place, PlaceType } from '@/types'

export type Period = 'month' | '3months' | 'all'
export type RankSort = 'count' | 'rating' | 'recent'

export const PERIOD_LABEL: Record<Period, string> = { month: '이번 달', '3months': '3개월', all: '전체' }

/** 기간의 시작 시각. 이번 달 = 이번 달 1일 0시, 3개월 = 석 달 전 같은 날 0시. */
export function periodStart(period: Period, now: Date): Date | null {
  if (period === 'all') return null
  if (period === 'month') return new Date(now.getFullYear(), now.getMonth(), 1)
  return new Date(now.getFullYear(), now.getMonth() - 3, now.getDate())
}

export function filterEats(eats: Eat[], opts: { period: Period; types: PlaceType[]; now: Date }): Eat[] {
  const start = periodStart(opts.period, opts.now)?.getTime() ?? -Infinity
  return eats.filter((e) => Date.parse(e.eatenAt) >= start && (opts.types.length === 0 || opts.types.includes(e.place.type)))
}

export interface PlaceStat {
  place: Place
  count: number
  avgRating: number | null
  topMenus: string[] // 많이 먹은 순
  menus: MenuCount[] // 이 장소에서 먹은 메뉴와 횟수(많이 먹은 순)
  lastEatenAt: string
}

export interface MenuCount { name: string; count: number }

/** 메뉴마다 몇 번 먹었는지. 많이 먹은 순, 같으면 최근에 먹은 것이 앞. (eats 는 최신순이어야 한다) */
/** 기록이 있는 달(현지 시각). key 는 "2026-12". */
export const monthKey = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
export interface MonthCount { key: string; label: string; count: number }
/** 기록이 있는 달을 최신순으로. 올해가 아닌 달에는 연도를 붙인다("2025년 11월"). */
export function monthsOf(eats: Eat[], now: Date): MonthCount[] {
  const counts = new Map<string, number>()
  for (const eat of eats) counts.set(monthKey(eat.eatenAt), (counts.get(monthKey(eat.eatenAt)) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([key, count]) => {
    const [year, month] = key.split('-').map(Number)
    return { key, label: year === now.getFullYear() ? `${month}월` : `${year}년 ${month}월`, count }
  })
}

/** 메뉴 이름을 고친다. 순서는 그대로 두고, 고친 이름이 이미 있으면 하나로 합친다. */
export function renameMenu(menus: string[], from: string, to: string): string[] {
  return [...new Set(menus.map((m) => (m === from ? to : m)))]
}

export function menuCounts(eats: Eat[]): MenuCount[] {
  const counts = new Map<string, number>()
  for (const eat of eats) for (const menu of eat.menus) counts.set(menu, (counts.get(menu) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }))
}

/** "닭강정 3번 · 고로케 2번" */
export const menuCountText = (menus: MenuCount[], limit = 3) => menus.slice(0, limit).map((m) => `${m.name} ${m.count}번`).join(' · ')

/** 메뉴를 많이 먹은 순으로. 횟수가 같으면 최근에 먹은 것이 앞. (eats 는 최신순이어야 한다) */
export function menuRanking(eats: Eat[]): string[] {
  return menuCounts(eats).map((m) => m.name)
}

const byRecent = (a: Eat, b: Eat) => Date.parse(b.eatenAt) - Date.parse(a.eatenAt)

export function rankPlaces(eats: Eat[], sort: RankSort = 'count'): PlaceStat[] {
  const groups = new Map<string, Eat[]>()
  for (const eat of [...eats].sort(byRecent)) {
    const list = groups.get(eat.place.id)
    if (list) list.push(eat)
    else groups.set(eat.place.id, [eat])
  }
  const stats = [...groups.values()].map((list): PlaceStat => {
    const ratings = list.map((e) => e.rating).filter((r): r is number => r !== null)
    return {
      place: list[0].place,
      count: list.length,
      avgRating: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      topMenus: menuRanking(list),
      menus: menuCounts(list),
      lastEatenAt: list[0].eatenAt,
    }
  })
  const recent = (a: PlaceStat, b: PlaceStat) => Date.parse(b.lastEatenAt) - Date.parse(a.lastEatenAt)
  if (sort === 'recent') return stats.sort(recent)
  if (sort === 'rating') return stats.sort((a, b) => (b.avgRating ?? -1) - (a.avgRating ?? -1) || b.count - a.count || recent(a, b))
  return stats.sort((a, b) => b.count - a.count || recent(a, b))
}

/** 메뉴 하나(어느 곳의 무슨 메뉴)의 통계. 같은 이름의 메뉴라도 곳이 다르면 따로 센다. */
export interface MenuStat {
  key: string // 장소 id + 메뉴
  place: Place
  menu: string
  count: number
  avgRating: number | null
  lastEatenAt: string
}

/**
 * 많이 먹은 메뉴 순위. 한 곳에서 여러 가지를 먹으면(시장, 메뉴가 많은 식당) 메뉴마다 따로 센다.
 * 한 번에 메뉴를 여러 개 적은 기록은 그 메뉴 각각에 한 번씩 들어간다.
 */
export function rankMenus(eats: Eat[], sort: RankSort = 'count'): MenuStat[] {
  const groups = new Map<string, { place: Place; menu: string; list: Eat[] }>()
  for (const eat of [...eats].sort(byRecent)) {
    for (const menu of eat.menus) {
      const key = `${eat.place.id}\u0000${menu}`
      const group = groups.get(key)
      if (group) group.list.push(eat)
      else groups.set(key, { place: eat.place, menu, list: [eat] })
    }
  }
  const stats = [...groups.entries()].map(([key, g]): MenuStat => {
    const ratings = g.list.map((e) => e.rating).filter((r): r is number => r !== null)
    return { key, place: g.place, menu: g.menu, count: g.list.length, avgRating: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null, lastEatenAt: g.list[0].eatenAt }
  })
  const recent = (a: MenuStat, b: MenuStat) => Date.parse(b.lastEatenAt) - Date.parse(a.lastEatenAt)
  if (sort === 'recent') return stats.sort(recent)
  if (sort === 'rating') return stats.sort((a, b) => (b.avgRating ?? -1) - (a.avgRating ?? -1) || b.count - a.count || recent(a, b))
  return stats.sort((a, b) => b.count - a.count || recent(a, b))
}

export interface Concentration {
  total: number // 전체 기록 수
  places: number // 간 곳 수
  topN: number // 상위 몇 곳인지(최대 3)
  topCount: number // 상위 topN 곳의 기록 수
  percent: number
}

/** 편중도: 전체 기록 중 많이 간 상위 3곳이 차지하는 비율. */
export function concentration(stats: PlaceStat[]): Concentration | null {
  const total = stats.reduce((sum, s) => sum + s.count, 0)
  if (total === 0) return null
  const top = [...stats].sort((a, b) => b.count - a.count).slice(0, 3)
  const topCount = top.reduce((sum, s) => sum + s.count, 0)
  return { total, places: stats.length, topN: top.length, topCount, percent: Math.round((topCount / total) * 100) }
}

/** 안 간 지 오래된 곳: 두 번 이상 갔는데 마지막 방문이 30일 넘은 곳. 많이 갔던 곳이 앞. */
export function stalePlaces(allStats: PlaceStat[], now: Date, days = 30, limit = 5): PlaceStat[] {
  const cutoff = now.getTime() - days * 86400000
  return allStats
    .filter((s) => s.count >= 2 && Date.parse(s.lastEatenAt) < cutoff)
    .sort((a, b) => b.count - a.count || Date.parse(a.lastEatenAt) - Date.parse(b.lastEatenAt))
    .slice(0, limit)
}
