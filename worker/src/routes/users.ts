import type { App, Bindings, Row } from '../types.ts'
import { ok } from '../lib/http.ts'
import { canCallApple, revokeAppleToken, type AppleKeyConfig } from '../lib/apple.ts'

/** Apple 로그인 설정. APPLE_CLIENT_ID(앱의 Bundle ID)만 있으면 로그인이 되고, 키 세 개가 더 있으면 연결 끊기까지 된다. */
export const appleKeyConfig = (env: Bindings): AppleKeyConfig => ({
  clientId: env.APPLE_CLIENT_ID ?? '',
  teamId: env.APPLE_TEAM_ID,
  keyId: env.APPLE_KEY_ID,
  privateKey: env.APPLE_PRIVATE_KEY,
})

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
    // Apple 로 로그인한 계정이면 Apple 쪽 연결도 끊는다(설정 → Apple 계정 → Apple 로 로그인 목록에서 빠진다).
    // 실패해도 탈퇴는 계속한다. 이때는 사용자가 아이폰 설정에서 직접 끊을 수 있다.
    const cfg = appleKeyConfig(c.env)
    if (canCallApple(cfg)) {
      const { results } = await c.env.DB
        .prepare("SELECT refresh_token FROM auth_identities WHERE user_id=? AND provider='apple' AND refresh_token IS NOT NULL")
        .bind(userId).all<Row>()
      for (const row of results) {
        try {
          if (!(await revokeAppleToken(cfg, String(row.refresh_token)))) console.warn('apple revoke refused')
        } catch (error) {
          console.warn('apple revoke failed', { message: (error as Error)?.message })
        }
      }
    }
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId),
      c.env.DB.prepare('DELETE FROM groups WHERE id NOT IN (SELECT group_id FROM group_members)'),
      c.env.DB.prepare("DELETE FROM places WHERE source = 'custom' AND created_by IS NULL AND id NOT IN (SELECT place_id FROM eats)"),
    ])
    return c.json(ok(null, '탈퇴가 완료되었습니다.'))
  })
}
