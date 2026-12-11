// Apple 로그인(Sign in with Apple). 아이폰 앱에서만 쓴다.
//
// 구글·카카오와 달리 브라우저를 거치지 않는다. 앱이 iOS 의 로그인 창에서 받은 identityToken(Apple 이 서명한 JWT)을
// 서버로 보내면, 서버가 Apple 의 공개 키로 서명과 내용을 확인한다. 이 확인에는 비밀 값이 필요 없다.
//
// 계정을 삭제할 때는 Apple 쪽 연결도 끊어야 한다(App Store 심사 지침 5.1.1(v)).
// 그러려면 로그인 때 받은 authorizationCode 를 refresh token 으로 바꿔 두었다가 삭제할 때 revoke 한다.
// 이 두 호출에는 Apple 개발자 계정의 키(.p8)로 만든 client secret 이 필요하다(APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY).
// 키가 없으면 로그인은 되고, 연결 끊기만 건너뛴다.
import { b64url, fromB64url } from './jwt.ts'

const APPLE_ISSUER = 'https://appleid.apple.com'
const KEYS_URL = `${APPLE_ISSUER}/auth/keys`
const TOKEN_URL = `${APPLE_ISSUER}/auth/token`
const REVOKE_URL = `${APPLE_ISSUER}/auth/revoke`
/** identityToken 은 방금 받은 것이어야 한다(발급 후 이 시간이 지나면 받지 않는다). */
const MAX_TOKEN_AGE_SECONDS = 600

export class AppleAuthError extends Error {}

export type AppleJwk = { kid: string; kty: string; alg?: string; n: string; e: string }
export type AppleClaims = { sub: string; email: string | null }

let cachedKeys: { keys: AppleJwk[]; fetchedAt: number } | null = null

async function appleKeys(forceRefresh = false): Promise<AppleJwk[]> {
  if (!forceRefresh && cachedKeys && Date.now() - cachedKeys.fetchedAt < 3600_000) return cachedKeys.keys
  const res = await fetch(KEYS_URL)
  if (!res.ok) throw new AppleAuthError('apple keys ' + res.status)
  const body = await res.json() as { keys?: AppleJwk[] }
  cachedKeys = { keys: body.keys ?? [], fetchedAt: Date.now() }
  return cachedKeys.keys
}

const sha256Hex = async (value: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), (b) => b.toString(16).padStart(2, '0')).join('')

const decodeJson = (part: string) => JSON.parse(new TextDecoder().decode(fromB64url(part)))

/**
 * identityToken 을 확인하고 Apple 계정 식별 값(sub)과 이메일을 돌려준다. 하나라도 맞지 않으면 AppleAuthError.
 * @param audience  앱의 Bundle ID. 다른 앱이 받은 토큰을 가져와 로그인하지 못하게 한다.
 * @param rawNonce  앱이 로그인 요청마다 새로 만든 값. Apple 에는 이 값의 SHA-256(16진수)을 보냈고, 토큰에 그대로 들어 있어야 한다.
 * @param keys      테스트용. 주지 않으면 Apple 에서 받아 온다.
 */
export async function verifyAppleIdentityToken(
  token: string,
  options: { audience: string; rawNonce: string; keys?: AppleJwk[]; now?: number },
): Promise<AppleClaims> {
  const parts = token.split('.')
  if (parts.length !== 3) throw new AppleAuthError('malformed token')
  let header: Record<string, unknown>
  let claims: Record<string, unknown>
  try {
    header = decodeJson(parts[0])
    claims = decodeJson(parts[1])
  } catch {
    throw new AppleAuthError('malformed token')
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new AppleAuthError('unexpected algorithm')

  let jwk = (options.keys ?? await appleKeys()).find((k) => k.kid === header.kid)
  // Apple 이 키를 바꾼 직후일 수 있으니 한 번은 새로 받아 본다.
  if (!jwk && !options.keys) jwk = (await appleKeys(true)).find((k) => k.kid === header.kid)
  if (!jwk) throw new AppleAuthError('unknown key')

  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
  if (!valid) throw new AppleAuthError('bad signature')

  const now = options.now ?? Math.floor(Date.now() / 1000)
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (claims.iss !== APPLE_ISSUER) throw new AppleAuthError('wrong issuer')
  if (!options.audience || !audiences.includes(options.audience)) throw new AppleAuthError('wrong audience')
  if (typeof claims.exp !== 'number' || claims.exp <= now) throw new AppleAuthError('expired')
  if (typeof claims.iat !== 'number' || claims.iat > now + 60 || now - claims.iat > MAX_TOKEN_AGE_SECONDS) throw new AppleAuthError('stale token')
  if (!options.rawNonce || claims.nonce !== await sha256Hex(options.rawNonce)) throw new AppleAuthError('nonce mismatch')
  if (typeof claims.sub !== 'string' || !claims.sub) throw new AppleAuthError('no subject')

  // email_verified 는 true 또는 "true" 로 온다. "이메일 가리기"를 고르면 Apple 이 만든 전달용 주소가 온다.
  const verified = claims.email_verified === true || claims.email_verified === 'true'
  return { sub: claims.sub, email: verified && typeof claims.email === 'string' ? claims.email : null }
}

export type AppleKeyConfig = { clientId: string; teamId?: string; keyId?: string; privateKey?: string }

export const canCallApple = (cfg: AppleKeyConfig): cfg is Required<AppleKeyConfig> =>
  !!(cfg.clientId && cfg.teamId && cfg.keyId && cfg.privateKey)

/** Apple 서버를 부를 때 쓰는 client secret(ES256 JWT, 5분짜리). */
export async function appleClientSecret(cfg: Required<AppleKeyConfig>, now = Math.floor(Date.now() / 1000)): Promise<string> {
  // wrangler secret 에 넣을 때 줄바꿈이 \n 글자로 들어가도 읽는다.
  const pem = cfg.privateKey.replace(/\\n/g, '\n').replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '')
  const der = Uint8Array.from(atob(pem), (ch) => ch.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const body = `${b64url(JSON.stringify({ alg: 'ES256', kid: cfg.keyId, typ: 'JWT' }))}.${b64url(JSON.stringify({ iss: cfg.teamId, iat: now, exp: now + 300, aud: APPLE_ISSUER, sub: cfg.clientId }))}`
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body))
  return `${body}.${b64url(signature)}`
}

/** 로그인 때 받은 authorizationCode 를 refresh token 으로 바꾼다. 실패하면 null. */
export async function exchangeAppleCode(cfg: Required<AppleKeyConfig>, code: string): Promise<string | null> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: await appleClientSecret(cfg), code, grant_type: 'authorization_code' }),
  })
  if (!res.ok) return null
  const body = await res.json() as { refresh_token?: string }
  return body.refresh_token ?? null
}

/** Apple 계정과 이 앱의 연결을 끊는다(계정 삭제 때). 성공하면 true. */
export async function revokeAppleToken(cfg: Required<AppleKeyConfig>, refreshToken: string): Promise<boolean> {
  const res = await fetch(REVOKE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: await appleClientSecret(cfg), token: refreshToken, token_type_hint: 'refresh_token' }),
  })
  return res.ok
}
