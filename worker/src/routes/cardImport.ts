// 카드 내역 가져오기.
//
// 내역 파일은 앱(폰) 안에서만 읽는다. 어느 열이 날짜·가맹점·금액인지도 앱에서 정하고 기기에만 기억한다.
// 서버가 하는 일은 두 가지뿐이고, 아무것도 저장하지 않는다.
//  1) 기준 동네 이름을 좌표로 바꾼다.
//  2) 가게 이름으로 카카오에서 가게를 찾는다(동네 근처 + 전국). 결과는 저장·캐시하지 않고 그대로 돌려준다.
// 금액·카드번호·날짜는 서버로 오지 않는다.
import type { App } from '../types.ts'
import { ApiError, invalid, ok, readBody } from '../lib/http.ts'
import { IMPORT_LIMITS, cleanQueries } from '../lib/cardImport.ts'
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
