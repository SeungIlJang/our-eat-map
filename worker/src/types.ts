import type { Hono } from 'hono'

export type Bindings = {
  DB: D1Database
  ASSETS: Fetcher // public/ 의 정적 파일(OTA 묶음)
  AI?: Ai // 메뉴판 사진 읽기(Workers AI). 없으면 그 기능만 빠진다.
  JWT_SECRET_KEY: string
  APP_ENV: string // 'local' 일 때만 개발용 로그인이 열린다.
  CORS_ORIGINS: string
  // 소셜 로그인. 값은 wrangler secret 으로 주입한다.
  GOOGLE_CLIENT_ID: string
  GOOGLE_CLIENT_SECRET: string
  KAKAO_REST_API_KEY: string // 로그인 + 카카오 로컬 검색
  KAKAO_CLIENT_SECRET: string
  // Apple 로그인(아이폰 앱). APPLE_CLIENT_ID 는 앱의 Bundle ID(공개 값, wrangler vars).
  // 나머지 셋은 계정 삭제 때 Apple 쪽 연결을 끊는 데 쓴다(wrangler secret). 없으면 그 단계만 건너뛴다.
  APPLE_CLIENT_ID?: string
  APPLE_TEAM_ID?: string
  APPLE_KEY_ID?: string
  APPLE_PRIVATE_KEY?: string // .p8 파일 내용
  FCM_SERVICE_ACCOUNT?: string // 푸시 알림(Firebase 서비스 계정 JSON). 없으면 푸시만 빠진다.
  PUBLIC_DATA_SERVICE_KEY?: string // 공공데이터 상가정보. 없으면 그 원본만 빠진다.
  APP_REDIRECT_URI: string // com.oureatmap.app://auth
  WEB_REDIRECT_URIS?: string
  CONTACT_EMAIL?: string // 개인정보처리방침·삭제 안내에 보이는 문의 메일
}
export type Variables = { userId: number }
export type Row = Record<string, any>
export type AppEnv = { Bindings: Bindings; Variables: Variables }
export type App = Hono<AppEnv>
