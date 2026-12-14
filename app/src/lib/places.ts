import type { PlacePayload } from '@/api'
import type { Candidate, Eat, LatLng, Place } from '@/types'

export const distanceMeters = (a: LatLng, b: LatLng) => {
  const rad = Math.PI / 180
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

export const formatDistance = (m: number | null) => (m === null ? '' : m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`)

type CandidateIds = Pick<Candidate, 'placeId' | 'publicId' | 'kakaoPlaceId'>

/** 후보가 내가 가 본 장소인지 찾는다(장소 id, 공공데이터 id, 카카오 place id 중 하나라도 같으면 같은 곳). */
export function findVisited(candidate: CandidateIds, places: Place[]): Place | undefined {
  return places.find((p) =>
    (!!candidate.placeId && p.id === candidate.placeId)
    || (!!candidate.publicId && p.publicId === candidate.publicId)
    || (!!candidate.kakaoPlaceId && p.kakaoPlaceId === candidate.kakaoPlaceId))
}

/** 기록에 나온 장소 목록(중복 없이, 최근에 간 순). */
export function visitedPlaces(eats: Eat[]): Place[] {
  const seen = new Map<string, Place>()
  for (const eat of [...eats].sort((a, b) => Date.parse(b.eatenAt) - Date.parse(a.eatenAt))) {
    if (!seen.has(eat.place.id)) seen.set(eat.place.id, eat.place)
  }
  return [...seen.values()]
}

/** 가 본 곳 먼저, 그 안에서는 가까운 순. */
export function sortCandidates<T extends { visited: boolean; distance: number | null }>(items: T[]): T[] {
  return [...items].sort((a, b) => Number(b.visited) - Number(a.visited) || (a.distance ?? Infinity) - (b.distance ?? Infinity))
}

/** "여기가 맞나요?"를 물을 기준(임의값. 써 보면서 조정한다). */
export const HERE_RULES = {
  visitedMeters: 50, // 가 본 곳은 이 거리 안이면 묻는다
  newMeters: 30, // 처음 가는 곳은 이 거리 안이고
  newGapMeters: 15, // 두 번째로 가까운 곳보다 이만큼 더 가까울 때만 묻는다
  accuracyMeters: 50, // 위치 오차가 이보다 크면 묻지 않는다
}

/**
 * 지금 있는 가게로 보이는 후보 하나를 고른다. 확신이 없으면 null(목록에서 고르게 한다).
 * - 가 본 곳이 50m 안에 있으면 그중 가장 가까운 곳.
 * - 아니면 가장 가까운 곳이 30m 안이고 두 번째보다 뚜렷이 가까울 때 그곳.
 * distance 는 방금 잡은 기기 위치에서 잰 거리(m)여야 한다.
 */
export function likelyHere<T extends { visited: boolean; distance: number | null }>(items: T[], accuracy: number | null = null, rules = HERE_RULES): T | null {
  if (accuracy !== null && accuracy > rules.accuracyMeters) return null
  const near = items.filter((i): i is T & { distance: number } => i.distance !== null).sort((a, b) => a.distance - b.distance)
  const visited = near.find((i) => i.visited && i.distance <= rules.visitedMeters)
  if (visited) return visited
  const [first, second] = near
  if (!first || first.distance > rules.newMeters) return null
  if (second && second.distance - first.distance < rules.newGapMeters) return null
  return first
}

// 기기 위치가 가게에서 이 거리 안이면 "그 자리에서 기록했다"고 보고 기기 위치를 장소 좌표로 쓴다.
const ON_SITE_METERS = 150

/**
 * 후보를 저장할 장소로 바꾼다. 서버(worker/src/routes/eats.ts)와 같은 규칙을 따른다.
 * - 공공데이터에 있는 곳: 그 이름·주소·좌표를 저장한다.
 * - 카카오에서만 찾은 곳: 이름은 사용자가 확인한 값, 주소는 저장하지 않는다.
 *   좌표는 그 자리에서 기록했으면 기기 위치, 멀리서 기록했으면 검색 결과의 가게 위치를 쓴다
 *   (지도에 핀이 생기도록 2026-12-10 에 바꿨다. 카카오 정책상 검색 좌표 저장은 제한되므로 알고 정한 것이다).
 * - 직접 등록: 입력한 이름과 찍은 위치(없으면 기기 위치).
 */
export function placeFromCandidate(candidate: Candidate, name: string, device: LatLng | null): { place: Place; payload: PlacePayload } {
  const id = candidate.placeId ?? crypto.randomUUID()
  const spot = candidate.lat !== null && candidate.lng !== null ? { lat: candidate.lat, lng: candidate.lng } : null
  const base = { id, name, type: candidate.type }
  const kakao = candidate.kakaoPlaceId ? { kakaoPlaceId: candidate.kakaoPlaceId, placeUrl: candidate.placeUrl } : {}
  const ids = { publicId: candidate.publicId ?? null, kakaoPlaceId: candidate.kakaoPlaceId ?? null, placeUrl: candidate.placeUrl ?? null }

  if (candidate.publicId) {
    return {
      place: { ...base, ...ids, source: 'public', name: candidate.name, lat: spot?.lat ?? null, lng: spot?.lng ?? null, address: candidate.address },
      payload: { ...base, ...kakao, name: candidate.name, publicId: candidate.publicId, lat: spot?.lat, lng: spot?.lng, address: candidate.address ?? undefined },
    }
  }
  if (candidate.kakaoPlaceId) {
    const onSite = device && spot && distanceMeters(device, spot) <= ON_SITE_METERS ? device : null
    const at = onSite ?? spot
    return {
      place: { ...base, ...ids, source: 'kakao', lat: at?.lat ?? null, lng: at?.lng ?? null, address: null },
      payload: { ...base, ...kakao, deviceLat: onSite?.lat, deviceLng: onSite?.lng, hintLat: spot?.lat, hintLng: spot?.lng },
    }
  }
  const at = spot ?? device
  return {
    place: { ...base, ...ids, source: 'custom', lat: at?.lat ?? null, lng: at?.lng ?? null, address: candidate.address },
    payload: { ...base, lat: at?.lat, lng: at?.lng, address: candidate.address ?? undefined },
  }
}
