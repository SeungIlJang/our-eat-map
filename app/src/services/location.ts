// 현재 위치(포그라운드). share-water 의 geolocation.js 와 같은 방식이다.
// 위치는 주변 후보를 찾는 데만 쓰고, 거부해도 검색·직접 입력으로 모든 기록을 할 수 있다.
import { ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import type { LatLng } from '@/types'

const CHOICE_KEY = 'oem_location_choice'
export type LocationChoice = 'allowed' | 'later'

/** 위치 안내 화면에서 고른 값. null 이면 아직 안내를 보지 않았다. */
export const locationChoice = ref<LocationChoice | null>(
  (['allowed', 'later'] as const).find((v) => v === localStorage.getItem(CHOICE_KEY)) ?? null,
)
export function setLocationChoice(choice: LocationChoice) {
  locationChoice.value = choice
  localStorage.setItem(CHOICE_KEY, choice)
}

/** 마지막으로 확인한 위치. 시트를 열 때 새 위치가 오기 전까지 이 값으로 먼저 후보를 보여 준다. */
export const lastPosition = ref<LatLng | null>(null)
/** 그 위치를 확인한 때(ms). 추천은 방금 확인한 위치만 "지금 있는 곳"으로 본다. */
export const lastPositionAt = ref(0)
const keepPosition = (pos: LatLng) => { lastPosition.value = pos; lastPositionAt.value = Date.now(); return pos }
/** 마지막 위치의 오차 반경(m). 기기가 알려 주지 않으면 null. */
export const lastAccuracy = ref<number | null>(null)
const keepAccuracy = (value: number | null | undefined) => { lastAccuracy.value = typeof value === 'number' && Number.isFinite(value) ? value : null }

async function readPosition(timeout: number): Promise<LatLng> {
  if (Capacitor.isNativePlatform()) {
    const { Geolocation } = await import('@capacitor/geolocation')
    let permission = await Geolocation.checkPermissions()
    if (permission.location !== 'granted' && permission.coarseLocation !== 'granted') {
      permission = await Geolocation.requestPermissions({ permissions: ['location'] })
    }
    if (permission.location !== 'granted' && permission.coarseLocation !== 'granted') throw new Error('위치 권한이 거부되었습니다.')
    const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout })
    keepAccuracy(coords.accuracy)
    return { lat: coords.latitude, lng: coords.longitude }
  }
  if (!navigator.geolocation) throw new Error('이 기기에서는 위치를 쓸 수 없습니다.')
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    ({ coords }) => { keepAccuracy(coords.accuracy); resolve({ lat: coords.latitude, lng: coords.longitude }) },
    (error) => reject(new Error(error.code === error.PERMISSION_DENIED ? '위치 권한이 거부되었습니다.' : '현재 위치를 확인하지 못했습니다.')),
    { enableHighAccuracy: true, timeout },
  ))
}

/**
 * 현재 위치를 가져온다. 위치 사용을 고르지 않았으면(안내 전이거나 "나중에") 권한을 묻지 않고 null 을 준다.
 * 실패해도 던지지 않는다(위치 없이도 기록할 수 있어야 한다).
 */
export async function currentPosition(timeout = 8000): Promise<LatLng | null> {
  if (locationChoice.value !== 'allowed') return null
  // 위치를 동시에 두 번 묻지 않는다(한쪽이 실패해 "근처의 안 가본 음식점"이 사라질 수 있다). 묻는 중이면 그 답을 같이 쓴다.
  reading ??= readPosition(timeout).then(keepPosition, () => null).finally(() => { reading = null })
  return reading
}
let reading: Promise<LatLng | null> | null = null

/** 안내 화면의 "위치 사용하기". 여기서 처음으로 시스템 권한 창이 뜬다. 실패 사유를 문자열로 돌려준다. */
export async function enableLocation(): Promise<string | null> {
  try {
    keepPosition(await readPosition(10000))
    setLocationChoice('allowed')
    return null
  } catch (error) {
    setLocationChoice('later')
    return (error as Error).message
  }
}
