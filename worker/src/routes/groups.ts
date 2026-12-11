// 그룹: 만들기(이름만) · 초대 코드로 참여 · 이름 바꾸기 · 나가기.
// 모든 기록은 그룹에 속하므로, 사용자는 항상 그룹을 하나 이상 갖는다(없으면 여기서 만들어 준다).
import type { App, Row } from '../types.ts'
import { ApiError, invalid, notFoundError, ok, readBody } from '../lib/http.ts'
import { parseTipPref, readTipPref } from '../lib/tipPrefs.ts'

/** 처음 가입하면 만들어 주는 그룹: 우리끼리(커플) · 끼리끼리(모임·직장) · 안끼리(혼자). 이 순서로 보인다. */
export const STARTER_GROUPS = ['우리끼리', '끼리끼리', '안끼리']
const MAX_GROUPS = 20
const MAX_MEMBERS = 50
// 헷갈리는 글자(0/O, 1/I/L)를 뺀 초대 코드 글자.
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export const makeInviteCode = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return [...bytes].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('')
}
/** 사람이 적은 코드를 정리한다: 공백·하이픈 제거, 대문자. 링크를 통째로 붙여도 마지막 코드만 꺼낸다. */
export const normalizeInviteCode = (value: unknown) => {
  const raw = String(value ?? '').trim()
  const tail = raw.split(/[/=]/).pop() ?? ''
  return tail.replace(/[\s-]/g, '').toUpperCase()
}
export const parseGroupName = (value: unknown) => {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || name.length > 30) throw invalid('그룹 이름을 1~30자로 입력해 주세요.')
  return name
}

const createGroup = async (db: D1Database, userId: number, name: string, sortOrder: number | null = null) => {
  const id = crypto.randomUUID()
  await db.batch([
    db.prepare('INSERT INTO groups(id,name,invite_code,created_by) VALUES(?,?,?,?)').bind(id, name, makeInviteCode(), userId),
    db.prepare('INSERT INTO group_members(group_id,user_id,sort_order) VALUES(?,?,?)').bind(id, userId, sortOrder),
  ])
  return id
}

/** 내가 속한 그룹 id. 하나도 없으면(새로 가입했거나 모두 나간 경우) 처음 그룹 세 개를 만들어 준다. 이미 그룹이 있는 사용자는 그대로다. */
export const myGroupIds = async (db: D1Database, userId: number): Promise<string[]> => {
  const rows = await db.prepare('SELECT group_id FROM group_members WHERE user_id = ? ORDER BY sort_order IS NULL, sort_order, joined_at, group_id').bind(userId).all<Row>()
  if (rows.results.length) return rows.results.map((r) => r.group_id)
  const made: string[] = []
  for (const [i, name] of STARTER_GROUPS.entries()) made.push(await createGroup(db, userId, name, i))
  return made
}

const listGroups = async (db: D1Database, userId: number) => {
  await myGroupIds(db, userId)
  const [groups, members] = await Promise.all([
    db.prepare('SELECT g.*, m.tip_pref, m.hidden FROM groups g JOIN group_members m ON m.group_id = g.id WHERE m.user_id = ? ORDER BY m.sort_order IS NULL, m.sort_order, m.joined_at, g.id').bind(userId).all<Row>(),
    db.prepare(`SELECT m.group_id, u.id, u.name, u.avatar_url FROM group_members m JOIN users u ON u.id = m.user_id
      WHERE m.group_id IN (SELECT group_id FROM group_members WHERE user_id = ?) ORDER BY m.joined_at, u.id`).bind(userId).all<Row>(),
  ])
  return groups.results.map((g) => ({
    id: g.id,
    name: g.name,
    inviteCode: g.invite_code,
    createdBy: g.created_by ?? null,
    hidden: !!g.hidden, // 내 화면에서 숨겼는지(사람마다 다르다)
    tipPref: readTipPref(g.tip_pref), // 내 추천 설정(사람마다 다르다). 아직 안 정했으면 null
    members: members.results.filter((m) => m.group_id === g.id).map((m) => ({ id: m.id, name: m.name, avatarUrl: m.avatar_url ?? null })),
  }))
}

const requireMember = async (db: D1Database, userId: number, groupId: string) => {
  const row = await db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').bind(groupId, userId).first()
  if (!row) throw notFoundError()
}

export function registerGroupRoutes(app: App) {
  app.get('/api/v1/groups', async (c) => c.json(ok(await listGroups(c.env.DB, c.get('userId')))))

  app.post('/api/v1/groups', async (c) => {
    const userId = c.get('userId')
    const name = parseGroupName((await readBody(c)).name)
    const count = await c.env.DB.prepare('SELECT count(*) AS n FROM group_members WHERE user_id = ?').bind(userId).first<Row>()
    if ((count?.n ?? 0) >= MAX_GROUPS) throw invalid(`그룹은 ${MAX_GROUPS}개까지 만들 수 있습니다.`)
    const id = await createGroup(c.env.DB, userId, name)
    return c.json(ok((await listGroups(c.env.DB, userId)).find((g) => g.id === id)))
  })

  /** 초대 코드로 참여. 이미 구성원이면 그대로 성공(링크를 두 번 눌러도 된다). */
  app.post('/api/v1/groups/join', async (c) => {
    const userId = c.get('userId')
    const code = normalizeInviteCode((await readBody(c)).code)
    const group = code ? await c.env.DB.prepare('SELECT id FROM groups WHERE invite_code = ?').bind(code).first<Row>() : null
    if (!group) throw new ApiError(404, 'INVITE_NOT_FOUND', '초대 코드를 찾을 수 없습니다. 코드를 다시 확인해 주세요.')
    const members = await c.env.DB.prepare('SELECT user_id FROM group_members WHERE group_id = ?').bind(group.id).all<Row>()
    if (!members.results.some((m) => m.user_id === userId)) {
      if (members.results.length >= MAX_MEMBERS) throw invalid(`그룹 인원은 ${MAX_MEMBERS}명까지입니다.`)
      await c.env.DB.prepare('INSERT OR IGNORE INTO group_members(group_id,user_id) VALUES(?,?)').bind(group.id, userId).run()
    } else {
      // 숨겨 둔 그룹의 초대 링크를 다시 눌렀으면 보이게 한다.
      await c.env.DB.prepare('UPDATE group_members SET hidden = 0 WHERE group_id = ? AND user_id = ?').bind(group.id, userId).run()
    }
    return c.json(ok((await listGroups(c.env.DB, userId)).find((g) => g.id === group.id)))
  })

  /**
   * 내 그룹 순서 저장. ids 는 보여 줄 순서대로의 그룹 id 다(사람마다 따로 저장된다).
   * 목록에 없는 그룹은 맨 뒤에 남는다. ('/groups/:id' 보다 먼저 등록해야 한다.)
   */
  app.put('/api/v1/groups/order', async (c) => {
    const userId = c.get('userId')
    const ids = (await readBody(c)).ids
    if (!Array.isArray(ids) || ids.length > MAX_GROUPS || ids.some((id) => typeof id !== 'string')) throw invalid('그룹 순서가 올바르지 않습니다.')
    const unique = [...new Set(ids as string[])]
    if (unique.length) {
      await c.env.DB.batch([
        c.env.DB.prepare('UPDATE group_members SET sort_order = NULL WHERE user_id = ?').bind(userId),
        ...unique.map((id, i) => c.env.DB.prepare('UPDATE group_members SET sort_order = ? WHERE user_id = ? AND group_id = ?').bind(i, userId, id)),
      ])
    }
    return c.json(ok(await listGroups(c.env.DB, userId)))
  })

  app.put('/api/v1/groups/:id', async (c) => {
    const userId = c.get('userId')
    const id = c.req.param('id')
    await requireMember(c.env.DB, userId, id)
    const name = parseGroupName((await readBody(c)).name)
    await c.env.DB.prepare('UPDATE groups SET name = ? WHERE id = ?').bind(name, id).run()
    return c.json(ok((await listGroups(c.env.DB, userId)).find((g) => g.id === id)))
  })

  /**
   * 그룹을 내 화면에서 숨기거나 다시 보이게 한다. 나에게만 적용되고 그룹·기록은 그대로다.
   * 기록할 그룹이 하나는 있어야 하므로 보이는 그룹을 모두 숨길 수는 없다.
   */
  app.put('/api/v1/groups/:id/hidden', async (c) => {
    const userId = c.get('userId')
    const id = c.req.param('id')
    await requireMember(c.env.DB, userId, id)
    const hidden = (await readBody(c)).hidden
    if (typeof hidden !== 'boolean') throw invalid('숨김 값이 올바르지 않습니다.')
    if (hidden) {
      const left = await c.env.DB.prepare('SELECT count(*) AS n FROM group_members WHERE user_id = ? AND hidden = 0 AND group_id <> ?').bind(userId, id).first<Row>()
      if (!(left?.n ?? 0)) throw invalid('보이는 그룹이 하나는 있어야 합니다.', 'LAST_VISIBLE_GROUP')
    }
    await c.env.DB.prepare('UPDATE group_members SET hidden = ? WHERE group_id = ? AND user_id = ?').bind(hidden ? 1 : 0, id, userId).run()
    return c.json(ok((await listGroups(c.env.DB, userId)).find((g) => g.id === id)))
  })

  /** 이 그룹에서 내가 받을 추천 설정(받기/안 받기, 평일·주말 시간). 나에게만 적용된다. */
  app.put('/api/v1/groups/:id/tip-pref', async (c) => {
    const userId = c.get('userId')
    const id = c.req.param('id')
    await requireMember(c.env.DB, userId, id)
    const pref = parseTipPref((await readBody(c)).pref)
    await c.env.DB.prepare('UPDATE group_members SET tip_pref = ? WHERE group_id = ? AND user_id = ?').bind(JSON.stringify(pref), id, userId).run()
    return c.json(ok({ tipPref: pref }))
  })

  /** 초대 코드를 새로 만든다. 예전 링크·코드로는 더 들어올 수 없다. */
  app.post('/api/v1/groups/:id/invite-code', async (c) => {
    const userId = c.get('userId')
    const id = c.req.param('id')
    await requireMember(c.env.DB, userId, id)
    await c.env.DB.prepare('UPDATE groups SET invite_code = ? WHERE id = ?').bind(makeInviteCode(), id).run()
    return c.json(ok((await listGroups(c.env.DB, userId)).find((g) => g.id === id)))
  })

  /**
   * 그룹 나가기. 기록은 그룹의 것이라 남는다. 마지막 한 명이 나가면 그룹과 그 기록을 지운다.
   * 나간 뒤의 그룹 목록을 돌려준다(하나도 없게 되면 혼자 쓰는 그룹이 새로 생긴다).
   */
  app.delete('/api/v1/groups/:id/members/me', async (c) => {
    const userId = c.get('userId')
    const id = c.req.param('id')
    await requireMember(c.env.DB, userId, id)
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').bind(id, userId),
      c.env.DB.prepare('DELETE FROM groups WHERE id = ? AND NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = ?)').bind(id, id),
    ])
    return c.json(ok(await listGroups(c.env.DB, userId)))
  })
}
