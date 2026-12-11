// 가게 메뉴(메뉴판 사진에서 읽은 것). 기록할 때 "메뉴 선택"으로 고른다.
//
// - 메뉴판 사진은 작게 줄여 서버로 보내고, 서버가 AI(Cloudflare Workers AI)로 메뉴 이름만 읽어 돌려준다. 사진은 저장하지 않는다.
// - 가게가 이미 서버에 있으면 읽자마자 그 가게의 메뉴로 등록된다. 처음 기록하는 가게는 기록을 저장할 때 함께 등록된다.
// - 한 번 본 가게의 메뉴는 이 기기에 적어 두어 오프라인에서도 고를 수 있다.
import { api } from '@/api'
import type { Candidate, Place } from '@/types'

export interface PlaceIds { placeId?: string | null; publicId?: string | null; kakaoPlaceId?: string | null }

export const idsOfPlace = (place: Place): PlaceIds => ({ placeId: place.id, publicId: place.publicId, kakaoPlaceId: place.kakaoPlaceId })
export const idsOfCandidate = (c: Candidate): PlaceIds => ({ placeId: c.placeId ?? null, publicId: c.publicId ?? null, kakaoPlaceId: c.kakaoPlaceId ?? null })

const CACHE_KEY = 'oem_place_menus'
const MAX_PLACES = 150
const keysOf = (ids: PlaceIds) => [ids.placeId && `p:${ids.placeId}`, ids.publicId && `u:${ids.publicId}`, ids.kakaoPlaceId && `k:${ids.kakaoPlaceId}`].filter((k): k is string => !!k)

function readCache(): Record<string, string[]> {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch {
    return {}
  }
}
export function cachedMenus(ids: PlaceIds): string[] {
  const cache = readCache()
  for (const key of keysOf(ids)) if (Array.isArray(cache[key])) return cache[key]
  return []
}
export function rememberMenus(ids: PlaceIds, menus: string[]): void {
  const keys = keysOf(ids)
  if (!keys.length) return
  try {
    const cache = readCache()
    for (const key of keys) { delete cache[key]; if (menus.length) cache[key] = menus } // 다시 넣어 최근 것이 뒤로 가게 한다
    const all = Object.keys(cache)
    for (const key of all.slice(0, Math.max(0, all.length - MAX_PLACES))) delete cache[key]
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    // 저장 공간이 없어도 고르는 데는 지장이 없다.
  }
}

/** 서버의 가게 메뉴. 실패하면(오프라인 등) 기기에 적어 둔 것을 돌려준다. */
export async function fetchPlaceMenus(ids: PlaceIds): Promise<string[]> {
  if (!keysOf(ids).length) return []
  try {
    const { menus } = await api.placeMenus(ids)
    rememberMenus(ids, menus)
    return menus
  } catch {
    return cachedMenus(ids)
  }
}

/** 읽기용 사진의 긴 변. 메뉴판의 작은 글씨를 읽을 만큼은 남기고, 전송량과 AI 사용량을 줄인다. */
const READ_MAX_SIDE = 1280

/** 사진을 JPEG 로 줄인다. 줄일 수 없으면(브라우저가 못 읽는 형식 등) 원본을 그대로 돌려준다. */
export async function shrinkImage(file: File, maxSide = READ_MAX_SIDE): Promise<File> {
  try {
    const url = URL.createObjectURL(file)
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el) // <img> 는 EXIF 회전을 적용해서 그리므로 세로 사진이 눕지 않는다.
      el.onerror = () => reject(new Error('image decode failed'))
      el.src = url
    }).finally(() => URL.revokeObjectURL(url))
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob || (scale === 1 && blob.size >= file.size && file.type === 'image/jpeg')) return file
    return new File([blob], 'menu-board.jpg', { type: 'image/jpeg' })
  } catch {
    return file
  }
}

/** 영수증 사진에서 이번에 먹은 것의 이름을 읽는다. 실패하면 ApiRequestError 를 던진다. */
export async function readReceipt(file: File): Promise<string[]> {
  return (await api.readReceipt(await shrinkImage(file))).read
}

export interface BoardRead { read: string[]; menus: string[]; saved: boolean }

/** 메뉴판 사진을 읽는다. 실패하면 ApiRequestError 를 던진다(메시지를 그대로 보여 줄 수 있다). */
export async function readMenuBoard(file: File, ids: PlaceIds): Promise<BoardRead> {
  const result = await api.readMenuBoard(await shrinkImage(file), ids)
  if (result.saved) rememberMenus(ids, result.menus)
  return result
}
