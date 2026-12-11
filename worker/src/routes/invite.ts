// 초대 링크가 열리는 웹 페이지: https://<이 Worker 주소>/join/<코드>
//
// 메신저에서는 https 주소만 눌리는 링크가 된다(com.oureatmap.app:// 은 글자로만 보인다).
// 그래서 초대 링크는 이 페이지로 보내고, 페이지가 앱을 열어 준다. 앱이 없거나 안 열리면 코드를 보여 준다.
// 로그인 없이 열리는 페이지라 그룹 이름 같은 정보는 보여 주지 않는다(코드가 맞는지도 알려 주지 않는다).
import type { App } from '../types.ts'
import { normalizeInviteCode } from './groups.ts'

const APP_SCHEME = 'com.oureatmap.app'
// 앱을 받는 곳. 지금은 내부 테스트 중이라 테스터 참여 링크다. 스토어에 공개하면 스토어 주소로 바꾼다.
const INSTALL_URL = 'https://play.google.com/apps/internaltest/4701002937105432724'
// 아이폰·아이패드에서 열면 App Store 로 보낸다(App Store Connect 앱 ID 6845892144. 출시 전에는 "찾을 수 없음"으로 나온다).
const IOS_INSTALL_URL = 'https://apps.apple.com/app/id6845892144'

export const invitePage = (code: string) => {
  const pretty = `${code.slice(0, 4)}-${code.slice(4)}`
  // 안드로이드 크롬·카카오톡 내장 브라우저는 intent 주소여야 앱이 열린다.
  // 두 단계로 보여 준다: ① 앱 설치(늘 설치 페이지로) ② 그룹에 참여(앱을 열어 참여. 앱이 없으면 설치 페이지로).
  // 설치만 하고 앱을 바로 열면 그룹에 들어가지 않으므로, 설치한 뒤 이 페이지로 돌아와 ②를 눌러야 한다는 것을 분명히 적는다.
  const intentLink = `intent://join?code=${code}#Intent;scheme=${APP_SCHEME};package=${APP_SCHEME};S.browser_fallback_url=${encodeURIComponent(INSTALL_URL)};end`
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>모두의 먹지도 초대</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; font-family: -apple-system, 'Noto Sans KR', Roboto, sans-serif; background: #faf7f4; color: #1f1208; display: grid; min-height: 100vh; place-items: center; }
  main { width: min(420px, 100% - 40px); text-align: center; }
  h1 { font-size: 22px; margin: 12px 0 8px; }
  p { font-size: 16px; line-height: 1.5; color: #6b6560; margin: 0 0 20px; }
  a.button { display: block; background: #d9480f; color: #fff; text-decoration: none; font-size: 18px; font-weight: 700; padding: 16px; border-radius: 14px; }
  .code { margin: 24px 0 8px; padding: 14px; border: 1px dashed #c9c2bb; border-radius: 12px; font-size: 28px; font-weight: 800; letter-spacing: 3px; color: inherit; }
  a.button.line { background: none; color: #b23c0c; border: 2px solid #d9480f; padding: 14px; margin-bottom: 10px; }
  p strong { color: inherit; }
  small { font-size: 14px; color: #6b6560; }
  @media (prefers-color-scheme: dark) { body { background: #151312; color: #f3ede8; } p, small { color: #a8a19b; } a.button { background: #ff8a4c; color: #1f1208; } a.button.line { background: none; color: #ff8a4c; border-color: #ff8a4c; } .code { border-color: #4a443f; } }
</style>
</head>
<body>
<main>
  <div style="font-size:44px" aria-hidden="true">🍽️</div>
  <h1>모두의 먹지도 그룹 초대</h1>
  <p>앱을 설치한 뒤 <strong>이 페이지로 돌아와</strong> ②번을 눌러야 그룹에 들어갑니다.</p>
  <a class="button line" id="install" href="${INSTALL_URL}">① 앱 설치하기</a>
  <a class="button" id="open" href="${APP_SCHEME}://join?code=${code}">② 그룹에 참여하기</a>
  <div class="code" aria-label="초대 코드">${pretty}</div>
  <small>②번이 안 되면 앱의 그룹 탭 → “코드로 참여”에 이 코드를 넣어 주세요.</small>
</main>
<script>
  if (/Android/i.test(navigator.userAgent)) document.getElementById('open').href = ${JSON.stringify(intentLink)};
  // 아이패드는 Mac 으로 자기를 소개하기도 해서 터치 여부로 가린다.
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) document.getElementById('install').href = ${JSON.stringify(IOS_INSTALL_URL)};
</script>
</body>
</html>`
}

export function registerInviteRoutes(app: App) {
  app.get('/join/:code', (c) => {
    const code = normalizeInviteCode(c.req.param('code'))
    // 코드 글자만 통과시킨다(페이지에 그대로 넣기 때문).
    if (!/^[A-Z0-9]{6,12}$/.test(code)) return c.text('초대 링크가 올바르지 않습니다.', 404)
    return c.html(invitePage(code), 200, {
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
    })
  })
}
