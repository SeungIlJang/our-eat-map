# 모두의 먹지도 — iOS App Store 첫 출시

## 식별 값

- 작업 폴더: `our-eat-map-ios-store` (git worktree), 브랜치 `release/ios-appstore-20261211`, 기준 `main` `0872d35`.
- Bundle ID `com.oureatmap.app`, 버전/빌드 `1.0 (1)`, 최소 iOS 15, 아이폰 전용(세로).
- Apple 팀 `QNURT5NDS4` (다른 앱과 같은 팀).
- App Store Connect 앱 ID **6845892144**, SKU `com.oureatmap.app.ios`, 기본 언어 한국어, 이름 **모두의 먹지도**, 부제 **우리끼리 끼리끼리 먹자맵**. 상태: iOS 1.0 제출 준비 중. (2026-12-11 소유자가 등록했다고 알려 준 값. 이 작업에서 App Store Connect 를 직접 열어 확인하지는 않았다.)
- 스토어 기록: https://appstoreconnect.apple.com/apps/6845892144/distribution
- 스토어 문구 초안: [APP_STORE_LISTING.md](APP_STORE_LISTING.md)

## 2026-12-11 한 일

### 앱 (app/)

- Capacitor iOS 8.6.3 프로젝트 추가(`app/ios`, Swift Package Manager. CocoaPods 는 쓰지 않는다).
- **Apple 로그인 추가**(아이폰 앱에서만 보인다). 심사 지침 4.8: 구글·카카오 로그인을 쓰는 앱은 Apple 로그인 같은 선택지를 함께 줘야 한다. `src/services/appleAuth.ts`, 플러그인 `@capacitor-community/apple-sign-in` 7.1.0.
  - 이 플러그인은 Capacitor 7 용으로 표시돼 있어 `cap sync` 가 경고를 낸다. Package.swift 는 capacitor-swift-pm 8 을 받게 돼 있고 시뮬레이터 빌드는 성공했다. 실제 로그인은 서명된 빌드로 실기기에서 확인해야 한다.
- 아이폰 앱은 OTA 를 쓰지 않는다(`src/services/liveUpdate.ts` 는 안드로이드에서만 동작, `capacitor.config.ts` 의 `ios.includePlugins` 에서 업데이트 플러그인 제외). OTA 묶음은 main 에서 안드로이드 versionCode 기준으로 내보내므로, 아이폰이 받으면 Apple 로그인이 빠진 화면으로 바뀔 수 있다.
- 로그인 화면 위쪽에 상태 표시줄만큼 여백, 알림 권한 안내 문구와 로그인 진단 머리말을 아이폰에 맞게.
- `scripts/make-ios-assets.mjs`: 투명 없는 1024 아이콘과 시작 화면. `scripts/ios-store-preflight.py`: 서명 전 확인(share-toilet 과 같은 파일).

### 네이티브 설정 (app/ios/App/App)

- `Info.plist`: 위치 사용 문구(사용 중에만), 카메라 사용 문구(메뉴판·영수증 사진에서 "사진 찍기"를 누를 때), URL 스킴 `com.oureatmap.app`(로그인 복귀·초대 링크), `ITSAppUsesNonExemptEncryption = false`, 세로 고정, 개발 지역 ko.
- `Info.plist` ATS 예외: `map.naver.com`, `map.naver.net`, `map.pstatic.net` 만 http 허용. 네이버 지도 스크립트가 `capacitor://` 화면에서 인증·타일을 http 로 부르기 때문이다(share-toilet iOS 에서 확인한 내용을 그대로 적용했고, 2026-12-15 실기기에서 지도가 뜨는 것을 확인했다).
- `App.entitlements`: Sign in with Apple.
- `PrivacyInfo.xcprivacy`: 추적 없음. 수집 항목 이름·이메일·사용자 ID·정확한 위치·기타 사용자 콘텐츠(모두 앱 기능, 신원에 연결).
- `ios/ExportOptions-AppStore.plist`: App Store Connect 업로드용.

### 서버 (worker/) — **2026-12-11 운영 배포 완료** (버전 5788082e)

- `POST /api/v1/auth/apple`: 앱이 보낸 identityToken 의 서명·발급자·대상(Bundle ID)·만료·nonce 를 확인한다(`src/lib/apple.ts`, 테스트 `tests/apple.test.mjs`).
- 계정 삭제 때 Apple 연결 끊기(심사 지침 5.1.1(v)): 로그인 때 refresh token 을 받아 두고(`0012_apple_refresh_token.sql`) 삭제할 때 revoke. Apple 키 세 개가 없으면 이 단계만 건너뛴다.
- `CORS_ORIGINS` 에 `capacitor://localhost` 추가(아이폰 WebView 의 출처). 배포 뒤 운영 서버가 이 출처를 허용하는 것을 확인했다.
- `GET /support` 고객 지원 페이지(App Store 지원 URL), 개인정보처리방침에 Apple 로그인 항목 추가(시행일 2026-12-11), 초대 페이지의 "앱 설치하기"가 아이폰에서는 App Store 로.

### 확인한 것

- worker: `npm run check` 통과, `npm test` 48/48.
- app: `npm run check` 통과, `npm test` 78/78, `npm run build` 성공.
- iOS 시뮬레이터(iPhone 17 Pro, iOS 18.7) Debug 빌드 성공(서명 없이). 앱이 켜지고 로그인 화면에 Apple·카카오·Google 버튼이 차례로 나온다. Google 버튼을 누르면 Safari 창이 서버의 로그인 시작 주소로 열린다.
- 시뮬레이터에서 한글이 `?` 로 보이는 것은 이 Mac 의 시뮬레이터 문제다(share-toilet 기록과 같다). 그래서 시뮬레이터 화면으로는 문구와 스토어 스크린샷을 확인할 수 없다.

### 실기기 확인 (2026-12-15, iPhone 14 · iOS 27.2.1, main 86022f9 기준 Debug 빌드)

Xcode 자동 서명으로 설치해 사용자가 직접 눌러 보고 모두 정상이라고 알려 줬다.

- 첫 화면(로고 위치, Apple·카카오·Google 순서, 진단 상자 숨김), Apple 로그인 → 홈, 설정(이름, 체류 감지 문구 없음)
- 카카오·Google 로그인 뒤 앱으로 복귀, 지도, 위치 권한과 현재 위치
- 기록 올리기·"여기가 맞나요?"·재실행 뒤 유지, 시즌·식사 시간 알림, 메뉴판·영수증 사진 찍기/선택, 카드 기록 파일 올리기

### 아직 확인하지 못한 것

- 계정 삭제 때 Apple 연결 끊기(Apple 키 secret 이 없어 지금은 건너뛴다).
- 초대 링크가 아이폰에서 App Store 로 가는지(출시 뒤에만 확인 가능).

## 남은 일 (순서대로)

1. ~~서버 배포~~ **완료(2026-12-11)**
   - 마이그레이션 0012 적용, `wrangler deploy` 완료. `/support` 200, CORS `capacitor://localhost` 허용, `/api/v1/auth/apple` 응답 확인.
   - OTA 묶음은 운영 서버에 있던 `bundle-20261211043712.zip` 을 그대로 받아(sha256 일치) 함께 올렸다. 안드로이드 화면은 바뀌지 않았다.
   - Apple 키 secret(`APPLE_TEAM_ID`·`APPLE_KEY_ID`·`APPLE_PRIVATE_KEY`)은 아직 없다. 로그인은 되고, 계정 삭제 때 Apple 연결 끊기만 건너뛴다.
2. **Apple Developer**
   - ~~App ID 에 Sign in with Apple 켜기~~ Xcode 자동 서명이 켰다(2026-12-15, 개발 프로파일 `iOS Team Provisioning Profile: com.oureatmap.app`).
   - Keys 에서 Sign in with Apple 키(.p8) 만들기 → `npx wrangler secret put APPLE_TEAM_ID` / `APPLE_KEY_ID` / `APPLE_PRIVATE_KEY`. 없어도 로그인은 되지만 계정 삭제 때 Apple 연결이 남는다. **아직 없다.**
3. ~~네이버 클라우드~~ 실기기에서 지도가 뜨는 것을 확인했다.
4. ~~실기기 확인~~ **완료(2026-12-15)**.
5. ~~스크린샷~~ **완료(2026-12-15)**: 지금 ASC 의 필수 칸은 "Dynamic Island 지원 iPhone(중형)" 1206×2622 이다. 7장을 `app/assets/screenshots/ios-6.3/` 에 두었고 원본 1320×2868 은 `ios-6.9/` 에 있다. 로컬 Worker(dev-login)에 가상 데모 데이터를 넣고 iPhone 17 Pro Max 시뮬레이터에서 찍었다. 한글·이모지는 스크린샷용 앱 사본에만 Apple SD Gothic Neo·Apple Color Emoji 를 `@font-face` 로 넣어 해결했다(소스는 바꾸지 않음). ASC 웹은 파일을 스크립트로 넣을 수 없어 직접 끌어다 올렸다.
6. **App Store Connect** — 2026-12-15 입력·저장함
   - 버전 1.0: 프로모션 텍스트·설명·키워드·지원 URL·심사 메모(영문, Apple 로그인으로 들어오라고 안내), 빌드 1 선택, "로그인 필요" 해제, 승인 후 자동 출시.
   - 앱 정보: 카테고리 음식 및 음료 / 라이프스타일, 콘텐츠 권한 "타사 콘텐츠 있음(권한 있음)"(네이버 지도·장소 정보), 연령 등급 4+.
   - 앱 개인정보: 처리방침 URL, 이름·이메일·정확한 위치·기타 사용자 콘텐츠·사용자 ID(모두 앱 기능, 신원 연결, 추적 아님) **게시함**.
   - 가격 무료, 판매 지역 대한민국만, Apple Silicon Mac·Vision Pro 배포 끔(확인하지 않았으므로).
   - 저작권 `2026 모두의 시리즈`, 심사 연락처까지 입력했다.
   - **2026-12-15 심사 제출 → "심사 대기 중"**. 승인되면 자동 출시된다.
7. ~~아카이브 → 업로드~~ **완료(2026-12-15)**: `release/OurEatMap-1.0-1.xcarchive`(1.0 빌드 1, main 86022f9 + 카메라 문구 수정). 명령줄 `exportArchive` 는 `Failed to Use Accounts` 로 실패해 **Xcode Organizer → Distribute App** 으로 올렸다. TestFlight 에서 빌드 1 이 "제출 준비 완료"인 것을 확인했다.
   - 남은 것: 앱 버전 1.0 에서 빌드 1 선택 → 심사 제출(승인 후 자동 출시).
   - 다시 만들 때:
   ```
   cd app && npm run cap:sync:ios
   npm run ios:store:xcodebuild -- -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath ../release/OurEatMap-1.0-<빌드>.xcarchive -allowProvisioningUpdates archive
   ```
8. 출시 뒤: `worker/src/routes/invite.ts` 의 `IOS_INSTALL_URL` 이 실제로 열리는지 확인, 이 브랜치를 main 에 합치기.

## 정해야 할 것

- ~~로그인 진단 상자~~ **정리함**: 평소에는 숨기고, 로그인 화면에서 로그인이 실패했을 때만 보인다(직접 취소한 경우 제외). 기록 자체는 계속 남는다. 안드로이드에도 다음 빌드·OTA 부터 같이 적용된다.
- ~~설정의 "자동 체류 감지는 다음 단계에 추가됩니다" 문구~~ **뺌**.
- **Apple 로 처음 로그인한 사람의 이름**: Apple 은 이름을 첫 로그인 때 한 번만 준다. 받지 못하면 "사용자"로 저장되고, 앱에는 이름을 고치는 화면이 없다.
- **아이패드**: 1.0 은 아이폰 전용으로 했다. 나중에 아이패드를 추가할 수는 있지만, 한 번 지원하면 뺄 수 없다.

## 저장소·서버 상태

- iOS 변경은 main 에 합쳐졌다(`6f42c34`, `b951512`). 운영 서버는 main 으로 배포되어 아이폰용 변경을 담고 있다(2026-12-15 확인).
- 이 Mac 에서는 iOS 배포만 한다. 안드로이드 AAB·OTA 배포는 다른 PC 에서 한다.
