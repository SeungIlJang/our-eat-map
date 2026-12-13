import { addPlaceMenus } from './menus.ts'
import type { App, Row } from '../types.ts'
import { ApiError, invalid, notFoundError, ok, readBody } from '../lib/http.ts'
import { findPublicMatch, publicInRadius } from '../lib/places.ts'
import { parseEat, parsePlace, UUID, type PlaceInput } from '../lib/validate.ts'
import { myGroupIds } from './groups.ts'

export const placeJson = (row: Row) => ({
  id: row.place_id ?? row.id,
  source: row.place_source ?? row.source,
  publicId: row.public_id ?? null,
  kakaoPlaceId: row.kakao_place_id ?? null,
  placeUrl: row.place_url ?? null,
  name: row.name,
  type: row.type,
  lat: row.lat ?? null,
  lng: row.lng ?? null,
  address: row.address ?? null,
})

const eatJson = (row: Row, menus: string[]) => ({
  id: row.id,
  groupId: row.group_id,
  userId: row.user_id, // 기록한 사람
  userName: row.user_name ?? null,
  place: placeJson(row),
  eatenAt: row.eaten_at,
  rating: row.rating ?? null,
  memo: row.memo ?? null,
  menus,
  source: row.source,
  updatedAt: row.updated_at,
})

const EAT_SELECT = `SELECT e.id, e.group_id, e.user_id, u.name AS user_name, e.eaten_at, e.rating, e.memo, e.source, e.updated_at,
  p.id AS place_id, p.source AS place_source, p.public_id, p.kakao_place_id, p.place_url, p.name, p.type, p.lat, p.lng, p.address
  FROM eats e JOIN places p ON p.id = e.place_id LEFT JOIN users u ON u.id = e.user_id`

const MY_GROUPS = '(SELECT group_id FROM group_members WHERE user_id = ?)'

/**
 * 기록에 붙일 장소를 찾거나 새로 만든다. 같은 가게는 한 행으로 모인다.
 *  1) id 로 이미 있는 장소  2) 공공데이터 id / 카카오 place id 가 같은 장소  3) 새로 등록
 * 카카오에서만 찾은 곳은 이름은 사용자가 확인한 값, 좌표는 그 자리에서 기록했으면 기기 위치,
 * 아니면 검색 결과의 가게 위치로 둔다(지도에 핀이 생기도록). 주소는 저장하지 않는다.
 */
const kakaoSpot = (input: PlaceInput) => input.device ?? input.hint
/** 전에 위치 없이 저장된 곳을 다시 기록하면, 이번에 알게 된 위치를 채운다(이미 있는 위치는 건드리지 않는다). */
const fillSpot = async (db: D1Database, id: string, input: PlaceInput) => {
  const at = input.kakaoPlaceId ? kakaoSpot(input) : null
  if (at) await db.prepare('UPDATE places SET lat = ?, lng = ? WHERE id = ? AND lat IS NULL').bind(at.lat, at.lng, id).run()
}
const resolvePlace = async (c: any, input: PlaceInput): Promise<string> => {
  const db: D1Database = c.env.DB
  if (input.id) {
    const row = await db.prepare('SELECT id FROM places WHERE id = ?').bind(input.id).first<Row>()
    if (row) {
      // 유형(음식점·카페…)을 잘못 등록했을 때 고친다. 장소는 함께 쓰므로 그 장소에 기록하는 사람이 일부러 바꿨을 때만.
      if (input.setType) await db.prepare('UPDATE places SET type = ? WHERE id = ?').bind(input.type, row.id).run()
      await fillSpot(db, row.id, input)
      return row.id
    }
  }

  // 카카오에서만 찾은 곳이면, 같은 가게가 공공데이터에 있는지 한 번 더 본다(있으면 그 값으로 저장할 수 있다).
  let pub = input.publicId
    ? { publicId: input.publicId, name: input.name, position: input.position, address: input.address }
    : null
  if (!pub && input.kakaoPlaceId && input.hint && c.env.PUBLIC_DATA_SERVICE_KEY) {
    const already = await db.prepare('SELECT id FROM places WHERE kakao_place_id = ?').bind(input.kakaoPlaceId).first<Row>()
    if (already) { await fillSpot(db, already.id, input); return already.id }
    const nearby = await publicInRadius(c.env.PUBLIC_DATA_SERVICE_KEY, input.hint.lat, input.hint.lng, 100).catch(() => [])
    const match = findPublicMatch(input.name, input.hint.lat, input.hint.lng, nearby)
    if (match) pub = { publicId: match.publicId!, name: match.name, position: { lat: match.lat!, lng: match.lng! }, address: match.address }
  }

  if (pub || input.kakaoPlaceId) {
    const existing = await db
      .prepare('SELECT id, public_id, kakao_place_id FROM places WHERE (?1 IS NOT NULL AND public_id = ?1) OR (?2 IS NOT NULL AND kakao_place_id = ?2) ORDER BY public_id IS NULL LIMIT 1')
      .bind(pub?.publicId ?? null, input.kakaoPlaceId).first<Row>()
    if (existing) {
      // 카카오 id 를 나중에 알게 되면 덧붙여, 이후 카카오 검색에서 골라도 같은 장소로 모이게 한다.
      if (input.kakaoPlaceId && !existing.kakao_place_id) {
        await db.prepare('UPDATE OR IGNORE places SET kakao_place_id = ?, place_url = ? WHERE id = ?')
          .bind(input.kakaoPlaceId, input.placeUrl, existing.id).run()
      }
      await fillSpot(db, existing.id, input)
      return existing.id
    }
  }

  if (!input.name) throw invalid('장소 이름을 입력해 주세요.')
  const id = input.id ?? crypto.randomUUID()
  const userId = c.get('userId')
  if (pub) {
    await db.prepare("INSERT INTO places(id,source,public_id,kakao_place_id,place_url,created_by,name,type,lat,lng,address) VALUES(?,'public',?,?,?,?,?,?,?,?,?)")
      .bind(id, pub.publicId, input.kakaoPlaceId, input.placeUrl, userId, pub.name, input.type, pub.position?.lat ?? null, pub.position?.lng ?? null, pub.address).run()
  } else if (input.kakaoPlaceId) {
    await db.prepare("INSERT INTO places(id,source,kakao_place_id,place_url,created_by,name,type,lat,lng) VALUES(?,'kakao',?,?,?,?,?,?,?)")
      .bind(id, input.kakaoPlaceId, input.placeUrl, userId, input.name, input.type, kakaoSpot(input)?.lat ?? null, kakaoSpot(input)?.lng ?? null).run()
  } else {
    const at = input.position ?? input.device
    await db.prepare("INSERT INTO places(id,source,created_by,name,type,lat,lng,address) VALUES(?,'custom',?,?,?,?,?,?)")
      .bind(id, userId, input.name, input.type, at?.lat ?? null, at?.lng ?? null, input.address).run()
  }
  return id
}

export function registerEatRoutes(app: App) {
  /** 내가 속한 모든 그룹의 기록. 앱이 기기에 받아 두고 그룹별·전체 랭킹을 직접 계산한다(오프라인에서도 보이게). */
  app.get('/api/v1/eats', async (c) => {
    const userId = c.get('userId')
    const [eats, menus] = await Promise.all([
      c.env.DB.prepare(`${EAT_SELECT} WHERE e.group_id IN ${MY_GROUPS} AND e.deleted_at IS NULL ORDER BY e.eaten_at DESC`).bind(userId).all<Row>(),
      c.env.DB.prepare(`SELECT m.eat_id, m.menu_name FROM eat_menus m JOIN eats e ON e.id = m.eat_id WHERE e.group_id IN ${MY_GROUPS} AND e.deleted_at IS NULL ORDER BY m.eat_id, m.position`).bind(userId).all<Row>(),
    ])
    const byEat = new Map<string, string[]>()
    for (const m of menus.results) byEat.set(m.eat_id, [...(byEat.get(m.eat_id) ?? []), m.menu_name])
    return c.json(ok(eats.results.map((row) => eatJson(row, byEat.get(row.id) ?? []))))
  })

  /**
   * 기록 저장(새로 만들기·수정·삭제 취소를 겸한다).
   * id 는 기기에서 만든 UUID 라 같은 요청을 여러 번 보내도 결과가 같다.
   */
  app.put('/api/v1/eats/:id', async (c) => {
    const id = c.req.param('id').toLowerCase()
    if (!UUID.test(id)) throw invalid('기록 번호가 올바르지 않습니다.')
    const userId = c.get('userId')
    const body = await readBody(c)
    const eat = parseEat(body)
    const place = parsePlace(body.place)

    // 기록은 그룹의 것이다. 그룹 구성원이면 누구나 남기고 고칠 수 있다.
    const groups = await myGroupIds(c.env.DB, userId)
    const groupId = typeof body.groupId === 'string' && body.groupId ? body.groupId : groups[0] // 그룹이 생기기 전에 만든 기록은 첫 그룹으로
    if (!groups.includes(groupId)) throw new ApiError(422, 'NOT_GROUP_MEMBER', '이 그룹의 구성원이 아니어서 기록할 수 없습니다.')
    const existing = await c.env.DB.prepare('SELECT group_id FROM eats WHERE id = ?').bind(id).first<Row>()
    if (existing && !groups.includes(existing.group_id)) throw new ApiError(409, 'ID_CONFLICT', '이미 사용 중인 기록 번호입니다.')

    const placeId = await resolvePlace(c, place)
    const db = c.env.DB
    await db.batch([
      db.prepare(`INSERT INTO eats(id,group_id,user_id,place_id,eaten_at,rating,memo,source) VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET group_id=excluded.group_id, place_id=excluded.place_id, eaten_at=excluded.eaten_at, rating=excluded.rating,
          memo=excluded.memo, deleted_at=NULL, updated_at=CURRENT_TIMESTAMP`)
        .bind(id, groupId, userId, placeId, eat.eatenAt, eat.rating, eat.memo, eat.source),
      db.prepare('DELETE FROM eat_menus WHERE eat_id = ?').bind(id),
      ...eat.menus.map((name, i) => db.prepare('INSERT INTO eat_menus(eat_id,position,menu_name) VALUES(?,?,?)').bind(id, i, name)),
    ])
    // 메뉴판을 읽어 둔 처음 가는 가게: 장소가 생겼으니 이제 그 가게의 메뉴로 등록한다.
    await addPlaceMenus(db, placeId, userId, place.menuBoard)
    const row = await db.prepare(`${EAT_SELECT} WHERE e.id = ?`).bind(id).first<Row>()
    return c.json(ok(eatJson(row!, eat.menus)))
  })

  /** 삭제는 표시만 한다. 같은 id 로 다시 PUT 하면 되살아난다(실행 취소). */
  app.delete('/api/v1/eats/:id', async (c) => {
    const id = c.req.param('id').toLowerCase()
    const result = await c.env.DB
      .prepare('UPDATE eats SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND group_id IN (SELECT group_id FROM group_members WHERE user_id = ?)')
      .bind(id, c.get('userId')).run()
    // 이미 지워졌거나 서버에 올라오기 전에 지운 기록도 성공으로 본다(재전송해도 같은 결과).
    if (!result.meta.changes && !UUID.test(id)) throw notFoundError()
    return c.json(ok(null))
  })
}
