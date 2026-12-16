import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { AppEnv } from './types.ts'
import { ApiError, fail, ok } from './lib/http.ts'
import { verifyToken } from './lib/jwt.ts'
import { registerAuthRoutes } from './routes/auth.ts'
import { registerUserRoutes } from './routes/users.ts'
import { registerPlaceRoutes } from './routes/places.ts'
import { registerEatRoutes } from './routes/eats.ts'
import { registerGroupRoutes } from './routes/groups.ts'
import { registerInviteRoutes } from './routes/invite.ts'
import { registerWishRoutes } from './routes/wishes.ts'
import { registerLegalRoutes } from './routes/legal.ts'
import { registerMenuRoutes } from './routes/menus.ts'
import { registerCardImportRoutes } from './routes/cardImport.ts'
import { registerWeatherRoutes } from './routes/weather.ts'
import { registerPushRoutes } from './routes/push.ts'
import { sendSeasonPushes } from './lib/push.ts'

const app = new Hono<AppEnv>()

app.use('*', async (c, next) => cors({
  origin: (origin) => c.env.CORS_ORIGINS.split(',').map((v) => v.trim()).includes(origin) ? origin : '',
  allowHeaders: ['Authorization', 'Content-Type'],
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  credentials: true,
  maxAge: 86400,
})(c, next))

app.use('/api/v1/*', async (c, next) => {
  if (c.req.path.startsWith('/api/v1/auth/')) return next()
  const token = c.req.header('Authorization')?.replace(/^Bearer\s+/i, '')
  const userId = token ? await verifyToken(token, c.env.JWT_SECRET_KEY) : null
  if (!userId) return c.json(fail('인증이 필요합니다.', 'NOT_AUTHENTICATED'), 401)
  c.set('userId', userId)
  // 탈퇴한 사용자의 토큰은 만료 전이라도 받지 않는다.
  const user = await c.env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first()
  if (!user) return c.json(fail('사용자를 찾을 수 없습니다.', 'USER_NOT_FOUND'), 401)
  return next()
})

// OTA 묶음(public/ota/). 정적 파일을 그대로 내보내되, 어떤 기기가 언제 확인·내려받았는지 기록에 남긴다.
// 남기는 것: 경로, 응답 코드, 앱이 붙여 보낸 묶음 번호(b)와 설치본 번호(n), 브라우저 종류(User-Agent). 개인 식별 정보는 없다.
app.get('/ota/*', async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw)
  const url = new URL(c.req.url)
  console.log('ota', JSON.stringify({ path: url.pathname, status: res.status, b: url.searchParams.get('b'), n: url.searchParams.get('n'), step: url.searchParams.get('s'), ua: c.req.header('User-Agent')?.slice(0, 160) }))
  const out = new Response(res.body, res)
  out.headers.set('Access-Control-Allow-Origin', '*')
  out.headers.set('Cache-Control', 'no-cache')
  return out
})

app.get('/health', (c) => c.json(ok({ status: 'ok', env: c.env.APP_ENV })))

registerLegalRoutes(app)
registerAuthRoutes(app)
registerUserRoutes(app)
registerMenuRoutes(app) // /places/menus 가 /places/:id 꼴 경로보다 먼저 잡히게 앞에 둔다
registerPlaceRoutes(app)
registerEatRoutes(app)
registerGroupRoutes(app)
registerInviteRoutes(app)
registerWishRoutes(app)
registerCardImportRoutes(app)
registerWeatherRoutes(app)
registerPushRoutes(app)

app.onError((error, c) => {
  if (error instanceof ApiError) return c.json(fail(error.message, error.code), error.status)
  console.error(error)
  return c.json(fail('서버 오류가 발생했습니다.', 'INTERNAL_ERROR'), 500)
})
app.notFound((c) => c.json(fail('요청한 API를 찾을 수 없습니다.', 'NOT_FOUND'), 404))
// 예약 작업(wrangler.jsonc 의 triggers.crons): 매달 1일 오전 10시(한국 시간)에 시즌 알림을 보낸다.
export default {
  fetch: app.fetch,
  scheduled: (event: ScheduledController, env: AppEnv['Bindings'], ctx: ExecutionContext) => { ctx.waitUntil(sendSeasonPushes(env, new Date(event.scheduledTime))) },
}
