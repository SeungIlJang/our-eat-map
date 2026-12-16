// 스토어 등록에 필요한 공개 문서. 로그인 없이 열린다.
//   GET /privacy            개인정보처리방침
//   GET /account-deletion   계정·데이터 삭제 안내
//   GET /support            고객 지원(App Store 의 지원 URL)
// 문의 메일은 wrangler vars 의 CONTACT_EMAIL 에서 읽는다.
import type { App } from '../types.ts'

const EFFECTIVE_DATE = '2026년 12월 11일'
const APP_NAME = '모두의 먹지도'

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)

const page = (title: string, body: string) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title} · ${APP_NAME}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif; line-height: 1.7; background: #faf7f4; color: #2b2622; }
  main { max-width: 720px; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { font-size: 1.6rem; margin: 0 0 4px; }
  h2 { font-size: 1.15rem; margin: 32px 0 8px; color: #a8360a; }
  p, li { font-size: 0.98rem; }
  ul { padding-left: 1.2em; }
  .meta { color: #6b6560; font-size: 0.9rem; }
  table { border-collapse: collapse; width: 100%; font-size: 0.93rem; }
  th, td { border: 1px solid #ece7e2; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #fff1e8; }
  a { color: #d9480f; }
  @media (prefers-color-scheme: dark) {
    body { background: #1c1917; color: #f1ece7; }
    h2 { color: #ffb38a; }
    th { background: #3a2416; }
    th, td { border-color: #3d3631; }
    .meta { color: #a8a19b; }
    a { color: #ff8a4c; }
  }
</style>
</head>
<body><main>
${body}
</main></body>
</html>`

const contactLine = (email: string) => email
  ? `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>`
  : '앱 스토어의 개발자 연락처'

const privacy = (email: string) => page('개인정보처리방침', `
<h1>${APP_NAME} 개인정보처리방침</h1>
<p class="meta">시행일: ${EFFECTIVE_DATE}</p>
<p>${APP_NAME}(이하 "앱")는 먹은 곳과 메뉴를 기록하고, 초대한 사람들과 그룹으로 함께 보는 앱입니다. 이 문서는 앱이 어떤 정보를 왜 다루는지 설명합니다.</p>

<h2>1. 수집하는 정보</h2>
<table>
<tr><th>구분</th><th>항목</th><th>쓰는 곳</th></tr>
<tr><td>구글 로그인</td><td>이름, 이메일 주소, 프로필 사진 주소, 구글 계정 식별 번호</td><td>계정 만들기와 로그인, 그룹 구성원 표시</td></tr>
<tr><td>카카오 로그인</td><td>닉네임, 프로필 사진 주소, 카카오 계정 식별 번호</td><td>계정 만들기와 로그인, 그룹 구성원 표시</td></tr>
<tr><td>Apple 로그인 (아이폰 앱)</td><td>Apple 계정 식별 번호, 이메일 주소(“이메일 가리기”를 고르면 Apple 이 만든 전달용 주소), 처음 로그인할 때 받은 이름</td><td>계정 만들기와 로그인, 그룹 구성원 표시</td></tr>
<tr><td>직접 남긴 기록</td><td>먹은 곳, 먹은 날짜와 시간, 메뉴, 별점, 메모</td><td>기록 보기, 통계, 그룹 공유</td></tr>
<tr><td>직접 등록한 장소</td><td>장소 이름, 종류, 지도에서의 자리(좌표), 주소</td><td>지도 표시, 다시 기록하기</td></tr>
<tr><td>그룹</td><td>그룹 이름, 구성원, 초대 코드, 내가 정한 그룹 순서·숨김·추천 설정</td><td>그룹 공유</td></tr>
<tr><td>알림</td><td>그룹 소식 알림을 켠 기기의 푸시 토큰(기기 주소). 알림을 끄거나 로그아웃하면 지움</td><td>같은 그룹 사람이 먹자에 올렸을 때 알림, 시즌 알림</td></tr>
<tr><td>먹자 목록</td><td>먹을 것, 장소 이름, 메모, 먹는 달, 먹은 날</td><td>그룹 공유, 시즌 알림</td></tr>
</table>
<p>비밀번호는 받지 않습니다. 로그인은 구글, 카카오, Apple 이 처리하고, 앱은 위 표의 항목만 전달받습니다.</p>

<h2>2. 위치 정보</h2>
<ul>
<li>위치 권한은 선택입니다. 허용하지 않아도 모든 기능을 쓸 수 있습니다.</li>
<li>기록할 때 주변 장소를 찾기 위해 현재 위치를 서버로 보냅니다. 이 위치는 검색에만 쓰고 저장하지 않습니다.</li>
<li>새 장소를 직접 등록할 때 "지금 있는 곳"을 고르면 그 좌표가 장소의 자리로 저장됩니다.</li>
<li>이동 경로는 저장하지 않습니다. 앱을 쓰지 않는 동안에는 위치를 수집하지 않습니다.</li>
</ul>

<h2>3. 기기에만 저장되는 정보</h2>
<ul>
<li>인터넷이 없어도 쓸 수 있도록 기록과 먹자 목록의 사본, 로그인 상태를 기기에 저장합니다.</li>
<li>시즌 알림은 기기 안에서 예약됩니다. 알림을 보내기 위해 서버로 전송하는 정보는 없습니다.</li>
</ul>

<h2>4. 다른 사람에게 보이는 정보</h2>
<ul>
<li>같은 그룹의 구성원은 그 그룹에 남긴 기록과 먹자 목록, 구성원의 이름과 프로필 사진을 볼 수 있습니다.</li>
<li>직접 등록한 장소는 등록한 사람과 같은 그룹 구성원에게만 보입니다.</li>
<li>메뉴판 사진에서 읽어 가게에 등록한 메뉴 이름은 그 가게를 기록하는 다른 이용자에게도 보입니다. 누가 등록했는지는 보이지 않습니다.</li>
<li>그룹 밖의 사람에게는 공개되지 않습니다. 광고나 판매 목적으로 정보를 제공하지 않습니다.</li>
</ul>

<h2>5. 외부 서비스</h2>
<table>
<tr><th>서비스</th><th>전달되는 정보</th><th>목적</th></tr>
<tr><td>Cloudflare (미국 등 해외 서버)</td><td>1번 표의 모든 항목, 접속 기록(IP 주소, 요청 시각)</td><td>서버와 데이터베이스 운영. 계정 삭제 때까지 보관</td></tr>
<tr><td>구글, 카카오, Apple</td><td>로그인 요청. Apple 로 로그인한 계정을 삭제하면 Apple 에 연결 해제를 요청합니다.</td><td>소셜 로그인</td></tr>
<tr><td>카카오 로컬, 공공데이터포털</td><td>검색어, 검색 기준 좌표 (누구의 요청인지는 전달하지 않음)</td><td>주변 장소 검색, 카드 기록 올리기에서 내역의 가게 이름으로 가게 찾기</td></tr>
<tr><td>Open-Meteo (날씨, CC BY 4.0)</td><td>기록한 가게의 위치를 약 10km 단위로 뭉갠 좌표와 날짜 (누구의 요청인지는 전달하지 않음)</td><td>기록한 날의 날씨를 찾아 “오늘의 추천”에 사용. 서버에 저장하지 않음</td></tr>
<tr><td>Google Firebase Cloud Messaging</td><td>그룹 소식 알림을 켠 기기의 푸시 토큰, 알림 문구(그룹 이름, 올린 사람 이름, 먹자 제목·장소 이름, 시즌먹자 이름)</td><td>폰에 알림 전달</td></tr>
<tr><td>Cloudflare Workers AI</td><td>메뉴판·영수증 읽기를 쓸 때 고른 사진 (누구의 요청인지는 전달하지 않음)</td><td>사진에서 메뉴 이름 읽기. 사진은 읽는 데만 쓰고 저장하지 않음</td></tr>
<tr><td>네이버 지도</td><td>지도를 볼 때 기기에서 네이버로 직접 전달되는 접속 정보와 보고 있는 지도 영역</td><td>지도 표시</td></tr>
</table>
<p>카드 기록 올리기: 카드사 이용내역 파일은 기기 안에서만 읽습니다. 서버에는 가게를 찾기 위한 가게 이름과 기준 동네의 위치만 전달되고, 금액·카드번호·승인번호는 전달하거나 저장하지 않습니다. 파일의 어느 열이 날짜·가게 이름인지 정한 내용은 기기에만 기억됩니다.</p>
<p>오늘의 추천: 요일·횟수·날씨에 따른 추천은 기기에 받아 둔 기록으로 기기 안에서 계산합니다. 날씨를 찾을 때 지금 있는 위치는 쓰지 않고, 기록한 가게의 뭉갠 좌표만 씁니다.</p>
<p>앱은 광고 도구와 이용 분석 도구를 쓰지 않습니다.</p>

<h2>6. 보관 기간과 삭제</h2>
<ul>
<li>정보는 계정을 삭제할 때까지 보관합니다.</li>
<li>기록을 삭제하면 화면에서 바로 사라집니다. 다른 기기와 맞추기 위해 서버에는 삭제 표시가 된 채 남아 있다가 계정을 삭제할 때 완전히 지워집니다.</li>
<li>계정을 삭제하면 계정 정보, 로그인 연결, 내가 남긴 기록, 그룹 구성원 정보가 바로 지워집니다. 나만 있던 그룹은 그룹째 지워집니다.</li>
<li>다른 구성원이 남아 있는 그룹의 먹자 목록에 올린 항목과, 다른 구성원의 기록이 남아 있는 직접 등록 장소는 누가 올렸는지에 대한 연결만 끊고 그룹에 남깁니다.</li>
<li>삭제 방법은 <a href="/account-deletion">계정·데이터 삭제 안내</a>에 있습니다.</li>
</ul>

<h2>7. 이용자의 권리</h2>
<p>앱 안에서 내 기록을 보고, 고치고, 지울 수 있습니다. 설정에서 계정을 삭제할 수 있습니다. 내 정보의 열람, 정정, 삭제를 따로 요청하려면 아래 연락처로 알려 주세요.</p>

<h2>8. 어린이</h2>
<p>앱은 만 14세 미만 어린이를 대상으로 하지 않으며, 만 14세 미만의 정보를 알면서 수집하지 않습니다.</p>

<h2>9. 안전하게 다루기</h2>
<p>앱과 서버 사이의 통신은 모두 암호화(HTTPS)됩니다. 서버의 키와 비밀 값은 코드와 분리해 보관합니다.</p>

<h2>10. 방침이 바뀌면</h2>
<p>내용이 바뀌면 이 페이지에 새 시행일과 함께 올립니다.</p>

<h2>11. 문의</h2>
<p>개인정보 문의: ${contactLine(email)}</p>
`)

const deletion = (email: string) => page('계정·데이터 삭제 안내', `
<h1>${APP_NAME} 계정·데이터 삭제 안내</h1>
<p class="meta">시행일: ${EFFECTIVE_DATE}</p>

<h2>앱에서 삭제하기</h2>
<ol>
<li>${APP_NAME} 앱을 엽니다.</li>
<li>설정으로 갑니다.</li>
<li>"계정 삭제"를 누르고 확인합니다.</li>
</ol>
<p>삭제는 바로 처리되며 되돌릴 수 없습니다.</p>

<h2>앱을 쓸 수 없을 때</h2>
<p>${contactLine(email)}(으)로 로그인에 쓴 서비스(구글, 카카오 또는 Apple)와 앱에 표시된 이름을 알려 주세요. 본인 확인 뒤 30일 안에 삭제합니다.</p>

<h2>지워지는 것</h2>
<ul>
<li>계정 정보(이름, 이메일 주소, 프로필 사진 주소)와 로그인 연결</li>
<li>내가 남긴 모든 기록(먹은 곳, 메뉴, 별점, 메모)</li>
<li>그룹 구성원 정보. 나만 있던 그룹은 그룹과 그 먹자 목록까지 지워집니다.</li>
<li>내가 직접 등록한 장소 중 다른 사람의 기록이 없는 것</li>
</ul>

<h2>남는 것</h2>
<ul>
<li>다른 구성원이 남아 있는 그룹의 먹자 목록에 내가 올린 항목. 누가 올렸는지에 대한 연결은 끊깁니다.</li>
<li>내가 직접 등록한 장소 중 다른 구성원의 기록이 남아 있는 것. 누가 등록했는지에 대한 연결은 끊깁니다.</li>
</ul>

<h2>계정은 두고 일부만 지우기</h2>
<p>기록과 먹자 목록은 앱에서 하나씩 지울 수 있습니다. 그룹에서 나가도 그 그룹에 남긴 기록은 그룹에 남습니다. 지우려면 나가기 전에 기록을 지우거나 계정을 삭제하세요.</p>

<p><a href="/privacy">개인정보처리방침 보기</a></p>
`)

const support = (email: string) => page('고객 지원', `
<h1>${APP_NAME} 고객 지원</h1>
<p>${APP_NAME}는 밖에서 먹은 곳과 메뉴를 기록하고, 초대한 사람들과 그룹으로 함께 보는 앱입니다.</p>

<h2>문의</h2>
<p>쓰다가 막히는 점, 오류, 바라는 점은 ${contactLine(email)}(으)로 알려 주세요. 쓰는 기기(아이폰·안드로이드)와 앱의 설정 화면에 보이는 버전을 함께 적어 주시면 더 빨리 도울 수 있습니다.</p>

<h2>자주 묻는 것</h2>
<ul>
<li><strong>로그인</strong>: 구글, 카카오, Apple(아이폰) 가운데 하나로 로그인합니다. 지난번과 다른 방식으로 로그인하면 다른 계정이 될 수 있으니, 로그인 화면에 “최근 사용”으로 표시된 방식을 써 주세요.</li>
<li><strong>그룹에 초대하기</strong>: 그룹 탭에서 초대 링크나 초대 코드를 보냅니다. 받은 사람은 앱을 설치한 뒤 링크의 “그룹에 참여하기”를 누르거나, 그룹 탭의 “코드로 참여”에 코드를 넣습니다.</li>
<li><strong>위치</strong>: 위치 권한은 선택입니다. 허용하지 않아도 검색과 직접 입력으로 기록할 수 있습니다.</li>
<li><strong>인터넷이 없을 때</strong>: 기록은 기기에 먼저 저장되고, 연결되면 서버로 올라갑니다.</li>
<li><strong>계정과 데이터 삭제</strong>: 설정 → “계정 삭제”. 자세한 내용은 <a href="/account-deletion">계정·데이터 삭제 안내</a>에 있습니다.</li>
</ul>

<p><a href="/privacy">개인정보처리방침 보기</a></p>
`)

export function registerLegalRoutes(app: App) {
  app.get('/support', (c) => c.html(support(c.env.CONTACT_EMAIL ?? '')))
  app.get('/privacy', (c) => c.html(privacy(c.env.CONTACT_EMAIL ?? '')))
  app.get('/account-deletion', (c) => c.html(deletion(c.env.CONTACT_EMAIL ?? '')))
}
