import type { App, Row } from '../types.ts'
import { ApiError, invalid, notFoundError, ok, readBody } from '../lib/http.ts'
import { placeJson } from './eats.ts'
import {
  SECOND_KINDS, distanceMeters, kakaoCategory, kakaoKeyword, kakaoSecond, mergeCandidates, publicInRadius, validCoord,
  type Candidate, type SecondKind,
} from '../lib/places.ts'

const readOrigin = (c: any) => {
  const lat = Number(c.req.query('lat'))
  const lng = Number(c.req.query('lng'))
  return c.req.query('lat') && c.req.query('lng') && validCoord(lat, lng) ? { lat, lng } : null
}

// 외부 API 하나가 실패해도 나머지 후보는 보여 준다. 어떤 원본이 빠졌는지는 응답의 sources 로 알린다.
const settle = async <T>(label: string, work: Promise<T[]> | null): Promise<{ items: T[]; status: 'ok' | 'off' | 'error' }> => {
  if (!work) return { items: [], status: 'off' }
  try { return { items: await work, status: 'ok' } }
  catch (error) { console.warn('place source failed', label, (error as Error)?.message); return { items: [], status: 'error' } }
}

const customToCandidate = (row: Row, origin: { lat: number; lng: number } | null): Candidate => ({
  source: 'custom', placeId: row.id, name: row.name, type: row.type, lat: row.lat, lng: row.lng, address: row.address ?? null,
  distance: origin && row.lat !== null && row.lng !== null ? Math.round(distanceMeters(origin.lat, origin.lng, row.lat, row.lng)) : null,
})

// 직접 등록한 장소는 만든 사람과, 그 장소의 기록이 있는 그룹의 구성원에게만 후보로 나온다.
const CUSTOM_VISIBLE = '(created_by = ?1 OR id IN (SELECT place_id FROM eats WHERE deleted_at IS NULL AND group_id IN (SELECT group_id FROM group_members WHERE user_id = ?1)))'

export function registerPlaceRoutes(app: App) {
  /**
   * 현재 위치 주변 후보(가까운 순). + 버튼을 누르면 바로 부른다.
   * 내가 등록한 장소 + 공공데이터 + 카카오(음식점·카페·편의점)를 합친다.
   * 카카오 결과는 저장·캐시하지 않고 그대로 내려보낸다.
   */
  app.get('/api/v1/places/nearby', async (c) => {
    const origin = readOrigin(c)
    if (!origin) throw invalid('위치가 올바르지 않습니다.')
    const radius = Math.min(Math.max(Number(c.req.query('radius')) || 300, 30), 2000)
    const kakaoKey = c.env.KAKAO_REST_API_KEY
    const publicKey = c.env.PUBLIC_DATA_SERVICE_KEY

    // 위도 1도 ≈ 111km. 먼저 사각형으로 거르고 정확한 거리는 아래에서 잰다.
    const dLat = radius / 111000
    const dLng = radius / (111000 * Math.cos(origin.lat * Math.PI / 180))
    const customRows = c.env.DB
      .prepare(`SELECT * FROM places WHERE source = 'custom' AND ${CUSTOM_VISIBLE} AND lat BETWEEN ?2 AND ?3 AND lng BETWEEN ?4 AND ?5`)
      .bind(c.get('userId'), origin.lat - dLat, origin.lat + dLat, origin.lng - dLng, origin.lng + dLng).all<Row>()

    const [custom, pub, fd, ce, cs] = await Promise.all([
      customRows,
      settle('public', publicKey ? publicInRadius(publicKey, origin.lat, origin.lng, radius) : null),
      settle('kakao', kakaoKey ? kakaoCategory(kakaoKey, 'FD6', origin.lat, origin.lng, radius) : null),
      settle('kakao', kakaoKey ? kakaoCategory(kakaoKey, 'CE7', origin.lat, origin.lng, radius) : null),
      settle('kakao', kakaoKey ? kakaoCategory(kakaoKey, 'CS2', origin.lat, origin.lng, radius) : null),
    ])
    const customItems = custom.results.map((r) => customToCandidate(r, origin)).filter((v) => (v.distance ?? Infinity) <= radius)
    const kakaoStatus = [fd, ce, cs].some((r) => r.status === 'ok') ? 'ok' : fd.status
    return c.json(ok({
      candidates: mergeCandidates(customItems, pub.items, [...fd.items, ...ce.items, ...cs.items]),
      sources: { public: pub.status, kakao: kakaoStatus },
    }))
  })

  /**
   * 2차 추천: 방금 식사한 곳 주변(걸어갈 거리)의 카페·술집·디저트. 카카오 결과를 저장하지 않고 그대로 내려보낸다.
   * 영업 중인지는 알 수 없다(카카오 검색이 영업시간을 주지 않는다).
   */
  app.get('/api/v1/places/second', async (c) => {
    const origin = readOrigin(c)
    if (!origin) throw invalid('위치가 올바르지 않습니다.')
    const kind = String(c.req.query('kind') ?? '') as SecondKind
    if (!SECOND_KINDS.includes(kind)) throw invalid('종류가 올바르지 않습니다.')
    const radius = Math.min(Math.max(Number(c.req.query('radius')) || 500, 100), 1000)
    const kakaoKey = c.env.KAKAO_REST_API_KEY
    const found = await settle('kakao', kakaoKey ? kakaoSecond(kakaoKey, kind, origin.lat, origin.lng, radius) : null)
    return c.json(ok({ candidates: found.items, sources: { kakao: found.status } }))
  })

  /**
   * 장소 위치를 지도에서 직접 지정한다(위치 없이 기록된 곳에 핀을 달거나, 어긋난 핀을 고친다).
   * 사용자가 지도에서 찍은 좌표라 저장해도 된다. 공공데이터에서 온 좌표는 건드리지 않는다.
   * 그 장소의 기록이 있는 그룹의 구성원만 할 수 있다.
   */
  app.put('/api/v1/places/:id/location', async (c) => {
    const id = c.req.param('id')
    const body = await readBody(c)
    if (!validCoord(body.lat, body.lng)) throw invalid('위치가 올바르지 않습니다.')
    const place = await c.env.DB.prepare(
      'SELECT * FROM places WHERE id = ?1 AND id IN (SELECT place_id FROM eats WHERE deleted_at IS NULL AND group_id IN (SELECT group_id FROM group_members WHERE user_id = ?2))',
    ).bind(id, c.get('userId')).first<Row>()
    if (!place) throw notFoundError()
    if (place.source === 'public') throw invalid('이 장소는 공공데이터의 위치를 쓰고 있어 바꿀 수 없습니다.')
    await c.env.DB.prepare('UPDATE places SET lat = ?, lng = ? WHERE id = ?').bind(body.lat, body.lng, id).run()
    return c.json(ok(placeJson({ ...place, lat: body.lat, lng: body.lng })))
  })

  /** 이름 검색. 후보에 없을 때만 쓴다. 내가 등록한 장소(이름 일치) + 카카오 키워드 검색. */
  app.get('/api/v1/places/search', async (c) => {
    const query = String(c.req.query('q') ?? '').trim()
    if (!query || query.length > 50) throw invalid('검색어를 1~50자로 입력해 주세요.')
    const origin = readOrigin(c)
    const kakaoKey = c.env.KAKAO_REST_API_KEY
    const [custom, kakao] = await Promise.all([
      c.env.DB.prepare(`SELECT * FROM places WHERE source = 'custom' AND ${CUSTOM_VISIBLE} AND instr(lower(name), lower(?2)) > 0 LIMIT 20`)
        .bind(c.get('userId'), query).all<Row>(),
      settle('kakao', kakaoKey ? kakaoKeyword(kakaoKey, query, origin ?? undefined) : null),
    ])
    if (kakao.status === 'error' && custom.results.length === 0) throw new ApiError(503, 'SEARCH_UNAVAILABLE', '장소 검색에 연결하지 못했습니다.')
    return c.json(ok({
      candidates: [...custom.results.map((r) => customToCandidate(r, origin)), ...kakao.items],
      sources: { kakao: kakao.status },
    }))
  })
}
