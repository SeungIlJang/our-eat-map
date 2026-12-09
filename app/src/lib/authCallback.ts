// 소셜 로그인 결과 주소에서 값을 꺼낸다. 기기 기능을 쓰지 않아 테스트할 수 있다.
//
// 폰 앱은 com.oureatmap.app://auth?state=...&token=... 로 결과를 받는다.
// 이 주소를 new URL() 로 읽으면 안 된다. WebView 가 오래되면(크롬 130 이전) 이런 앱 전용 주소의
// host 를 비워 두고 경로를 "//auth" 로 읽어서, 로그인에 성공하고도 "로그인 결과가 아니다"로 보고 버리게 된다.
// URLSearchParams.size 도 오래된 WebView 에는 없다. 그래서 글자 그대로 잘라서 읽는다.

const APP_LINK = /^com\.oureatmap\.app:\/\/auth\/?(?:\?([^#]*))?(?:#(.*))?$/i

/**
 * 로그인 결과 주소면 그 안의 값들을, 아니면 null 을 돌려준다.
 * @param webOrigin    지금 사이트의 origin (웹 로그인 복귀 확인용). 없으면 웹 주소는 받지 않는다.
 * @param webPath      웹 로그인 복귀 화면의 경로
 */
export function callbackParams(url: string, webOrigin: string | null, webPath: string): URLSearchParams | null {
  const app = APP_LINK.exec(url.trim())
  if (app) return new URLSearchParams(app[1] || app[2] || '')
  if (!webOrigin) return null
  // 웹: <origin>/auth/callback#state=...&token=... (토큰은 # 뒤에 온다)
  const hashAt = url.indexOf('#')
  const beforeHash = hashAt < 0 ? url : url.slice(0, hashAt)
  const hash = hashAt < 0 ? '' : url.slice(hashAt + 1)
  const queryAt = beforeHash.indexOf('?')
  const base = queryAt < 0 ? beforeHash : beforeHash.slice(0, queryAt)
  const query = queryAt < 0 ? '' : beforeHash.slice(queryAt + 1)
  if (base !== webOrigin + webPath && base !== webOrigin + webPath + '/') return null
  return new URLSearchParams(query || hash)
}
