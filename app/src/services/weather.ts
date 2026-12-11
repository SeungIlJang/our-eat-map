// 날씨: 기록에 그날의 날씨를 붙여 둔다. "오늘의 추천"의 날씨 추천에 쓴다.
//
// 서버로 가는 것은 약 10km 칸으로 뭉갠 가게 좌표와 날짜뿐이다. 지금 있는 위치는 쓰지 않는다
// (오늘 날씨는 자주 먹는 동네 기준으로 본다). 받은 날씨는 이 기기에 넣어 두고 다시 묻지 않는다.
import { ref } from 'vue'
import { api } from '@/api'
import { homeCell, localDay, missingWeather, weatherKey, type DayWeather } from '@/lib/weather'
import type { Eat } from '@/types'

const STORE_KEY = 'oem_weather'
const CELLS_PER_REQUEST = 8 // 서버가 한 번에 받는 칸 수(worker/src/lib/weather.ts)
const DATES_PER_CELL = 400
const REQUESTS_PER_RUN = 3 // 한 번에 다 채우지 않는다. 홈을 열 때마다 조금씩 채운다.
const TODAY_FRESH = 60 * 60 * 1000 // 오늘 날씨는 한 시간마다 다시 본다

/** 날짜별 날씨. 0 은 "찾아봤지만 없음"(다시 묻지 않는다). */
type Stored = Record<string, DayWeather | 0>
const read = (): Stored => { try { const v = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); return v && typeof v === 'object' ? v : {} } catch { return {} } }
const days = ref<Stored>(read())
const today = ref<{ cell: string; day: string; weather: DayWeather | null; at: number } | null>(null)
let running = false

export const weatherOn = (key: string | null): DayWeather | null => (key ? days.value[key] || null : null)
export const todayWeather = () => today.value?.weather ?? null

/** 아직 날씨를 모르는 기록의 날씨를 받아 오고, 오늘 날씨도 본다. 실패하면 조용히 넘어간다(추천만 덜 나온다). */
export async function loadWeather(eats: Eat[]) {
  if (running || !eats.length) return
  running = true
  try {
    const now = new Date()
    const day = localDay(now)
    const cell = homeCell(eats, now)
    const stale = !today.value || today.value.cell !== cell || today.value.day !== day || now.getTime() - today.value.at > TODAY_FRESH
    if (cell && stale) {
      const { cells } = await api.weather([{ cell, dates: [day] }])
      today.value = { cell, day, weather: cells[cell]?.[day] ?? null, at: now.getTime() }
    }
    const missing = missingWeather(eats, (key) => key in days.value, now).map((c) => ({ cell: c.cell, dates: c.dates.slice(-DATES_PER_CELL) }))
    for (let i = 0; i < REQUESTS_PER_RUN && i * CELLS_PER_REQUEST < missing.length; i++) {
      const part = missing.slice(i * CELLS_PER_REQUEST, (i + 1) * CELLS_PER_REQUEST)
      const { cells } = await api.weather(part)
      const next = { ...days.value }
      // 응답에 없는 날(서버가 날씨 서비스에 닿지 못함)은 비워 두고 다음에 다시 묻는다.
      for (const c of part) for (const d of c.dates) { const found = cells[c.cell]?.[d]; if (found !== undefined) next[weatherKey(c.cell, d)] = found ?? 0 }
      days.value = next
      localStorage.setItem(STORE_KEY, JSON.stringify(next))
    }
  } catch (error) {
    console.warn('[weather]', error)
  }
  running = false
}
