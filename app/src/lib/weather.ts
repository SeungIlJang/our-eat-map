// 날씨: 기록의 날짜와 가게 위치로 그날의 날씨를 붙이고, 어떤 날씨였는지(비·눈·더움·추움) 가른다.
// 좌표는 약 10km 칸으로 뭉개서 쓴다(가게가 어디인지 드러나지 않게, 그리고 같은 동네는 한 번만 찾게).
import type { Eat } from '@/types'

/** [날씨 코드(WMO), 최고 기온, 최저 기온, 강수량(mm)] */
export type DayWeather = [number, number, number, number]
export type WeatherKind = 'rain' | 'snow' | 'hot' | 'cold'

/** 좌표를 소수 한 자리로 뭉갠 칸. "37.5,127.0" */
export const cellOf = (lat: number, lng: number) => `${lat.toFixed(1)},${lng.toFixed(1)}`
/** 기록의 날짜(현지 시각). "2026-12-11" */
export const localDay = (at: Date | string) => {
  const d = typeof at === 'string' ? new Date(at) : at
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const weatherKey = (cell: string, day: string) => `${cell}|${day}`
/** 이 기록의 날씨를 찾는 열쇠. 가게에 좌표가 없으면 null. */
export const eatWeatherKey = (eat: Eat) =>
  (eat.place.lat === null || eat.place.lng === null ? null : weatherKey(cellOf(eat.place.lat, eat.place.lng), localDay(eat.eatenAt)))

const SNOW = new Set([71, 73, 75, 77, 85, 86])
/** 그날을 한마디로: 눈 → 비(1mm 이상) → 더움(최고 30도 이상) → 추움(최고 2도 이하). 평범한 날은 null. */
export function weatherKind(w: DayWeather | null | undefined): WeatherKind | null {
  if (!w) return null
  const [code, max, , rain] = w
  if (SNOW.has(code)) return 'snow'
  if (rain >= 1) return 'rain'
  if (max >= 30) return 'hot'
  if (max <= 2) return 'cold'
  return null
}

/** 자주 먹는 동네의 칸: 최근 90일 기록이 가장 많은 칸(없으면 전체 기록에서). 오늘 날씨를 여기 기준으로 본다. */
export function homeCell(eats: Eat[], now: Date): string | null {
  const count = (list: Eat[]) => {
    const tally = new Map<string, number>()
    for (const e of list) if (e.place.lat !== null && e.place.lng !== null) { const c = cellOf(e.place.lat, e.place.lng); tally.set(c, (tally.get(c) ?? 0) + 1) }
    return [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  }
  const from = now.getTime() - 90 * 86400000
  return count(eats.filter((e) => Date.parse(e.eatenAt) >= from)) ?? count(eats)
}

/** 칸 이름("37.5,127.0")을 좌표로. */
export const cellCenter = (cell: string | null): { lat: number; lng: number } | null => {
  const [lat, lng] = (cell ?? '').split(',').map(Number)
  return Number.isFinite(lat) && Number.isFinite(lng) && (cell ?? '').includes(',') ? { lat, lng } : null
}

/** 아직 날씨를 모르는 기록을 칸별 날짜 목록으로 묶는다. 오늘 기록은 뺀다(하루가 끝나야 그날의 날씨가 정해진다). */
export function missingWeather(eats: Eat[], known: (key: string) => boolean, now: Date): { cell: string; dates: string[] }[] {
  const today = localDay(now)
  const cells = new Map<string, Set<string>>()
  for (const eat of eats) {
    const key = eatWeatherKey(eat)
    if (!key || known(key)) continue
    const [cell, day] = key.split('|')
    if (day >= today) continue
    if (!cells.has(cell)) cells.set(cell, new Set())
    cells.get(cell)!.add(day)
  }
  // 기록이 많은 칸부터 찾는다.
  return [...cells.entries()].sort((a, b) => b[1].size - a[1].size).map(([cell, days]) => ({ cell, dates: [...days].sort() }))
}
