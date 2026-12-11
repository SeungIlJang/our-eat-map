// 날씨: 기록의 날짜와 가게 위치(약 10km 칸으로 뭉갠 좌표)로 그날의 날씨를 찾는다.
//
// 출처는 Open-Meteo(무료·키 없음, CC BY 4.0, 비상업 무료 앱은 하루 1만 번까지). 서버는 받아서 그대로 돌려줄 뿐 저장하지 않는다.
// Open-Meteo 로 가는 것은 뭉갠 좌표와 날짜뿐이고, 누구의 요청인지는 전달하지 않는다.

export const WEATHER_LIMITS = {
  /** 한 번에 받는 칸 수. 칸 하나에 외부 호출이 많아야 2번(최근 + 과거)이다. */
  cellsPerRequest: 8,
  datesPerCell: 400,
  /** 이 날수 안쪽은 예보 API(지난 92일 포함), 그보다 오래된 날은 과거 날씨 API 로 찾는다. */
  recentDays: 90,
}

export type CellRequest = { cell: string; lat: number; lng: number; dates: string[] }
/** [날씨 코드(WMO), 최고 기온, 최저 기온, 강수량(mm)] */
export type DayWeather = [number, number, number, number]

const DAY = 86400000
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
/** 한국 시각의 오늘(YYYY-MM-DD). */
export const todayKst = (now: number) => dayOf(now + 9 * 3600000)
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

/** 요청 정리: 칸은 "37.5,127.0"(소수 한 자리) 꼴만 받고, 날짜는 2000년부터 오늘까지만 받는다. */
export function cleanCells(input: unknown, today: string): CellRequest[] {
  if (!Array.isArray(input)) return []
  const out = new Map<string, CellRequest>()
  for (const item of input) {
    const cell = typeof item?.cell === 'string' ? item.cell : ''
    const m = /^(-?\d{1,2}\.\d),(-?\d{1,3}\.\d)$/.exec(cell)
    if (!m || Math.abs(Number(m[1])) > 90 || Math.abs(Number(m[2])) > 180) continue
    const dates = [...new Set((Array.isArray(item.dates) ? item.dates : []).filter(isDay) as string[])]
      .filter((d) => d >= '2000-01-01' && d <= today).sort().slice(-WEATHER_LIMITS.datesPerCell)
    if (!dates.length) continue
    out.set(cell, { cell, lat: Number(m[1]), lng: Number(m[2]), dates })
    if (out.size >= WEATHER_LIMITS.cellsPerRequest) break
  }
  return [...out.values()]
}

/** 날짜를 최근(예보 API)과 과거(과거 날씨 API)로 나눈다. */
export function splitDates(dates: string[], today: string): { recent: string[]; old: string[] } {
  const edge = dayOf(Date.parse(today) - WEATHER_LIMITS.recentDays * DAY)
  return { recent: dates.filter((d) => d >= edge), old: dates.filter((d) => d < edge) }
}

const DAILY = 'daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Asia%2FSeoul'
export const recentUrl = (c: CellRequest) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lng}&${DAILY}&past_days=92&forecast_days=1`
export const archiveUrl = (c: CellRequest, from: string, to: string) =>
  `https://archive-api.open-meteo.com/v1/archive?latitude=${c.lat}&longitude=${c.lng}&${DAILY}&start_date=${from}&end_date=${to}`

/** Open-Meteo 응답에서 날짜별 날씨를 꺼낸다. 값이 비어 있는 날은 뺀다. */
export function parseDaily(body: any): Map<string, DayWeather> {
  const out = new Map<string, DayWeather>()
  const d = body?.daily
  if (!d || !Array.isArray(d.time)) return out
  d.time.forEach((day: string, i: number) => {
    const row = [d.weather_code?.[i], d.temperature_2m_max?.[i], d.temperature_2m_min?.[i], d.precipitation_sum?.[i]]
    if (row.every((v) => typeof v === 'number' && Number.isFinite(v))) out.set(day, row as DayWeather)
  })
  return out
}

async function load(url: string): Promise<Map<string, DayWeather>> {
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`weather ${res.status}`)
  return parseDaily(await res.json())
}

/** 칸 하나의 날씨. 찾지 못한 날은 null. 한쪽 API 가 실패해도 다른 쪽 결과는 돌려준다. */
export async function cellWeather(c: CellRequest, today: string): Promise<Record<string, DayWeather | null>> {
  const { recent, old } = splitDates(c.dates, today)
  const [a, b] = await Promise.all([
    recent.length ? load(recentUrl(c)).catch((e) => { console.warn('weather recent failed', (e as Error)?.message); return null }) : null,
    old.length ? load(archiveUrl(c, old[0], old[old.length - 1])).catch((e) => { console.warn('weather archive failed', (e as Error)?.message); return null }) : null,
  ])
  const out: Record<string, DayWeather | null> = {}
  for (const day of recent) if (a) out[day] = a.get(day) ?? null
  for (const day of old) if (b) out[day] = b.get(day) ?? null
  return out
}
