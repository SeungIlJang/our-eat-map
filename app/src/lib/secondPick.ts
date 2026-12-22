// 2차 추천: 방금 식사한 곳 주변의 카페·술집·디저트를 골라 준다.
// 기준은 폰 위치가 아니라 방금 기록한 가게의 위치다(위치를 켜지 않아도 되고, 새로 저장하는 위치도 없다).
import { findVisited, visitedPlaces } from '@/lib/places'
import type { Candidate, Eat, Place, Wish } from '@/types'

export type SecondKind = 'cafe' | 'bar' | 'dessert'
export const SECOND_KINDS: { value: SecondKind; label: string }[] = [
  { value: 'cafe', label: '카페' }, { value: 'bar', label: '술집' }, { value: 'dessert', label: '디저트' },
]
export type SecondCandidate = Candidate & { category?: string }

export const SECOND_RULES = { hours: 3, radius: 500, limit: 5 }

/** 2차의 기준이 되는 기록: 요즘 3시간 안에 먹은 것 중 가장 최근, 위치를 아는 가게. 없으면 null. */
export function secondAnchor(eats: Eat[], now: Date, hours = SECOND_RULES.hours): Eat | null {
  let best: Eat | null = null
  for (const eat of eats) {
    const at = new Date(eat.eatenAt).getTime()
    if (at > now.getTime() || now.getTime() - at > hours * 3600_000) continue
    if (eat.place.lat === null || eat.place.lng === null) continue
    if (!best || at > new Date(best.eatenAt).getTime()) best = eat
  }
  return best
}

/** 먼저 보여 줄 종류: 저녁·밤에는 술집, 그 밖에는 카페. */
export const defaultSecondKind = (now: Date): SecondKind => (now.getHours() >= 17 || now.getHours() < 4 ? 'bar' : 'cafe')

export interface SecondItem { candidate: SecondCandidate; visited: Place | null; wished: boolean }

const sameName = (a: string, b: string) => a.replace(/\s+/g, '') === b.replace(/\s+/g, '')

/**
 * 보여 줄 순서: 먹자에 올려 둔 곳 → 가 본 곳 → 처음인 곳. 같은 묶음 안에서는 가까운 순.
 * 방금 먹은 그 가게는 뺀다.
 */
export function rankSecond(candidates: SecondCandidate[], eats: Eat[], wishes: Wish[], anchor: Place, limit = SECOND_RULES.limit): SecondItem[] {
  const places = visitedPlaces(eats)
  const wished = wishes.filter((w) => !w.doneAt && w.placeName).map((w) => w.placeName!)
  const items = candidates
    .filter((c) => findVisited(c, [anchor]) === undefined && !sameName(c.name, anchor.name))
    .map((candidate, order) => {
      const name = candidate.displayName ?? candidate.name
      return { candidate, visited: findVisited(candidate, places) ?? null, wished: wished.some((w) => sameName(w, name)), order }
    })
  const rank = (i: { visited: Place | null; wished: boolean }) => (i.wished ? 0 : i.visited ? 1 : 2)
  return items
    .sort((a, b) => rank(a) - rank(b) || (a.candidate.distance ?? Infinity) - (b.candidate.distance ?? Infinity) || a.order - b.order)
    .slice(0, limit)
    .map(({ candidate, visited, wished }) => ({ candidate, visited, wished }))
}
