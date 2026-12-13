import { cleanMenuNames } from './menuBoard.ts'
import type { Row } from '../types.ts'
import { invalid } from './http.ts'
import { PLACE_TYPES, validCoord, type PlaceType } from './places.ts'

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const text = (value: unknown, max: number) => {
  const s = typeof value === 'string' ? value.trim() : ''
  if (s.length > max) throw invalid(`${max}자 이내로 입력해 주세요.`)
  return s
}
const coord = (lat: unknown, lng: unknown) => (validCoord(lat, lng) ? { lat: lat as number, lng: lng as number } : null)

export type EatInput = {
  eatenAt: string
  rating: number | null
  memo: string | null
  menus: string[]
  source: 'manual' | 'auto'
}

export const parseEat = (body: Row): EatInput => {
  const time = Date.parse(String(body.eatenAt ?? ''))
  if (!Number.isFinite(time)) throw invalid('먹은 시각이 올바르지 않습니다.')
  if (time > Date.now() + 24 * 3600 * 1000) throw invalid('먹은 시각이 미래입니다.')

  let rating: number | null = null
  if (body.rating !== null && body.rating !== undefined) {
    rating = Number(body.rating)
    if (!(rating >= 0.5 && rating <= 5) || rating * 2 !== Math.round(rating * 2)) throw invalid('별점은 0.5~5 사이 0.5 단위입니다.')
  }

  const menus: string[] = []
  if (body.menus !== undefined && !Array.isArray(body.menus)) throw invalid('메뉴 형식이 올바르지 않습니다.')
  for (const raw of (body.menus ?? []) as unknown[]) {
    const name = text(raw, 40)
    if (name && !menus.includes(name)) menus.push(name)
  }
  if (menus.length > 20) throw invalid('메뉴는 20개까지 적을 수 있습니다.')

  return {
    eatenAt: new Date(time).toISOString(),
    rating,
    memo: text(body.memo, 200) || null,
    menus,
    source: body.source === 'auto' ? 'auto' : 'manual',
  }
}

export type PlaceInput = {
  id: string | null
  publicId: string | null
  kakaoPlaceId: string | null
  placeUrl: string | null
  name: string
  type: PlaceType
  /** 이미 있는 장소의 유형을 사용자가 일부러 바꿨다. 이때만 장소의 유형을 고친다(기기에 남은 옛 값으로 덮어쓰지 않게). */
  setType: boolean
  position: { lat: number; lng: number } | null // 공공데이터·직접 등록 장소의 좌표
  device: { lat: number; lng: number } | null // 기록할 때의 기기 위치(카카오 장소의 좌표로 쓴다)
  hint: { lat: number; lng: number } | null // 검색 결과의 가게 위치. 공공데이터와 짝을 찾고, 기기 위치가 없으면 좌표로 저장한다
  address: string | null
  menuBoard: string[] // 메뉴판 사진에서 읽은 메뉴(처음 기록하는 가게라 아직 등록하지 못한 것)
}

export const parsePlace = (value: unknown): PlaceInput => {
  if (!value || typeof value !== 'object') throw invalid('장소를 선택해 주세요.')
  const p = value as Row
  const id = typeof p.id === 'string' && UUID.test(p.id) ? p.id.toLowerCase() : null
  const name = text(p.name, 80)
  if (!id && !name) throw invalid('장소 이름을 입력해 주세요.')
  const placeUrl = text(p.placeUrl, 200)
  return {
    id,
    publicId: text(p.publicId, 40) || null,
    kakaoPlaceId: /^\d{1,20}$/.test(String(p.kakaoPlaceId ?? '')) ? String(p.kakaoPlaceId) : null,
    placeUrl: /^https?:\/\/place\.map\.kakao\.com\//.test(placeUrl) ? placeUrl : null,
    name,
    type: PLACE_TYPES.includes(p.type) ? p.type : 'etc',
    setType: p.setType === true && PLACE_TYPES.includes(p.type),
    position: coord(p.lat, p.lng),
    device: coord(p.deviceLat, p.deviceLng),
    hint: coord(p.hintLat, p.hintLng),
    address: text(p.address, 200) || null,
    menuBoard: cleanMenuNames(p.menuBoard),
  }
}
