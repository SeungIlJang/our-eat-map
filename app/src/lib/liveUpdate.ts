// OTA(앱 화면 묶음 무선 업데이트) 판단 로직. 기기 기능을 쓰지 않아 테스트할 수 있다.
//
// 서버의 /ota/latest.json 형식
//   { "buildId": "20261209153012", "file": "bundle-20261209153012.zip", "checksum": "<sha256 hex>", "minNativeBuild": 1 }
// - buildId        빌드한 시각(UTC, yyyymmddHHMMSS). 글자 순서가 곧 시간 순서다.
// - minNativeBuild 이 묶음이 요구하는 설치본의 versionCode. 새 플러그인처럼 네이티브가 바뀌는 변경은
//                  스토어 업데이트가 필요하므로, 그보다 낮은 설치본은 이 묶음을 받지 않는다.

export interface LatestBundle {
  buildId: string
  file: string
  checksum: string
  minNativeBuild: number
}

const BUILD_ID = /^\d{14}$/
const FILE = /^bundle-\d{14}\.zip$/
const SHA256 = /^[0-9a-f]{64}$/

/** 서버 응답이 형식에 맞을 때만 돌려준다. 파일 이름에 경로가 섞인 응답은 버린다. */
export function parseLatest(value: unknown): LatestBundle | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  if (typeof v.buildId !== 'string' || !BUILD_ID.test(v.buildId)) return null
  if (typeof v.file !== 'string' || !FILE.test(v.file)) return null
  if (typeof v.checksum !== 'string' || !SHA256.test(v.checksum)) return null
  const min = Number(v.minNativeBuild ?? 1)
  if (!Number.isInteger(min) || min < 1) return null
  return { buildId: v.buildId, file: v.file, checksum: v.checksum, minNativeBuild: min }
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

/** 화면에 보일 빌드 표시. 20261209153012 → "2026.12.09 15:30" (UTC) */
export function buildLabel(buildId: string): string {
  const m = buildId.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})\d{2}$/)
  return m ? `${m[1]}.${m[2]}.${m[3]} ${m[4]}:${m[5]}` : buildId
}
