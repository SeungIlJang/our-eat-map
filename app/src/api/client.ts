// 서버 호출 공통부. 응답은 { success, data, message, errorCode } 봉투로 온다(house-item 과 같은 형식).

export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL
  || 'http://localhost:8787/api/v1' // 배포용 빌드는 .env 의 VITE_API_BASE_URL 에 Worker 주소를 넣는다.

const TOKEN_KEY = 'oem_token'
export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (token: string) => localStorage.setItem(TOKEN_KEY, token)
export const clearToken = () => localStorage.removeItem(TOKEN_KEY)

export class ApiRequestError extends Error {
  readonly status: number // 0 = 서버에 닿지 못함(오프라인·시간 초과)
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
  /** 다시 보내면 될 수 있는 실패(네트워크·서버 장애). 이때는 보낼 것을 버리지 않고 남겨 둔다. */
  get retryable() { return this.status === 0 || this.status >= 500 || this.status === 429 }
}

let onUnauthorized: () => void = () => {}
export const setUnauthorizedHandler = (handler: () => void) => { onUnauthorized = handler }

/** body 가 FormData 면 파일 업로드로 보낸다(사진 읽기처럼 오래 걸리는 요청이라 더 기다린다). */
export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), isForm ? 60000 : 12000)
  let res: Response
  try {
    const token = getToken()
    res = await fetch(API_BASE_URL + path, {
      method,
      headers: {
        ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: isForm ? (body as FormData) : body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
  } catch {
    throw new ApiRequestError(0, 'NETWORK', '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.')
  } finally {
    clearTimeout(timer)
  }
  const json = await res.json().catch(() => null) as { success?: boolean; data?: T; message?: string; errorCode?: string } | null
  if (res.status === 401) {
    clearToken()
    onUnauthorized()
  }
  if (!res.ok || !json?.success) {
    throw new ApiRequestError(res.status, json?.errorCode ?? 'UNKNOWN', json?.message ?? `요청에 실패했습니다. (${res.status})`)
  }
  return json.data as T
}
