// 네이버 지도 스크립트를 필요할 때(지도 탭을 처음 열 때) 한 번만 불러온다.
// 키 ID 는 app/.env 의 VITE_NAVER_CLIENT_ID 에서 읽는다(코드·index.html 에 적지 않는다).

/* eslint-disable @typescript-eslint/no-explicit-any */
export type NaverMaps = any

export class MapLoadError extends Error {
  constructor(message: string, readonly reason: 'nokey' | 'network' | 'auth') { super(message) }
}

let loading: Promise<NaverMaps> | null = null

export function loadNaverMaps(): Promise<NaverMaps> {
  const w = window as any
  if (w.naver?.maps) return Promise.resolve(w.naver.maps)
  if (loading) return loading
  const keyId = import.meta.env.VITE_NAVER_CLIENT_ID as string | undefined
  if (!keyId) return Promise.reject(new MapLoadError('지도 키가 설정되지 않았습니다. app/.env 의 VITE_NAVER_CLIENT_ID 를 확인해 주세요.', 'nokey'))

  loading = new Promise<NaverMaps>((resolve, reject) => {
    const fail = (error: MapLoadError) => { loading = null; script.remove(); reject(error) }
    const script = document.createElement('script')
    script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(keyId)}`
    script.async = true
    // 키가 틀렸거나 이 주소(Web 서비스 URL)가 등록되지 않았을 때 네이버가 부르는 함수.
    w.navermap_authFailure = () => fail(new MapLoadError('지도 인증에 실패했습니다. 네이버 클라우드에 등록한 서비스 URL 을 확인해 주세요.', 'auth'))
    script.onerror = () => fail(new MapLoadError('지도를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.', 'network'))
    script.onload = () => (w.naver?.maps ? resolve(w.naver.maps) : fail(new MapLoadError('지도를 불러오지 못했습니다.', 'network')))
    document.head.appendChild(script)
  })
  return loading
}
