// 카드 내역 가져오기.
//
// 내역 파일은 앱(폰) 안에서만 읽는다. 서버가 하는 일은 세 가지뿐이다.
//  1) 카드사 포맷(어느 열이 날짜·가맹점·금액인지) 목록을 보관한다. 한 사람이 등록하면 모두의 선택 목록에 나온다.
//  2) 기준 동네 이름을 좌표로 바꾼다.
//  3) 가게 이름으로 카카오에서 가게를 찾는다(동네 근처 + 전국). 결과는 저장·캐시하지 않고 그대로 돌려준다.
// 금액·카드번호·날짜는 서버로 오지 않는다.
import type { App, Row } from '../types.ts'
import { ApiError, invalid, notFoundError, ok, readBody } from '../lib/http.ts'
import { IMPORT_LIMITS, cleanFormat, cleanQueries } from '../lib/cardImport.ts'
import { kakaoAddress, kakaoKeyword, kakaoKeywordCount, validCoord } from '../lib/places.ts'

const formatJson = (row: Row, userId: number) => ({
  id: row.id, name: row.name, dateHeader: row.date_header, timeHeader: row.time_header, merchantHeader: row.merchant_header, amountHeader: row.amount_header,
  mine: row.created_by === userId,
})
const allFormats = async (db: D1Database, userId: number) =>
  (await db.prepare('SELECT * FROM card_formats ORDER BY name, created_at').all<Row>()).results.map((row) => formatJson(row, userId))

export function registerCardImportRoutes(app: App) {
  app.get('/api/v1/import/formats', async (c) => c.json(ok({ formats: await allFormats(c.env.DB, c.get('userId')) })))

  /** 포맷 등록. 같은 카드사·같은 열 제목이 이미 있으면 그대로 둔다. */
  app.post('/api/v1/import/formats', async (c) => {
    const userId = c.get('userId')
    const format = cleanFormat(await readBody(c))
    if (!format) throw invalid('카드사 이름과 날짜·가맹점 열을 정해 주세요.')
    const mine = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM card_formats WHERE created_by = ?').bind(userId).first<Row>()
    if (Number(mine?.n ?? 0) >= IMPORT_LIMITS.formatsPerUser) throw new ApiError(429, 'FORMAT_LIMIT', `포맷은 ${IMPORT_LIMITS.formatsPerUser}개까지 등록할 수 있어요.`)
    await c.env.DB.prepare('INSERT OR IGNORE INTO card_formats(id,name,date_header,time_header,merchant_header,amount_header,created_by) VALUES(?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), format.name, format.dateHeader, format.timeHeader, format.merchantHeader, format.amountHeader, userId).run()
    const saved = await c.env.DB.prepare('SELECT * FROM card_formats WHERE name=? AND date_header=? AND time_header=? AND merchant_header=? AND amount_header=?')
      .bind(format.name, format.dateHeader, format.timeHeader, format.merchantHeader, format.amountHeader).first<Row>()
    return c.json(ok({ format: formatJson(saved!, userId), formats: await allFormats(c.env.DB, userId) }))
  })

  /** 내가 등록한 포맷만 지울 수 있다. */
  app.delete('/api/v1/import/formats/:id', async (c) => {
    const userId = c.get('userId')
    const done = await c.env.DB.prepare('DELETE FROM card_formats WHERE id = ? AND created_by = ?').bind(c.req.param('id'), userId).run()
    if (!done.meta.changes) throw notFoundError()
    return c.json(ok({ formats: await allFormats(c.env.DB, userId) }))
  })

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
