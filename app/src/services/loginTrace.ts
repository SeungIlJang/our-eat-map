// 로그인 진단 기록. 로그인이 어느 단계에서 멈추는지 로그인 화면에 그대로 보여 준다.
// 폰에서는 개발자 도구를 볼 수 없어서, 단계마다 한 줄씩 남기고 화면에서 읽는다.
//
// 토큰·인가 코드 같은 비밀 값은 남기지 않는다(maskUrl 이 길이만 남긴다).
// 기록은 이 기기의 localStorage 에만 있고 서버로 보내지 않는다.
import { ref } from 'vue'

const KEY = 'oem_login_trace'
const MAX_LINES = 60

function load(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(value) ? value.filter((v) => typeof v === 'string').slice(-MAX_LINES) : []
  } catch {
    return []
  }
}

export const loginTrace = ref<string[]>(load())

const two = (n: number) => String(n).padStart(2, '0')
const clock = () => { const d = new Date(); return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}` }

function describe(detail: unknown): string {
  if (detail === undefined || detail === null) return ''
  if (detail instanceof Error) return `${detail.name}: ${detail.message}`
  if (typeof detail === 'string') return detail
  try { return JSON.stringify(detail) } catch { return String(detail) }
}

/** 한 줄 남긴다. 기록 때문에 로그인이 깨지지 않도록 어떤 오류도 밖으로 내지 않는다. */
export function trace(step: string, detail?: unknown): void {
  try {
    const text = describe(detail).slice(0, 220)
    loginTrace.value = [...loginTrace.value, `${clock()} ${step}${text ? ' — ' + text : ''}`].slice(-MAX_LINES)
    localStorage.setItem(KEY, JSON.stringify(loginTrace.value))
  } catch {
    // 저장 공간이 없어도 로그인은 계속한다.
  }
}

export function clearTrace(): void {
  loginTrace.value = []
  try { localStorage.removeItem(KEY) } catch { /* 무시 */ }
}

const SECRET_KEYS = new Set(['token', 'code', 'access_token', 'id_token'])

/** 주소에서 비밀 값은 길이만, state 는 앞 6자만 남긴다. */
export function maskUrl(url: string): string {
  const cut = url.search(/[?#]/)
  if (cut < 0) return url.slice(0, 120)
  const head = url.slice(0, cut)
  const pairs = url.slice(cut + 1).split(/[&#?]/).filter(Boolean).map((pair) => {
    const eq = pair.indexOf('=')
    const key = eq < 0 ? pair : pair.slice(0, eq)
    const value = eq < 0 ? '' : pair.slice(eq + 1)
    if (SECRET_KEYS.has(key)) return `${key}=(${value.length}자)`
    if (key === 'state' || key === 'login_state') return `${key}=${value.slice(0, 6)}…`
    return `${key}=${value.slice(0, 40)}`
  })
  return `${head.slice(0, 120)} ${url[cut]} ${pairs.join(' & ')}`
}

/** 화면과 복사에 쓰는 머리말: 버전과 기기 환경 */
export function traceHeader(version: string): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const chrome = /Chrome\/([\d.]+)/.exec(ua)?.[1] ?? '알 수 없음'
  const android = /Android ([\d.]+)/.exec(ua)?.[1] ?? '알 수 없음'
  const ios = /(?:iPhone|iPad|CPU) OS ([\d_]+)/.exec(ua)?.[1]?.replace(/_/g, '.')
  if (ios) return `버전 ${version} · iOS ${ios}`
  return `버전 ${version} · 웹뷰(크롬) ${chrome} · 안드로이드 ${android}`
}
