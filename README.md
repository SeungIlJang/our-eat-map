# 모두의 먹지도

밖에서 먹은 것을 기록하고, 어디를 몇 번 갔는지 랭킹과 지도로 보여 주는 앱.

- `app/` — Ionic Vue 8 + Capacitor 8 + Pinia (Android 우선)
- `worker/` — Cloudflare Worker(Hono) + D1, 자체 JWT, 구글·카카오 소셜 로그인

## 로컬 실행

```
cd worker
npm install
cp .dev.vars.example .dev.vars     # APP_ENV=local 이면 개발용 로그인이 열린다
npm run db:local                   # 로컬 D1 에 마이그레이션 적용
npm run dev                        # http://localhost:8787

cd ../app
npm install
npm run dev                        # http://localhost:5173 → "개발용 로그인"
```

검사: 각 폴더에서 `npm run check`, `npm test`.

## Node 버전

- 이 저장소는 Node 20 에서 돌아가도록 `wrangler` 를 4.80.0 으로 고정했다(`compatibility_date` 도 그에 맞춰 2026-04-01).
- Capacitor 8 CLI(`npx cap ...`, Android 빌드)는 Node 22 이상이 필요하다. Node 22 를 설치하면 wrangler 도 최신으로 올릴 수 있다.

## 장소 데이터 원칙

카카오 운영정책상 로컬 API 검색 결과의 이름·주소·좌표는 저장할 수 없다(place id, place_url 만 가능).

- 카카오 결과는 화면에 보여 주기만 하고 서버에 캐시하지 않는다.
- 같은 가게가 공공데이터(소상공인 상가정보)에 있으면 그 이름·주소·좌표를 저장한다.
- 카카오에서만 찾은 곳은 place id·링크, 사용자가 확인한 이름, 기록할 때의 기기 위치만 저장한다.
- 카카오 결과와 공공데이터를 짝짓는 규칙(이름 유사도 + 거리)은 실제 데이터로 잰다: `cd worker && node --import tsx scripts/match-lab.mjs verbose` (5개 지역 기준 약 74%).
- 짝이 없고 그 자리에서 기록하지도 않았으면, 지도에 핀이 생기도록 검색 결과의 가게 좌표를 저장한다(2026-12-10 변경. 위 정책의 제한을 알고 정한 예외다. 주소는 여전히 저장하지 않는다).
- 그래도 위치 없이 기록된 곳은 지도 탭에서 사용자가 직접 위치를 지정할 수 있다(사용자가 찍은 좌표는 저장해도 된다).
- 규칙은 `worker/src/lib/places.ts`, `worker/src/routes/eats.ts`, `app/src/lib/places.ts` 에 있다.

## 데이터 저장

- 원본은 서버의 Cloudflare D1(SQLite)이다. 테이블은 `worker/migrations` 에 있다.
- 기기에는 사본과 아직 못 올린 변경(outbox)을 둔다. 안드로이드 앱은 폰 안의 SQLite 파일(`@capacitor-community/sqlite`, 계정마다 `oem_<사용자번호>`)에, PC 브라우저(개발용)는 localStorage 에 둔다.
- 폰 쪽 테이블과 읽기·쓰기는 `app/src/lib/deviceSql.ts`, 어느 저장소를 쓸지는 `app/src/services/deviceStore.ts`.
- 폰 쪽 SQL 은 PC 의 실제 SQLite 로 테스트한다: Node 22 에서 `npm run test:sqlite` (Node 20 에서는 건너뛴다).

## 그룹

- 모든 기록은 그룹 하나에 속한다. 혼자 쓰는 것도 구성원이 한 명인 그룹이고(가입하면 자동으로 하나 생긴다), 초대하면 그대로 함께 쓰는 그룹이 된다.
- 앱의 "전체" 보기는 내가 속한 모든 그룹의 기록을 합친 것이다. 같이 먹은 사람은 따로 구분하지 않는다.
- 그룹 구성원이면 누구나 그 그룹의 기록을 남기고 고칠 수 있다. 나가도 기록은 그룹에 남고, 마지막 한 명이 나가면 그룹과 기록이 지워진다.
- 초대는 링크(`/join/코드`) 또는 8자 코드. 앱에서 보내는 링크는 Worker 의 `/join/코드` 페이지로 가고, 그 페이지가 앱을 연다(`worker/src/routes/invite.ts`). 따로 웹을 배포했으면 `VITE_INVITE_BASE_URL` 로 바꿀 수 있다.
- 두 계정 흐름 확인: `cd worker && node scripts/e2e-groups.mjs` (로컬 Worker 가 켜져 있어야 한다).

## 먹자 목록

- **담에먹자**: "다음에 이거 먹자" 하고 말만 하고 잊는 것을 적어 둔다. 먹을 것 이름만 적으면 되고, 먹으면 "먹었어요"를 누른다.
- **시즌먹자**: "이때는 이거 꼭 먹어야 해". 먹는 달을 골라 두면 그 철에 목록 맨 위와 홈에 뜬다. 해마다 돌아오며, "먹었어요"는 그 철에만 유효하다.
- **시즌 알림**: 철이 시작하는 달 1일 오전 10시에 폰 알림이 온다(같은 달에 시작하는 것은 하나로 묶는다). 서버가 보내는 것이 아니라 폰에 예약해 두는 알림이라 인터넷이 없어도 오고, 목록이 바뀔 때마다 다시 예약한다. 처음 시즌먹자를 올릴 때 설명 후에 권한을 묻고, 설정에서 끌 수 있다. 플러그인은 `@capacitor/local-notifications`.
- 둘 다 그룹의 목록이다(구성원이면 누구나 올리고 고치고 지운다). 장소는 적은 글자 그대로 두고 지도 장소와 연결하지 않는다.
- 기록과 같은 방식으로 기기에 먼저 저장하고 서버로 올린다(오프라인에서 올려도 연결되면 올라간다).

## 가게 메뉴 (메뉴판 사진 읽기)

- 기록 화면의 "메뉴판 사진으로 읽기"로 사진을 고르면, 서버가 Cloudflare Workers AI 로 메뉴 이름만 읽어 **그 가게의 메뉴**(`place_menus`)로 등록한다. 사진은 저장하지 않는다.
- 메뉴가 등록된 가게는 기록 화면에 "메뉴 선택" 버튼이 생기고, 눌러서 먹은 메뉴를 고른다. 장소처럼 가게 메뉴도 모든 사용자가 함께 쓴다.
- 처음 기록하는 가게(아직 서버에 없는 곳)는 읽은 메뉴를 기록 저장에 실어 보내(`place.menuBoard`) 그때 등록한다.
- 무료로 쓴다: Workers AI 무료 한도는 **계정 전체** 하루 10,000 뉴런(UTC 자정 초기화)이고 house-item 과 나눠 쓴다. 실측으로 메뉴판 한 장에 약 46 뉴런. 한도는 `worker/src/lib/menuBoard.ts` 의 `MENU_LIMITS`(사용자당 하루 5회, 전체 하루 15회)에 있다.
- 키는 없다. `wrangler.jsonc` 의 `ai` 바인딩으로 켠다. 로컬 `wrangler dev` 에서도 실제 Workers AI 를 부르므로 Cloudflare 로그인이 필요하고 사용량이 든다.
- 규칙은 `worker/src/routes/menus.ts`, `worker/src/lib/menuBoard.ts`, `app/src/services/placeMenus.ts` 에 있다.

## 카드 기록 올리기

- 그룹 탭의 그룹마다 있는 "카드기록업로드"로 카드사(통장) 이용내역 파일(.xlsx .xls .csv)을 올리면, 식당·카페·편의점을 찾아 그 그룹의 기록으로 넣는다. 날짜와 가게만 들어가고 메뉴·별점은 나중에 채운다.
- **파일은 기기 안에서만 읽는다.** 서버로 가는 것은 가게 이름(검색어)과 기준 동네 좌표, 포맷을 등록할 때의 카드사 이름·열 제목뿐이다. 금액·카드번호는 보내지도 저장하지도 않는다. 암호가 걸린 파일은 읽지 못한다.
- **카드사 포맷**(`card_formats`): 카드사마다 파일 모양이 달라, 어느 열이 날짜·시각·가맹점·금액인지를 사용자가 자기 파일로 한 번 등록한다. 등록하면 모든 사용자의 카드사 목록에 나오고, 파일을 고르면 맞는 포맷을 자동으로 찾는다. 등록한 사람만 지울 수 있다.
- **올리자마자 넣지 않는다.** 같은 이름의 가게가 여러 곳이고 식당이 아닌 결제가 섞여 있어, 찾은 가게를 보여 주고 고른 것만 넣는다. 판정은 바로 넣기(근처에 한 곳·전국에 한 곳) / 확인 필요(여러 곳·먼 곳·이름이 조금 다름) / 넣지 않음(입금·취소, 배달, 사람 이름, 식당 아닌 결제, 못 찾음).
- **기준 동네**: 그 근처 20km 에서 먼저 찾는다. 동네에서 30km 넘게 떨어진 "전국에 한 곳뿐인 가게"가 있는 날(앞뒤 하루 포함)은 여행 중으로 보고 그날의 내역은 여행지 근처에서 찾는다.
- 기록 id 는 내역 한 줄(날짜·시각, 금액, 찍힌 이름)에서 만든 고정 값이라 같은 파일을 다시 올려도 두 번 들어가지 않는다.
- 통장 내역 408건으로 맞춰 본 결과: 바로 넣기 117, 확인 필요 111, 넣지 않음 180. 실제 카드사 파일로는 아직 확인하지 못했다(포맷 등록으로 대응).
- 서버는 가게 하나에 카카오 검색을 2번(근처 + 전국) 하고, 한 요청에 15곳까지 받는다(Workers 무료 요금제의 요청당 외부 호출 50번 제한). 결과는 저장·캐시하지 않는다.
- 엑셀 읽기는 SheetJS(`xlsx` 0.20.3, 공식 배포처 cdn.sheetjs.com 의 tarball)를 쓰고, 이 기능을 열 때만 내려받는다. npm 레지스트리의 `xlsx` 는 옛 버전(0.18.5)이라 쓰지 않는다.
- 규칙은 `app/src/lib/cardImport.ts`(분류·판정), `app/src/services/cardImport.ts`(파일 읽기), `app/src/components/CardImportSheet.vue`, `worker/src/routes/cardImport.ts` 에 있다.

## 키와 시크릿

코드에 넣지 않는다. 로컬은 `worker/.dev.vars` 와 `app/.env`, 운영은 `npx wrangler secret put <이름>`.

| 이름 | 위치 | 용도 |
|---|---|---|
| `JWT_SECRET_KEY` | Worker secret | 로그인 토큰 서명 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Worker secret | 구글 로그인 |
| `KAKAO_REST_API_KEY`, `KAKAO_CLIENT_SECRET` | Worker secret | 카카오 로그인 + 카카오 로컬 검색 |
| `PUBLIC_DATA_SERVICE_KEY` | Worker secret | 공공데이터 상가정보 |
| `VITE_API_BASE_URL` | `app/.env` | Worker 주소(`.../api/v1`) |
| `VITE_NAVER_CLIENT_ID` | `app/.env` | 네이버 지도 키 ID |
| `VITE_INVITE_BASE_URL` | `app/.env` | 초대 링크에 쓸 웹 주소(배포 후) |

## 앱 아이콘

- 원본 그림은 `app/scripts/make-icons.mjs` 안의 SVG 다. 고친 뒤 `cd app && node scripts/make-icons.mjs` 로 다시 뽑는다.
- `app/assets/` 의 `icon-only.png`, `icon-foreground.png`, `icon-background.png`(각 1024)가 안드로이드 아이콘의 재료다.
  `android/` 를 만든 뒤 `npx @capacitor/assets generate --android` 로 크기별 파일을 만든다.
- `app/assets/play-store-512.png` 는 Play Console 에 올리는 512 아이콘이다.

## OTA (화면 묶음 무선 업데이트)

스토어를 거치지 않고 앱 화면(HTML·JS·CSS)만 새로 내보낸다. 플러그인은 `@capgo/capacitor-updater` 8.x 를 수동 모드로 쓰고,
묶음은 우리 Worker 의 `/ota/` 에서 받는다. Capgo 클라우드는 쓰지 않고 기기 통계도 보내지 않는다.

- 내보내기: `cd app && node scripts/publish-ota.mjs` → `cd ../worker && npm run deploy`
- 폰은 앱을 켜거나 앱으로 돌아올 때 `/ota/latest.json` 을 보고, 자기 묶음보다 새것이면 받아 둔다(sha256 확인).
  받은 묶음은 앱이 뒤로 가거나 다시 켜질 때 적용된다. 새 묶음이 10초 안에 뜨지 못하면 이전 묶음으로 되돌아간다.
- 설정 화면의 "버전"에 지금 돌고 있는 묶음의 빌드 시각(UTC)이 나온다.
- OTA 로 못 보내는 것: 새 플러그인, 권한, 아이콘 등 네이티브 변경. AAB 를 새로 올린다.
  새 화면 묶음이 새 네이티브를 요구하면 `--min-native=<versionCode>` 로 예전 설치본이 받지 않게 한다.
- `worker/public/ota/` 는 git 에 올리지 않는다. 다른 PC 에서 서버를 배포하면 묶음이 빠지므로 그 PC 에서 먼저 묶음을 만든다.
- OTA 는 이 플러그인이 들어간 AAB 를 설치한 폰부터 동작한다.
