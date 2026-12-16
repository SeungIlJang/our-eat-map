// 먹자 목록: 담에먹자(다음에 이거 먹자) · 시즌먹자(이때는 이거 꼭).
// 기록(eats)과 같은 규칙이다: 그룹의 것, 구성원이면 누구나 고친다, id 는 기기에서 만든 UUID,
// PUT 은 여러 번 보내도 같은 결과, 삭제는 표시만 해서 같은 id 로 PUT 하면 되살아난다(실행 취소).
import type { App, Row } from '../types.ts'
import { ApiError, invalid, notFoundError, ok, readBody } from '../lib/http.ts'
import { UUID } from '../lib/validate.ts'
import { monthsFromText, monthsToText, parseWish } from '../lib/wishes.ts'
import { myGroupIds } from './groups.ts'
import { pushToGroup, wishPush } from '../lib/push.ts'

const MAX_PER_GROUP = 300

const wishJson = (row: Row) => ({
  id: row.id,
  groupId: row.group_id,
  userId: row.user_id ?? null, // 올린 사람
  userName: row.user_name ?? null,
  kind: row.kind,
  title: row.title,
  placeName: row.place_name ?? null,
  lat: row.lat ?? null,
  lng: row.lng ?? null,
  memo: row.memo ?? null,
  months: monthsFromText(row.months),
  doneAt: row.done_at ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

const WISH_SELECT = `SELECT w.*, u.name AS user_name FROM wishes w LEFT JOIN users u ON u.id = w.user_id`
const MY_GROUPS = '(SELECT group_id FROM group_members WHERE user_id = ?)'

export function registerWishRoutes(app: App) {
  /** 내가 속한 모든 그룹의 먹자 목록. */
  app.get('/api/v1/wishes', async (c) => {
    const rows = await c.env.DB
      .prepare(`${WISH_SELECT} WHERE w.group_id IN ${MY_GROUPS} AND w.deleted_at IS NULL ORDER BY w.created_at DESC`)
      .bind(c.get('userId')).all<Row>()
    return c.json(ok(rows.results.map(wishJson)))
  })

  /** 올리기·고치기·먹음 표시·삭제 취소를 겸한다. */
  app.put('/api/v1/wishes/:id', async (c) => {
    const id = c.req.param('id').toLowerCase()
    if (!UUID.test(id)) throw invalid('번호가 올바르지 않습니다.')
    const userId = c.get('userId')
    const body = await readBody(c)
    const wish = parseWish(body)

    const groups = await myGroupIds(c.env.DB, userId)
    const groupId = typeof body.groupId === 'string' && body.groupId ? body.groupId : groups[0]
    if (!groups.includes(groupId)) throw new ApiError(422, 'NOT_GROUP_MEMBER', '이 그룹의 구성원이 아니어서 올릴 수 없습니다.')
    const existing = await c.env.DB.prepare('SELECT group_id, deleted_at FROM wishes WHERE id = ?').bind(id).first<Row>()
    if (existing && !groups.includes(existing.group_id)) throw new ApiError(409, 'ID_CONFLICT', '이미 사용 중인 번호입니다.')
    const isNew = !existing || !!existing.deleted_at
    if (isNew) {
      const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM wishes WHERE group_id = ? AND deleted_at IS NULL').bind(groupId).first<Row>()
      if (Number(count?.n ?? 0) >= MAX_PER_GROUP) throw invalid(`먹자 목록은 그룹마다 ${MAX_PER_GROUP}개까지 올릴 수 있습니다.`)
    }

    // 올린 사람(user_id)은 처음 올릴 때만 정해지고, 다른 구성원이 고쳐도 바뀌지 않는다.
    await c.env.DB.prepare(`INSERT INTO wishes(id,group_id,user_id,kind,title,place_name,memo,months,done_at) VALUES(?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET group_id=excluded.group_id, kind=excluded.kind, title=excluded.title, place_name=excluded.place_name,
        memo=excluded.memo, months=excluded.months, done_at=excluded.done_at, deleted_at=NULL, updated_at=CURRENT_TIMESTAMP`)
      .bind(id, groupId, userId, wish.kind, wish.title, wish.placeName, wish.memo, monthsToText(wish.months), wish.doneAt).run()
    // 지도 위치는 보냈을 때만 바꾼다(위치를 모르는 예전 앱이 고쳐도 지워지지 않게).
    if (wish.spot !== undefined) await c.env.DB.prepare('UPDATE wishes SET lat = ?, lng = ? WHERE id = ?').bind(wish.spot?.lat ?? null, wish.spot?.lng ?? null, id).run()
    const row = await c.env.DB.prepare(`${WISH_SELECT} WHERE w.id = ?`).bind(id).first<Row>()
    // 새로 올린 것만 같은 그룹의 다른 사람에게 알린다(고치기·먹음 표시는 알리지 않는다). 응답은 기다리지 않고 먼저 보낸다.
    if (isNew && !wish.doneAt) {
      const notify = (async () => {
        const names = await c.env.DB.prepare('SELECT (SELECT name FROM groups WHERE id = ?) AS group_name, (SELECT name FROM users WHERE id = ?) AS user_name').bind(groupId, userId).first<Row>()
        await pushToGroup(c.env, groupId, userId, wishPush({ groupId, groupName: names?.group_name ?? '', userName: names?.user_name ?? '', title: wish.title, placeName: wish.placeName, kind: wish.kind }))
      })()
      try { c.executionCtx.waitUntil(notify) } catch { await notify }
    }
    return c.json(ok(wishJson(row!)))
  })

  app.delete('/api/v1/wishes/:id', async (c) => {
    const id = c.req.param('id').toLowerCase()
    const result = await c.env.DB
      .prepare(`UPDATE wishes SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND group_id IN ${MY_GROUPS}`)
      .bind(id, c.get('userId')).run()
    // 이미 지워졌거나 서버에 올라오기 전에 지운 것도 성공으로 본다(재전송해도 같은 결과).
    if (!result.meta.changes && !UUID.test(id)) throw notFoundError()
    return c.json(ok(null))
  })
}
