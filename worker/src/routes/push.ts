// 푸시 알림을 받을 기기 등록. 앱이 알림을 켤 때와 켤 때마다(토큰이 바뀔 수 있다) 올리고, 끄거나 로그아웃할 때 지운다.
import type { App } from '../types.ts'
import { invalid, ok, readBody } from '../lib/http.ts'

const MAX_PER_USER = 10
const readToken = (body: Record<string, unknown>) => {
  const token = typeof body.token === 'string' ? body.token.trim() : ''
  if (token.length < 20 || token.length > 4096) throw invalid('기기 토큰이 올바르지 않습니다.')
  return token
}

export function registerPushRoutes(app: App) {
  app.put('/api/v1/push/token', async (c) => {
    const userId = c.get('userId')
    const body = await readBody(c)
    const token = readToken(body)
    const platform = body.platform === 'ios' ? 'ios' : 'android'
    const season = body.season === true ? 1 : 0 // 설정의 "시즌 알림"이 켜져 있는 기기
    // 같은 기기를 다른 계정으로 쓰면 그 계정 것으로 옮긴다.
    await c.env.DB.prepare(`INSERT INTO push_tokens(token,user_id,platform,season) VALUES(?,?,?,?)
      ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id, platform=excluded.platform, season=excluded.season, updated_at=CURRENT_TIMESTAMP`).bind(token, userId, platform, season).run()
    // 기기를 여러 번 바꿔 쌓인 옛 토큰은 최근 것만 남긴다.
    await c.env.DB.prepare(`DELETE FROM push_tokens WHERE user_id = ? AND token NOT IN
      (SELECT token FROM push_tokens WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?)`).bind(userId, userId, MAX_PER_USER).run()
    return c.json(ok({ registered: true }))
  })

  app.delete('/api/v1/push/token', async (c) => {
    const token = readToken(await readBody(c))
    await c.env.DB.prepare('DELETE FROM push_tokens WHERE token = ? AND user_id = ?').bind(token, c.get('userId')).run()
    return c.json(ok({ registered: false }))
  })
}
