// 바로 추천("지금 뭐 먹지?"): 누르는 즉시, 지금 먹을 만한 것을 하나씩 골라 준다.
// "오늘의 추천"과 달리 조건(요일 습관·날씨·추천 설정의 시간)을 기다리지 않고 언제든 답한다.
// 기기에 있는 기록과 먹자 목록만으로 계산한다.
import type { Eat, LatLng, Place, Wish } from '@/types'
import { distanceMeters } from '@/lib/places'
import { relativeDay } from '@/lib/datetime'
import { rankPlaces } from '@/lib/stats'
import { inSeason, isDone, seasonLabel } from '@/lib/wishes'

export type Slot = 'morning' | 'lunch' | 'dinner' | 'other'
/** 시간대: 아침 5~10시, 점심 11~15시, 저녁 16~21시, 그 밖. */
export const slotOf = (d: Date): Slot => {
  const h = d.getHours()
  return h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 16 ? 'lunch' : h >= 16 && h < 22 ? 'dinner' : 'other'
}
const SLOT_LABEL: Record<Slot, string> = { morning: '아침', lunch: '점심', dinner: '저녁', other: '이 시간' }

export interface InstantPick {
  key: string
  kind: 'place' | 'wish'
  title: string
  sub: string
  /** 왜 골랐는지 한 줄 */
  reason: string
  groupId: string
  place?: Place
  menu?: string
  wish?: Wish
}

/** 고르는 기준(임의값으로 시작). */
export const PICK_RULES = { skipDays: 2, lowRating: 2.5, longDays: 60, restDays: 14, slotShare: 0.5, shuffle: 2, nearKm: 30 }

/** 기준 자리에서 너무 먼 곳인가(서울에 있는데 제주의 가게를 권하지 않게). 좌표를 모르는 곳은 멀다고 보지 않는다. */
export const tooFar = (near: LatLng | null, lat: number | null | undefined, lng: number | null | undefined) =>
  !!near && typeof lat === 'number' && typeof lng === 'number' && distanceMeters(near, { lat, lng }) > PICK_RULES.nearKm * 1000
const DAY = 86400000

/**
 * 지금 먹을 만한 후보를 추천 순서대로 돌려준다(누를 때마다 순서가 조금씩 달라진다).
 * - 가게: 음식점만. 별점(없으면 간 횟수로 대신), 지금 시간대에 간 비율, 간 횟수, 오랜만인지로 점수를 매긴다.
 *   어제·오늘 간 곳과, 별점을 적었는데 낮은 곳은 뺀다. 별점이 없는 곳은 빼지 않는다.
 * - 먹자: 아직 안 먹은 담에먹자, 지금이 철인 시즌먹자.
 * - near(지금 있는 곳, 모르면 요즘 주로 먹는 동네)가 있으면 거기서 30km 안의 곳만 고른다.
 */
export function instantPicks(all: Eat[], wishes: Wish[], now: Date, rng: () => number = Math.random, limit = 8, near: LatLng | null = null): InstantPick[] {
  // 가게는 음식점만 고른다(카페·시장·편의점은 뺀다).
  const eats = all.filter((e) => e.place.type === 'restaurant')
  const slot = slotOf(now)
  const scored: { pick: InstantPick; score: number }[] = []

  const byPlace = new Map<string, Eat[]>()
  for (const eat of eats) byPlace.set(eat.place.id, [...(byPlace.get(eat.place.id) ?? []), eat])
  for (const stat of rankPlaces(eats)) {
    const days = Math.floor((now.getTime() - Date.parse(stat.lastEatenAt)) / DAY)
    if (days < PICK_RULES.skipDays) continue
    if (tooFar(near, stat.place.lat, stat.place.lng)) continue
    if (stat.avgRating !== null && stat.avgRating < PICK_RULES.lowRating) continue
    const mine = byPlace.get(stat.place.id) ?? []
    const share = mine.length ? mine.filter((e) => slotOf(new Date(e.eatenAt)) === slot).length / mine.length : 0
    // 별점은 안 적는 기록이 더 많다. 별점이 없으면 빼지 않고, 여러 번 간 것을 좋아한다는 표시로 본다(2번 3.75 … 4번 이상 4.25).
    const liked = stat.avgRating ?? Math.min(3.5 + (stat.count - 1) * 0.25, 4.25)
    const score = liked + 2 * share + Math.min(stat.count, 5) * 0.2 + (days >= PICK_RULES.longDays ? 1.5 : days >= PICK_RULES.restDays ? 1 : 0)
    const reason = share >= PICK_RULES.slotShare && stat.count >= 2 && slot !== 'other' ? `${SLOT_LABEL[slot]}에 자주 간 곳이에요`
      : days >= PICK_RULES.longDays ? '오랜만에 어떠세요?'
      : stat.avgRating !== null && stat.avgRating >= 4 ? '별점을 높게 준 곳이에요'
      : `${stat.count}번 간 곳이에요`
    const menu = stat.topMenus[0]
    const latest = [...mine].sort((a, b) => Date.parse(b.eatenAt) - Date.parse(a.eatenAt))[0]
    scored.push({
      score,
      pick: {
        key: `place:${stat.place.id}`, kind: 'place', title: stat.place.name, reason, groupId: latest?.groupId ?? '', place: stat.place, menu,
        sub: [menu, `${stat.count}번`, stat.avgRating !== null ? `별점 ${stat.avgRating.toFixed(1)}` : null, `마지막 ${relativeDay(stat.lastEatenAt, now)}`].filter(Boolean).join(' · '),
      },
    })
  }

  for (const wish of wishes) {
    if (isDone(wish, now)) continue
    if (wish.kind === 'season' && !inSeason(wish.months, now.getMonth() + 1)) continue
    if (tooFar(near, wish.lat, wish.lng)) continue
    scored.push({
      score: wish.kind === 'season' ? 5 : 4.6,
      pick: {
        key: `wish:${wish.id}`, kind: 'wish', title: wish.title, groupId: wish.groupId, wish, menu: wish.title,
        reason: wish.kind === 'season' ? `지금이 철이에요 (${seasonLabel(wish.months)})` : '담에먹자에 올려 둔 거예요',
        sub: [wish.placeName, wish.memo].filter(Boolean).join(' · '),
      },
    })
  }

  return scored.map((s) => ({ ...s, score: s.score + rng() * PICK_RULES.shuffle }))
    .sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.pick)
}
