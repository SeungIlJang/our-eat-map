import type { App, Row } from '../types.ts'
import { ok } from '../lib/http.ts'

export const userJson = (row: Row) => ({ id: row.id, email: row.email ?? null, name: row.name, avatarUrl: row.avatar_url ?? null, createdAt: row.created_at })

export function registerUserRoutes(app: App) {
  app.get('/api/v1/users/me', async (c) => {
    const row = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(c.get('userId')).first<Row>()
    return c.json(ok(userJson(row!)))
  })

  // 회원 탈퇴. 내가 남긴 기록(eats)·그룹 구성원 정보·로그인 연결은 CASCADE 로 함께 지워진다.
  // 구성원이 아무도 남지 않은 그룹도 지운다.
  // 내가 만든 장소(custom) 중 아무 기록도 남지 않은 것은 같이 지운다.
  app.delete('/api/v1/users/me', async (c) => {
    const userId = c.get('userId')
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId),
      c.env.DB.prepare('DELETE FROM groups WHERE id NOT IN (SELECT group_id FROM group_members)'),
      c.env.DB.prepare("DELETE FROM places WHERE source = 'custom' AND created_by IS NULL AND id NOT IN (SELECT place_id FROM eats)"),
    ])
    return c.json(ok(null, '탈퇴가 완료되었습니다.'))
  })
}
