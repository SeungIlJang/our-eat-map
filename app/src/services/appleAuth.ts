// Apple 로그인(Sign in with Apple). 아이폰 앱에서만 쓴다.
//
// App Store 는 구글·카카오 같은 다른 회사의 로그인을 쓰는 앱에 Apple 로그인도 함께 넣도록 요구한다(심사 지침 4.8).
// 구글·카카오와 달리 브라우저를 거치지 않는다. iOS 의 로그인 창이 뜨고, 받은 identityToken 을 서버가 확인한다.
//
//   iOS 로그인 창(Face ID) → identityToken → POST /auth/apple → 서버가 발급한 JWT
import { Capacitor } from '@capacitor/core'
import { api } from '@/api'
import { ApiRequestError } from '@/api/client'
import { trace } from '@/services/loginTrace'

/** Apple 로그인 버튼을 보일지. 아이폰 앱에서만 보인다(안드로이드·웹에는 없다). */
export const appleLoginAvailable = Capacitor.getPlatform() === 'ios'

// 서버(wrangler.jsonc 의 APPLE_CLIENT_ID)와 같은 값 = 앱의 Bundle ID.
const APPLE_CLIENT_ID = 'com.oureatmap.app'

// Apple 로그인 창에서 사용자가 닫았을 때의 오류 코드(ASAuthorizationError.canceled = 1001).
const isCancel = (error: unknown) => /\b1001\b|cancel/i.test(error instanceof Error ? error.message : String(error))

const hex = (bytes: Uint8Array) => Array.from(bytes, (v) => v.toString(16).padStart(2, '0')).join('')
const sha256Hex = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))))

export class AppleLoginCancelled extends Error {}
export class AppleLoginFailed extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** Apple 로그인 창을 띄우고, 서버가 발급한 JWT 를 돌려준다. 사용자가 닫으면 AppleLoginCancelled. */
export async function signInWithApple(): Promise<string> {
  trace('로그인 시작', 'apple')
  // 요청마다 새 값을 만든다. Apple 에는 해시만 보내고, 서버에는 원래 값을 보내 토큰이 이번 요청의 것인지 확인하게 한다.
  const nonce = hex(crypto.getRandomValues(new Uint8Array(32)))
  // 주의: 플러그인 객체(Proxy)를 await 에 그대로 넘기지 않는다(liveUpdate.ts 의 설명 참고). 모듈에서 꺼내 바로 쓴다.
  const { SignInWithApple } = await import('@capacitor-community/apple-sign-in')
  let result
  try {
    result = (await SignInWithApple.authorize({ clientId: APPLE_CLIENT_ID, redirectURI: '', scopes: 'name email', nonce: await sha256Hex(nonce) })).response
  } catch (error) {
    if (isCancel(error)) { trace('Apple 로그인 창을 닫음'); throw new AppleLoginCancelled() }
    trace('Apple 로그인 창 오류', error)
    throw new AppleLoginFailed('LOGIN_FAILED', 'Apple 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.')
  }
  if (!result?.identityToken) {
    trace('Apple 이 토큰을 주지 않음')
    throw new AppleLoginFailed('LOGIN_FAILED', 'Apple 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.')
  }
  trace('Apple 로그인 창 완료 → 서버 확인')
  // 이름은 처음 로그인할 때만 온다. 한국어 이름은 성 + 이름 순으로 붙인다.
  const name = [result.familyName, result.givenName].filter(Boolean).join('') || null
  try {
    return (await api.appleLogin({ identityToken: result.identityToken, authorizationCode: result.authorizationCode || null, nonce, name })).token
  } catch (error) {
    trace('서버가 Apple 로그인을 받지 않음', error)
    if (error instanceof ApiRequestError) throw new AppleLoginFailed(error.code, error.message)
    throw error
  }
}
