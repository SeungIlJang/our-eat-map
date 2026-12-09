// OTA(앱 화면 묶음 무선 업데이트) 판단 로직. 기기 기능을 쓰지 않아 테스트할 수 있다.
//
// 서버의 /ota/latest.json 형식
//   { "buildId": "20261209153012", "version": "0.1.0", "file": "bundle-20261209153012.zip", "checksum": "<sha256 hex>", "minNativeBuild": 1 }
// - buildId        빌드한 시각(UTC, yyyymmddHHMMSS). 글자 순서가 곧 시간 순서다.
// - version        화면에 보일 버전 이름(package.json 의 version)
// - minNativeBuild 이 묶음이 요구하는 설치본의 versionCode. 새 플러그인처럼 네이티브가 바뀌는 변경은
//                  스토어 업데이트가 필요하므로, 그보다 낮은 설치본은 이 묶음을 받지 않는다.

export interface LatestBundle {
  buildId: string
  /** 화면에 보일 버전 이름. 없으면 빈 글자 */
  version: string
  file: string
  checksum: string
  minNativeBuild: number
}

const BUILD_ID = /^\d{14}$/
const FILE = /^bundle-\d{14}\.zip$/
const SHA256 = /^[0-9a-f]{64}$/
const VERSION = /^[\w.+-]{1,20}$/

/** 서버 응답이 형식에 맞을 때만 돌려준다. 파일 이름에 경로가 섞인 응답은 버린다. */
export function parseLatest(value: unknown): LatestBundle | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  if (typeof v.buildId !== 'string' || !BUILD_ID.test(v.buildId)) return null
  if (typeof v.file !== 'string' || !FILE.test(v.file)) return null
  if (typeof v.checksum !== 'string' || !SHA256.test(v.checksum)) return null
  const min = Number(v.minNativeBuild ?? 1)
  if (!Number.isInteger(min) || min < 1) return null
  const version = typeof v.version === 'string' && VERSION.test(v.version) ? v.version : ''
  return { buildId: v.buildId, version, file: v.file, checksum: v.checksum, minNativeBuild: min }
}

export type UpdateDecision = 'update' | 'current' | 'needs-store' | 'failed-before'

/**
 * @param currentBuildId 지금 돌고 있는 화면 묶음의 buildId
 * @param nativeBuild    설치본의 versionCode
 * @param failedBuildIds 받아서 켰다가 되돌려진 묶음들. 같은 것을 다시 받지 않는다.
 */
export function decideUpdate(latest: LatestBundle, currentBuildId: string, nativeBuild: number, failedBuildIds: string[] = []): UpdateDecision {
  if (!BUILD_ID.test(currentBuildId) || latest.buildId <= currentBuildId) return 'current'
  if (!(nativeBuild >= latest.minNativeBuild)) return 'needs-store'
  if (failedBuildIds.includes(latest.buildId)) return 'failed-before'
  return 'update'
}

/**
 * 화면에 보일 빌드 시각. buildId 는 UTC 라서 기기의 시간대로 바꿔 보여 준다.
 * 20261209153012 → 한국에서 "12.10 00:30"
 * @param offsetMinutes 시간대(분). 생략하면 기기의 시간대. 테스트에서만 넘긴다.
 */
export function buildLabel(buildId: string, offsetMinutes?: number): string {
  const m = buildId.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/)
  if (!m) return buildId
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
  const offset = offsetMinutes ?? -new Date(utc).getTimezoneOffset()
  const d = new Date(utc + offset * 60_000)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(d.getUTCMonth() + 1)}.${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`
}

/** "0.1.0 (12.10 00:30)" */
export function versionLabel(version: string, buildId: string, offsetMinutes?: number): string {
  return [version, `(${buildLabel(buildId, offsetMinutes)})`].filter(Boolean).join(' ')
}
