// 날씨. 앱이 기록의 날짜와 가게 위치(약 10km 칸)를 보내면 그날의 날씨를 돌려준다. "오늘의 추천"의 날씨 추천에 쓴다.
// 서버는 Open-Meteo 에서 받아 그대로 돌려주고, 아무것도 저장하지 않는다.
import type { App } from '../types.ts'
import { invalid, ok, readBody } from '../lib/http.ts'
import { cellWeather, cleanCells, todayKst } from '../lib/weather.ts'

export function registerWeatherRoutes(app: App) {
  app.post('/api/v1/weather', async (c) => {
    const today = todayKst(Date.now())
    const cells = cleanCells((await readBody(c)).cells, today)
    if (!cells.length) throw invalid('날씨를 찾을 위치와 날짜가 없습니다.')
    const found = await Promise.all(cells.map((cell) => cellWeather(cell, today)))
    return c.json(ok({ today, cells: Object.fromEntries(cells.map((cell, i) => [cell.cell, found[i]])) }))
  })
}
