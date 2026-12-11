// 카드 내역 가져오기.
//
// 내역 파일은 앱(폰) 안에서만 읽는다. 어느 열이 날짜·가맹점·금액인지도 앱에서 정하고 기기에만 기억한다.
// 서버가 하는 일은 두 가지뿐이고, 아무것도 저장하지 않는다.
//  1) 기준 동네 이름을 좌표로 바꾼다.
//  2) 가게 이름으로 카카오에서 가게를 찾는다(동네 근처 + 전국). 결과는 저장·캐시하지 않고 그대로 돌려준다.
// 금액·카드번호·날짜는 서버로 오지 않는다.
import type { App } from '../types.ts'
import { ApiError, invalid, ok, readBody } from '../lib/http.ts'
import { IMPORT_LIMITS, cleanQueries, overDailyLimit } from '../lib/cardImport.ts'
import { todayKst } from '../lib/weather.ts'
import type { Row } from '../types.ts'
import { kakaoAddress, kakaoKeyword, kakaoKeywordCount, validCoord } from '../lib/places.ts'

export function registerCardImportRoutes(app: App) {
  /** 기준 동네 찾기: 주소(동 이름)로 먼저 찾고, 없으면 장소 이름(역·건물)으로 찾는다. */
  app.get('/api/v1/import/regions', async (c) => {
    const query = String(c.req.query('q') ?? '').replace(/\s+/g, ' ').trim()
    if (!query || query.length > 40) throw invalid('동네 이름을 1~40자로 입력해 주세요.')
    const key = c.env.KAKAO_REST_API_KEY
    if (!key) throw new ApiError(503, 'SEARCH_UNAVAILABLE', '동네 검색에 연결하지 못했습니다.')
    try {
      let regions = await kakaoAddress(key, query)
      if (!regions.length) {
        regions = (await kakaoKeyword(key, query)).slice(0, 8)
          .map((p) => ({ name: [p.name, p.address].filter(Boolean).join(' · '), lat: p.lat!, lng: p.lng! }))
      }
      return c.json(ok({ regions: regions.slice(0, 10) }))
    } catch (error) {
      console.warn('import regions failed', (error as Error)?.message)
      throw new ApiError(503, 'SEARCH_UNAVAILABLE', '동네 검색에 연결하지 못했습니다.')
    }
  })

  /**
   * 가게 찾기. 이름마다 기준 위치 근처(20km)와 전국을 함께 찾는다.
   * 어느 가게로 볼지는 앱이 정한다(같은 이름이 몇 곳인지, 이름이 얼마나 같은지, 얼마나 먼지).
   */
  app.post('/api/v1/import/match', async (c) => {
    const body = await readBody(c)
    const queries = cleanQueries(body.queries)
    const near = body.near as { lat?: unknown; lng?: unknown } | undefined
    if (!queries.length) throw invalid('찾을 가게 이름이 없습니다.')
    if (!near || !validCoord(near.lat, near.lng)) throw invalid('기준 동네가 올바르지 않습니다.')
    const key = c.env.KAKAO_REST_API_KEY
    if (!key) throw new ApiError(503, 'SEARCH_UNAVAILABLE', '가게 검색에 연결하지 못했습니다.')
    // 하루 사용량: 올린 횟수(start 가 붙은 요청)와 찾은 가게 이름 수를 사용자별로 센다. 넘으면 찾지 않는다.
    const userId = c.get('userId')
    const day = todayKst(Date.now())
    const used = await c.env.DB.prepare('SELECT uploads, queries FROM import_usage WHERE user_id = ? AND day = ?').bind(userId, day).first<Row>()
    const start = body.start === true
    const over = overDailyLimit({ uploads: Number(used?.uploads ?? 0), queries: Number(used?.queries ?? 0) }, start, queries.length)
    if (over) throw new ApiError(429, 'IMPORT_LIMIT', over)
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM import_usage WHERE user_id = ? AND day < ?').bind(userId, day),
      c.env.DB.prepare(`INSERT INTO import_usage(user_id, day, uploads, queries) VALUES(?,?,?,?)
        ON CONFLICT(user_id, day) DO UPDATE SET uploads = uploads + excluded.uploads, queries = queries + excluded.queries`).bind(userId, day, start ? 1 : 0, queries.length),
    ])

    const origin = { lat: Number(near.lat), lng: Number(near.lng), radius: IMPORT_LIMITS.nearRadius }
    const results = await Promise.all(queries.map(async (query) => {
      try {
        const [local, nation] = await Promise.all([kakaoKeywordCount(key, query, origin), kakaoKeywordCount(key, query)])
        return { query, near: local.items, nation: nation.items, nationTotal: nation.total, error: false }
      } catch (error) {
        console.warn('import match failed', (error as Error)?.message)
        return { query, near: [], nation: [], nationTotal: 0, error: true }
      }
    }))
    return c.json(ok({ results }))
  })
}
