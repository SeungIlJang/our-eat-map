export type PlaceType = 'restaurant' | 'cafe' | 'market' | 'convenience' | 'etc'
export type PlaceSource = 'public' | 'kakao' | 'custom'

export interface Place {
  id: string
  source: PlaceSource
  publicId: string | null
  kakaoPlaceId: string | null
  placeUrl: string | null
  name: string
  type: PlaceType
  lat: number | null
  lng: number | null
  address: string | null
}

export interface Member { id: number; name: string; avatarUrl: string | null }

/** 그룹. 모든 기록은 그룹 하나에 속한다(혼자 쓰는 것도 구성원이 한 명인 그룹). */
export interface Group {
  id: string
  name: string
  inviteCode: string
  createdBy: number | null
  members: Member[]
  /** 내 화면에서 숨긴 그룹(서버에 저장, 나에게만 적용). 그룹 탭에만 나온다. */
  hidden?: boolean
  /** 이 그룹에서 내가 받을 추천 설정(서버에 저장). 아직 안 정했으면 null */
  tipPref?: unknown
}

export interface Eat {
  id: string
  groupId: string // 아직 그룹 목록을 못 받아 온 채 기록했으면 ''(서버가 첫 그룹에 넣는다)
  userId: number // 기록한 사람
  userName?: string | null
  place: Place
  eatenAt: string // ISO 8601
  rating: number | null
  memo: string | null
  menus: string[]
  source: 'manual' | 'auto'
  updatedAt?: string
}

/**
 * 먹자 목록. 그룹에 속한다.
 *  - later  = 담에먹자: "다음에 이거 먹자". 먹으면(doneAt) 끝난다.
 *  - season = 시즌먹자: "이때는 이거 꼭". months(먹는 달)가 있고 해마다 돌아온다. doneAt 은 그 철에 먹었다는 표시.
 */
export type WishKind = 'later' | 'season'
export interface Wish {
  id: string
  groupId: string
  userId: number | null // 올린 사람
  userName?: string | null
  kind: WishKind
  title: string
  placeName: string | null
  /** 지도 위치(선택). 장소를 검색해서 고른 것만 있고, 지도에 다른 색 핀으로 나온다. */
  lat?: number | null
  lng?: number | null
  memo: string | null
  months: number[]
  doneAt: string | null
  createdAt: string
  updatedAt?: string
}

/** 서버가 내려 주는 장소 후보(주변·검색). 카카오에서 온 값은 화면에만 쓰고 저장하지 않는다. */
export interface Candidate {
  source: PlaceSource
  placeId?: string
  publicId?: string
  kakaoPlaceId?: string
  placeUrl?: string
  name: string
  displayName?: string // 목록 표시용(카카오 표기). 저장하지 않는다.
  type: PlaceType
  lat: number | null
  lng: number | null
  address: string | null
  distance: number | null
}

export interface User {
  id: number
  email: string | null
  name: string
  avatarUrl: string | null
}

export interface LatLng { lat: number; lng: number }

export const PLACE_TYPE_LABEL: Record<PlaceType, string> = {
  restaurant: '음식점',
  cafe: '카페',
  market: '시장·노점',
  convenience: '편의점',
  etc: '기타',
}
export const PLACE_TYPES = Object.keys(PLACE_TYPE_LABEL) as PlaceType[]
