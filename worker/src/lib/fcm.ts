// 푸시 알림 보내기(Firebase Cloud Messaging, HTTP v1). 무료이고, Worker 에서는 공식 서버 라이브러리를 쓸 수 없어 직접 부른다.
// 서비스 계정 키(JSON)는 wrangler secret FCM_SERVICE_ACCOUNT 로 넣는다. 없으면 보내지 않는다(그 기능만 빠진다).
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'

export interface ServiceAccount { projectId: string; clientEmail: string; privateKey: string }
export interface PushMessage { title: string; body: string; data?: Record<string, string> }

/** secret 에 넣은 서비스 계정 JSON 을 읽는다. 모양이 맞지 않으면 null. */
export function parseServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Record<string, unknown>
    if (typeof v.project_id !== 'string' || typeof v.client_email !== 'string' || typeof v.private_key !== 'string') return null
    return { projectId: v.project_id, clientEmail: v.client_email, privateKey: v.private_key }
  } catch { return null }
}

const b64url = (input: string | ArrayBuffer) => {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** 구글에 access token 을 달라고 낼 서명된 요청(RS256 JWT, 1시간짜리). */
export async function serviceJwt(account: ServiceAccount, now = Math.floor(Date.now() / 1000)): Promise<string> {
  const pem = account.privateKey.replace(/\\n/g, '\n').replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '')
  const der = Uint8Array.from(atob(pem), (ch) => ch.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const body = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({ iss: account.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }))}`
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(body))
  return `${body}.${b64url(signature)}`
}

// access token 은 1시간 동안 쓸 수 있다. 같은 Worker 인스턴스 안에서는 다시 받지 않는다.
let cached: { token: string; until: number; email: string } | null = null

async function accessToken(account: ServiceAccount): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000)
  if (cached && cached.email === account.clientEmail && cached.until > now + 60) return cached.token
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await serviceJwt(account, now) }),
  })
  if (!res.ok) { console.warn('fcm: token', res.status); return null }
  const body = await res.json() as { access_token?: string; expires_in?: number }
  if (!body.access_token) return null
  cached = { token: body.access_token, until: now + (body.expires_in ?? 3600), email: account.clientEmail }
  return cached.token
}

/** FCM 에 보낼 요청 본문. 앱이 꺼져 있어도 폰이 알림을 띄우도록 notification 을 넣고, 눌렀을 때 갈 곳은 data 에 담는다. */
export function fcmBody(token: string, message: PushMessage) {
  return { message: { token, notification: { title: message.title, body: message.body }, data: message.data ?? {}, android: { priority: 'HIGH' as const } } }
}

/** 한 기기에 보낸다. 'gone' 은 그 토큰이 더는 없다는 뜻(앱을 지웠거나 토큰이 바뀜)이라 지워야 한다. */
export async function sendPush(account: ServiceAccount, token: string, message: PushMessage): Promise<'sent' | 'gone' | 'failed'> {
  const access = await accessToken(account)
  if (!access) return 'failed'
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.projectId}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(fcmBody(token, message)),
  })
  if (res.ok) return 'sent'
  if (res.status === 404) return 'gone'
  console.warn('fcm: send', res.status)
  return 'failed'
}
