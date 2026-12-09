// 소셜 로그인 결과를 폰 앱으로 돌려보내는 화면.
//
// 서버가 곧바로 앱 주소(com.oureatmap.app://auth?...)로 302 를 보내면, 브라우저가 "사용자가 누르지 않은 앱 열기"로 보고
// 막는 경우가 있다(예: 카카오톡 앱을 거쳐 브라우저로 돌아온 뒤). 그러면 앱은 결과를 못 받아 계속 기다린다.
// 그래서 화면을 하나 내보낸다. 화면은 먼저 자동으로 앱을 열어 보고, 막히면 "앱으로 돌아가기" 버튼을 누르게 한다.

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)

/**
 * 안드로이드 크롬용 intent 주소. 버튼을 눌렀을 때 가장 확실하게 앱이 열린다.
 * com.oureatmap.app://auth?x=1 → intent://auth?x=1#Intent;scheme=com.oureatmap.app;package=com.oureatmap.app;end
 * 앱 ID 와 스킴이 같다는 약속(APP_REDIRECT_URI)에 기대어 package 를 스킴에서 얻는다.
 */
export function androidIntentUrl(deepLink: string): string {
  const url = new URL(deepLink)
  const scheme = url.protocol.replace(/:$/, '')
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${scheme};package=${scheme};end`
}

export function appBridgeHtml(deepLink: string, userAgent: string, failed: boolean): string {
  const isAndroid = /Android/i.test(userAgent)
  const buttonUrl = isAndroid ? androidIntentUrl(deepLink) : deepLink
  const title = failed ? '로그인을 마치지 못했어요' : '로그인됐어요'
  const lead = failed ? '앱으로 돌아가면 이유를 알려 드려요.' : '앱으로 돌아가는 중이에요.'
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="referrer" content="no-referrer" />
<title>우리의 먹지도</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; font-family: system-ui, -apple-system, "Malgun Gothic", sans-serif; background: #faf7f4; color: #2b2622; }
  main { width: 100%; max-width: 420px; padding: 32px 24px; text-align: center; }
  h1 { font-size: 1.4rem; margin: 0 0 8px; }
  p { margin: 0 0 28px; color: #6b6560; }
  a.button { display: block; padding: 16px; border-radius: 14px; background: #d9480f; color: #fff; font-size: 1.1rem; font-weight: 700; text-decoration: none; }
  small { display: block; margin-top: 16px; color: #6b6560; }
  @media (prefers-color-scheme: dark) { body { background: #1c1917; color: #f1ece7; } p, small { color: #a8a19b; } }
</style>
</head>
<body>
<main>
  <h1>${title}</h1>
  <p>${lead}</p>
  <a class="button" id="open" href="${escapeHtml(buttonUrl)}">앱으로 돌아가기</a>
  <small>자동으로 넘어가지 않으면 위 버튼을 눌러 주세요.</small>
</main>
<script>
  // 먼저 자동으로 앱을 열어 본다. 브라우저가 막으면 화면에 남아 버튼을 누르게 된다.
  window.location.replace(${JSON.stringify(deepLink).replace(/</g, '\\u003c')});
</script>
</body>
</html>`
}
