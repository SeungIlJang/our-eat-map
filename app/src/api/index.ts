import { request } from './client'
import type { Candidate, Eat, LatLng, PlaceType, User, Group, Place, Wish, WishKind } from '@/types'

/** 기록을 저장할 때 함께 보내는 장소. 서버가 같은 가게를 찾아 하나로 모은다. */
export interface PlacePayload {
  id: string
  name: string
  type: PlaceType
  /** 이미 있는 장소의 유형을 일부러 바꿨을 때만 true. 서버가 그 장소의 유형을 고친다. */
  setType?: boolean
  publicId?: string
  kakaoPlaceId?: string
  placeUrl?: string
  lat?: number
  lng?: number
  address?: string
  deviceLat?: number
  deviceLng?: number
  hintLat?: number
  hintLng?: number
  /** 메뉴판 사진에서 읽었지만 아직 서버에 등록하지 못한 메뉴(처음 기록하는 가게). 기록을 저장할 때 그 가게의 메뉴로 등록된다. */
  menuBoard?: string[]
}

export interface EatPayload {
  groupId: string
  eatenAt: string
  rating: number | null
  memo: string | null
  menus: string[]
  source: 'manual' | 'auto'
  place: PlacePayload
}

export interface WishPayload {
  groupId: string
  kind: WishKind
  title: string
  placeName: string | null
  lat: number | null
  lng: number | null
  memo: string | null
  months: number[]
  doneAt: string | null
}

export type SourceStatus = 'ok' | 'off' | 'error'
export interface CandidateResult { candidates: Candidate[]; sources: { public?: SourceStatus; kakao?: SourceStatus } }

/** 가게를 가리키는 id 들(장소 id, 공공데이터 id, 카카오 place id 중 아는 것). */
type PlaceIdsParam = { placeId?: string | null; publicId?: string | null; kakaoPlaceId?: string | null }
const idEntries = (ids: PlaceIdsParam) => Object.entries(ids).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].length > 0)

const at = (pos?: LatLng | null) => (pos ? `&lat=${pos.lat}&lng=${pos.lng}` : '')

export const api = {
  appleLogin: (payload: { identityToken: string; authorizationCode: string | null; nonce: string; name: string | null }) => request<{ token: string }>('POST', '/auth/apple', payload),
  devLogin: (name: string) => request<{ token: string }>('POST', '/auth/dev-login', { name }),
  me: () => request<User>('GET', '/users/me'),
  deleteAccount: () => request<null>('DELETE', '/users/me'),
  eats: () => request<Eat[]>('GET', '/eats'),
  putEat: (id: string, payload: EatPayload) => request<Eat>('PUT', `/eats/${id}`, payload),
  deleteEat: (id: string) => request<null>('DELETE', `/eats/${id}`),
  nearby: (pos: LatLng, radius = 300) => request<CandidateResult>('GET', `/places/nearby?radius=${radius}${at(pos)}`),
  groups: () => request<Group[]>('GET', '/groups'),
  createGroup: (name: string) => request<Group>('POST', '/groups', { name }),
  joinGroup: (code: string) => request<Group>('POST', '/groups/join', { code }),
  renameGroup: (id: string, name: string) => request<Group>('PUT', `/groups/${id}`, { name }),
  renewInvite: (id: string) => request<Group>('POST', `/groups/${id}/invite-code`),
  hideGroup: (id: string, hidden: boolean) => request<Group>('PUT', `/groups/${id}/hidden`, { hidden }),
  setTipPref: (id: string, pref: unknown) => request<{ tipPref: unknown }>('PUT', `/groups/${id}/tip-pref`, { pref }),
  orderGroups: (ids: string[]) => request<Group[]>('PUT', '/groups/order', { ids }),
  leaveGroup: (id: string) => request<Group[]>('DELETE', `/groups/${id}/members/me`),
  setPushToken: (token: string, season: boolean) => request<{ registered: boolean }>('PUT', '/push/token', { token, platform: 'android', season }),
  deletePushToken: (token: string) => request<{ registered: boolean }>('DELETE', '/push/token', { token }),
  wishes: () => request<Wish[]>('GET', '/wishes'),
  putWish: (id: string, payload: WishPayload) => request<Wish>('PUT', `/wishes/${id}`, payload),
  deleteWish: (id: string) => request<null>('DELETE', `/wishes/${id}`),
  setPlaceLocation: (id: string, pos: LatLng) => request<Place>('PUT', `/places/${id}/location`, pos),
  placeMenus: (ids: PlaceIdsParam) => request<{ menus: string[] }>('GET', `/places/menus?${new URLSearchParams(idEntries(ids))}`),
  readMenuBoard: (file: File, ids: PlaceIdsParam) => {
    const form = new FormData()
    form.append('file', file)
    for (const [key, value] of idEntries(ids)) form.append(key, value)
    return request<{ read: string[]; menus: string[]; saved: boolean }>('POST', '/vision/menu', form)
  },
  /** 영수증 사진에서 먹은 것의 이름만 읽는다(금액은 읽어 오지 않고, 사진은 저장하지 않는다). */
  readReceipt: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request<{ read: string[] }>('POST', '/vision/receipt', form)
  },
  // 카드 내역 가져오기: 가게 이름과 기준 동네 좌표만 서버로 간다. 내역 파일은 폰 안에서만 읽는다.
  importRegions: (query: string) => request<{ regions: { name: string; lat: number; lng: number }[] }>('GET', `/import/regions?q=${encodeURIComponent(query)}`),
  importMatch: (queries: string[], near: LatLng, start = false) =>
    request<{ results: { query: string; near: Candidate[]; nation: Candidate[]; nationTotal: number; error: boolean }[] }>('POST', '/import/match', { queries, near, start }),
  // 날씨: 약 10km 칸으로 뭉갠 가게 좌표와 날짜만 간다.
  weather: (cells: { cell: string; dates: string[] }[]) =>
    request<{ today: string; cells: Record<string, Record<string, [number, number, number, number] | null>> }>('POST', '/weather', { cells }),
  search: (query: string, pos?: LatLng | null) => request<CandidateResult>('GET', `/places/search?q=${encodeURIComponent(query)}${at(pos)}`),
}
