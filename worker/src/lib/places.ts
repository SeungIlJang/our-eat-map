// 장소 후보 만들기: 공공데이터(저장 가능) + 카카오 로컬(실시간 표시 전용)을 합친다.
//
// 카카오 운영정책상 검색 결과의 이름·주소·좌표는 저장할 수 없다(place id, place_url 만 가능).
// 그래서 카카오 결과는 화면에 보여 주기만 하고, 같은 가게가 공공데이터에 있으면
// 저장은 공공데이터 값으로 한다(mergeCandidates).

export type PlaceType = 'restaurant' | 'cafe' | 'market' | 'convenience' | 'etc'
export const PLACE_TYPES: PlaceType[] = ['restaurant', 'cafe', 'market', 'convenience', 'etc']

export type Candidate = {
  source: 'public' | 'kakao' | 'custom'
  placeId?: string // 이미 DB 에 있는 장소(custom)
  publicId?: string
  kakaoPlaceId?: string
  placeUrl?: string
  name: string // 저장할 이름
  displayName?: string // 목록에 보여 줄 이름(카카오 표기). 저장하지 않는다.
  type: PlaceType
  lat: number | null
  lng: number | null
  address: string | null
  distance: number | null // m
}

export const distanceMeters = (lat1: number, lng1: number, lat2: number, lng2: number) => {
  const rad = Math.PI / 180
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lng2 - lng1) * rad / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(a))
}

export const validCoord = (lat: unknown, lng: unknown): lat is number =>
  typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)
  && Math.abs(lat) <= 90 && Math.abs(lng) <= 180

// "스타벅스 강남역점" 과 "스타벅스강남역" 을 같은 이름으로 본다.
export const normalizeName = (name: string) => name.toLowerCase().replace(/[\s()\[\].,·\-]/g, '').replace(/(본점|지점|점)$/, '')

export const namesMatch = (a: string, b: string) => {
  const x = normalizeName(a)
  const y = normalizeName(b)
  if (x.length < 2 || y.length < 2) return false
  return x === y || x.includes(y) || y.includes(x)
}

// 같은 상호를 두 원본이 다르게 적는 경우(공공데이터는 법인명·옛 표기가 섞여 있다).
const ALIASES: [RegExp, string][] = [
  [/메가mgc커피|메가엠지씨커피/g, '메가커피'],
  [/코리아세븐|세븐일레븐/g, '세븐'],
  [/지에스25/g, 'gs25'],
  [/씨유/g, 'cu'],
  [/이마트24/g, 'emart24'],
]
/** 비교용 이름: 띄어쓰기·기호·"점" 을 모두 떼고 표기를 맞춘다. "빽다방 강남역지하도점" ≈ "빽다방지하도점 강남역". */
export const matchKey = (name: string) => {
  let key = name.toLowerCase().replace(/[^0-9a-z가-힣]/g, '')
  for (const [from, to] of ALIASES) key = key.replace(from, to)
  return key.replace(/직영점|본점|지점|점/g, '')
}
const bigrams = (text: string) => {
  const grams = new Map<string, number>()
  for (let i = 0; i < text.length - 1; i++) grams.set(text.slice(i, i + 2), (grams.get(text.slice(i, i + 2)) ?? 0) + 1)
  return grams
}
/**
 * 두 이름이 얼마나 같은지 0~1. 글자 두 개씩 묶어 겹치는 비율(순서가 달라도 잡힌다)과,
 * 한쪽이 다른 쪽에 통째로 들어 있는 경우를 함께 본다.
 */
export const nameSimilarity = (a: string, b: string) => {
  const x = matchKey(a)
  const y = matchKey(b)
  if (x.length < 2 || y.length < 2) return 0
  if (x === y) return 1
  // 상호는 이름 앞에 온다. 어느 한쪽의 앞 두 글자가 상대 이름에 없으면 다른 가게다.
  // (같은 건물의 '강다짐 강남역지하상가점' 과 '더벤티 강남역지하상가점' 은 지점명만 같다.)
  if (!y.includes(x.slice(0, 2)) && !x.includes(y.slice(0, 2))) return 0
  const gx = bigrams(x)
  const gy = bigrams(y)
  let common = 0
  for (const [gram, count] of gx) common += Math.min(count, gy.get(gram) ?? 0)
  const dice = (2 * common) / (x.length - 1 + y.length - 1)
  const [short, long] = x.length <= y.length ? [x, y] : [y, x]
  // 통째로 들어 있어도 너무 짧은 이름("다락" ⊂ "정든다락")은 다른 가게일 수 있어 길이 비율만큼만 쳐 준다.
  const contained = short.length >= 2 && long.includes(short) ? 0.5 + 0.5 * (short.length / long.length) : 0
  return Math.max(dice, contained)
}

// 이름이 거의 같으면 좌표가 100m 까지 어긋나도 같은 가게로 본다(공공데이터 좌표는 건물·필지 단위다).
// 이름이 덜 같으면 바로 그 자리(40m)일 때만 인정한다. 같은 상가의 다른 가게와 묶이지 않게 하기 위해서다.
const STRONG = { similarity: 0.75, meters: 100 }
const WEAK = { similarity: 0.55, meters: 40 }

/** 같은 가게일 가능성 점수(0 이면 다른 가게). 이름이 같을수록, 가까울수록 높다. */
export const matchScore = (name: string, lat: number, lng: number, item: Candidate) => {
  if (item.lat === null || item.lng === null) return 0
  const meters = distanceMeters(lat, lng, item.lat, item.lng)
  if (meters > STRONG.meters) return 0
  const similarity = nameSimilarity(name, item.name)
  const ok = (similarity >= STRONG.similarity) || (similarity >= WEAK.similarity && meters <= WEAK.meters)
  return ok ? similarity - meters / 10000 : 0
}

/** 카카오 결과와 같은 가게인 공공데이터 항목을 찾는다(점수가 가장 높은 것). */
export const findPublicMatch = (name: string, lat: number, lng: number, publicItems: Candidate[]) => {
  let best: Candidate | null = null
  let bestScore = 0
  for (const item of publicItems) {
    const score = matchScore(name, lat, lng, item)
    if (score > bestScore) { best = item; bestScore = score }
  }
  return best
}

/**
 * 후보를 하나의 목록으로 합친다(가까운 순).
 * - 카카오 항목과 같은 공공데이터 항목이 있으면 한 줄로 합친다: 저장 값은 공공데이터, 카카오 id·링크만 덧붙인다.
 * - 짝이 없는 카카오 항목은 그대로 둔다(저장할 때는 id·링크와 사용자가 확인한 이름만 남는다).
 * - 짝이 없는 공공데이터 항목은 카카오 결과가 없을 때만 후보로 낸다. 공공데이터는 폐업·중복·건물 단위 좌표가 많아
 *   그대로 섞으면 목록이 수백 줄이 되고, 눈앞의 가게가 묻힌다.
 */
export const mergeCandidates = (custom: Candidate[], publicItems: Candidate[], kakaoItems: Candidate[], includeUnmatchedPublic = kakaoItems.length === 0) => {
  // 가능한 짝을 모두 점수로 매긴 뒤, 점수가 높은 짝부터 확정한다.
  // (목록 순서대로 먼저 잡으면 "스타벅스 A점" 이 "스타벅스 B점" 의 짝을 가져가는 일이 생긴다.)
  const pairs: { k: number; p: number; score: number }[] = []
  kakaoItems.forEach((kakao, k) => {
    if (kakao.lat === null || kakao.lng === null) return
    publicItems.forEach((item, p) => {
      const score = matchScore(kakao.name, kakao.lat!, kakao.lng!, item)
      if (score > 0) pairs.push({ k, p, score })
    })
  })
  const publicOf = new Map<number, number>()
  const usedPublic = new Set<number>()
  for (const pair of pairs.sort((a, b) => b.score - a.score)) {
    if (publicOf.has(pair.k) || usedPublic.has(pair.p)) continue
    publicOf.set(pair.k, pair.p)
    usedPublic.add(pair.p)
  }

  const merged: Candidate[] = [...custom]
  kakaoItems.forEach((kakao, k) => {
    const match = publicOf.has(k) ? publicItems[publicOf.get(k)!] : null
    // 유형은 카카오 분류(음식점/카페/편의점)가 더 정확하다. 분류 한 단어는 저장해도 되는 우리 쪽 판단값이다.
    if (match) merged.push({ ...match, displayName: kakao.name, type: kakao.type, kakaoPlaceId: kakao.kakaoPlaceId, placeUrl: kakao.placeUrl, distance: kakao.distance ?? match.distance })
    else merged.push(kakao)
  })
  if (includeUnmatchedPublic) publicItems.forEach((item, p) => { if (!usedPublic.has(p)) merged.push(item) })
  return merged.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))
}

// ── 카카오 로컬 API ─────────────────────────────────────────────

const KAKAO_GROUP_TYPE: Record<string, PlaceType> = { FD6: 'restaurant', CE7: 'cafe', CS2: 'convenience' }

export const kakaoToCandidate = (doc: Record<string, any>, origin?: { lat: number; lng: number }): Candidate | null => {
  const lat = Number(doc.y)
  const lng = Number(doc.x)
  if (!doc.id || !doc.place_name || !validCoord(lat, lng)) return null
  const reported = Number(doc.distance)
  return {
    source: 'kakao',
    kakaoPlaceId: String(doc.id),
    placeUrl: doc.place_url ? String(doc.place_url) : undefined,
    name: String(doc.place_name),
    type: KAKAO_GROUP_TYPE[doc.category_group_code] ?? (String(doc.category_name ?? '').includes('시장') ? 'market' : 'etc'),
    lat,
    lng,
    address: doc.road_address_name || doc.address_name || null,
    distance: doc.distance !== '' && Number.isFinite(reported) ? reported : origin ? Math.round(distanceMeters(origin.lat, origin.lng, lat, lng)) : null,
  }
}

const kakaoFetch = async (key: string, path: string, params: Record<string, string>) => {
  const url = new URL('https://dapi.kakao.com/v2/local/search/' + path)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` } })
  if (!res.ok) throw new Error(`kakao ${path} ${res.status}`)
  const body = await res.json<{ documents?: Record<string, any>[] }>()
  return body.documents ?? []
}

export const kakaoCategory = async (key: string, code: 'FD6' | 'CE7' | 'CS2', lat: number, lng: number, radius: number) => {
  const docs = await kakaoFetch(key, 'category.json', {
    category_group_code: code, x: String(lng), y: String(lat), radius: String(radius), sort: 'distance', size: '15',
  })
  return docs.map((d) => kakaoToCandidate(d, { lat, lng })).filter((v): v is Candidate => v !== null)
}

export const kakaoKeyword = async (key: string, query: string, origin?: { lat: number; lng: number }) => {
  const params: Record<string, string> = { query, size: '15' }
  if (origin) { params.x = String(origin.lng); params.y = String(origin.lat) }
  const docs = await kakaoFetch(key, 'keyword.json', params)
  return docs.map((d) => kakaoToCandidate(d, origin)).filter((v): v is Candidate => v !== null)
}

// ── 2차 추천: 식사한 곳 주변의 카페·술집·디저트 ─────────────────

export type SecondKind = 'cafe' | 'bar' | 'dessert'
export const SECOND_KINDS: SecondKind[] = ['cafe', 'bar', 'dessert']
/** 카카오 분류 글자("음식점 > 술집 > 호프,요리주점")로 2차 종류를 가린다. 우리 장소 유형에는 술집·디저트가 따로 없다. */
export function secondKindOf(categoryName: string): SecondKind | null {
  if (/술집/.test(categoryName)) return 'bar'
  if (/디저트|베이커리|제과|아이스크림|빙수|도넛|케이크|와플|마카롱|떡카페/.test(categoryName)) return 'dessert'
  if (/카페|커피/.test(categoryName)) return 'cafe'
  return null
}
/** 분류의 마지막 마디만("호프,요리주점"). 목록에 한 줄로 보여 준다. */
export const categoryLeaf = (categoryName: string) => categoryName.split('>').pop()?.trim() ?? ''

export type SecondCandidate = Candidate & { category: string }

/** 종류에 맞는 것만 남기고, 같은 가게는 한 번만, 가까운 순으로. 카페는 카페 분류 전체(디저트 카페 포함)를 보여 준다. */
export function pickSecond(docs: Record<string, any>[], kind: SecondKind, origin: { lat: number; lng: number }, radius: number): SecondCandidate[] {
  const seen = new Set<string>()
  const out: SecondCandidate[] = []
  for (const doc of docs) {
    const category = String(doc.category_name ?? '')
    const found = secondKindOf(category)
    if (kind === 'cafe' ? found !== 'cafe' && found !== 'dessert' : found !== kind) continue
    const candidate = kakaoToCandidate(doc, origin)
    if (!candidate || seen.has(candidate.kakaoPlaceId!) || (candidate.distance ?? 0) > radius) continue
    seen.add(candidate.kakaoPlaceId!)
    out.push({ ...candidate, category: categoryLeaf(category) })
  }
  return out.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))
}

export const kakaoSecond = async (key: string, kind: SecondKind, lat: number, lng: number, radius: number) => {
  const near = { x: String(lng), y: String(lat), radius: String(radius), sort: 'distance', size: '15' }
  const searches = kind === 'cafe'
    ? [kakaoFetch(key, 'category.json', { category_group_code: 'CE7', ...near })]
    : kind === 'bar'
      ? [kakaoFetch(key, 'keyword.json', { query: '술집', category_group_code: 'FD6', ...near })]
      : [kakaoFetch(key, 'keyword.json', { query: '디저트', ...near }), kakaoFetch(key, 'keyword.json', { query: '베이커리', ...near })]
  return pickSecond((await Promise.all(searches)).flat(), kind, { lat, lng }, radius)
}

/** 카드 내역 가져오기용 키워드 검색: 기준 위치 근처만(near) 또는 전국. 전국에 몇 곳인지(total)도 돌려준다. */
export const kakaoKeywordCount = async (key: string, query: string, near?: { lat: number; lng: number; radius: number }) => {
  const url = new URL('https://dapi.kakao.com/v2/local/search/keyword.json')
  url.searchParams.set('query', query)
  url.searchParams.set('size', '15')
  if (near) {
    url.searchParams.set('x', String(near.lng)); url.searchParams.set('y', String(near.lat))
    url.searchParams.set('radius', String(near.radius)); url.searchParams.set('sort', 'distance')
  }
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` } })
  if (!res.ok) throw new Error(`kakao keyword ${res.status}`)
  const body = await res.json<{ documents?: Record<string, any>[]; meta?: { total_count?: number } }>()
  const items = (body.documents ?? []).map((d) => kakaoToCandidate(d, near)).filter((v): v is Candidate => v !== null)
  return { total: Number(body.meta?.total_count ?? items.length), items }
}

/** 동네 이름(예: "성산동", "망원동 57")으로 좌표를 찾는다. */
export const kakaoAddress = async (key: string, query: string) => {
  const docs = await kakaoFetch(key, 'address.json', { query, size: '10' })
  return docs
    .map((d) => ({ name: String(d.address_name ?? ''), lat: Number(d.y), lng: Number(d.x) }))
    .filter((v) => v.name && validCoord(v.lat, v.lng))
}

// ── 공공데이터: 소상공인시장진흥공단 상가(상권)정보 ─────────────────
// 반경 내 상가업소 조회(storeListInRadius). 음식 대분류(I2) 전부와, 소매 대분류(G2) 중 편의점(G20405)만 쓴다.
// 편의점 소분류로 바로 조회하면 0.8초씩 걸리고 가끔 5초 뒤 500 이 온다. 소매 전체를 받아 거르는 쪽이 0.2초로 빠르다.
// 카페는 음식 안의 "비알코올" 중분류다.

const CONVENIENCE_CODE = 'G20405'

export const publicToCandidate = (item: Record<string, any>, origin: { lat: number; lng: number }): Candidate | null => {
  const lat = Number(item.lat)
  const lng = Number(item.lon)
  if (!item.bizesId || !item.bizesNm || !validCoord(lat, lng)) return null
  const category = `${item.indsMclsNm ?? ''} ${item.indsSclsNm ?? ''}`
  const branch = item.brchNm ? ` ${item.brchNm}` : ''
  return {
    source: 'public',
    publicId: String(item.bizesId),
    name: `${item.bizesNm}${branch}`.trim(),
    type: item.indsSclsCd === CONVENIENCE_CODE || /편의점/.test(category) ? 'convenience' : /카페|커피|비알코올|다방/.test(category) ? 'cafe' : 'restaurant',
    lat,
    lng,
    address: item.rdnmAdr || item.lnoAdr || null,
    distance: Math.round(distanceMeters(origin.lat, origin.lng, lat, lng)),
  }
}

const PUBLIC_PAGE_SIZE = 1000
const PUBLIC_TIMEOUT_MS = 3000
const PUBLIC_MAX_PAGES = 2 // 번화가 반경 300m 가 600건쯤이다. 2000건이면 넉넉하다.

const publicPage = async (serviceKey: string, lat: number, lng: number, radius: number, filter: Record<string, string>, pageNo: number) => {
  const url = new URL('https://apis.data.go.kr/B553077/api/open/sdsc2/storeListInRadius')
  // 포털이 보여 주는 인증키는 이미 URL 인코딩된 값(%2B, %3D…)일 수 있다. 그대로 넣으면 이중 인코딩되어 거절되므로 한 번 푼다.
  url.searchParams.set('serviceKey', /%[0-9A-Fa-f]{2}/.test(serviceKey) ? decodeURIComponent(serviceKey) : serviceKey)
  url.searchParams.set('radius', String(radius))
  url.searchParams.set('cx', String(lng))
  url.searchParams.set('cy', String(lat))
  for (const [key, value] of Object.entries(filter)) url.searchParams.set(key, value)
  url.searchParams.set('numOfRows', String(PUBLIC_PAGE_SIZE))
  url.searchParams.set('pageNo', String(pageNo))
  url.searchParams.set('type', 'json')
  // 후보 목록은 + 버튼을 누르자마자 떠야 한다. 공공데이터가 늦으면 기다리지 않고 카카오 결과만 보여 준다.
  const res = await fetch(url, { signal: AbortSignal.timeout(PUBLIC_TIMEOUT_MS) })
  if (!res.ok) throw new Error(`public data ${res.status}`)
  // 결과가 없거나 키가 틀리면 JSON 이 아닌 XML 오류가 오기도 한다.
  const body = await res.json<Record<string, any>>().catch(() => null)
  const items: Record<string, any>[] = Array.isArray(body?.body?.items) ? body!.body.items : []
  return { items, total: Number(body?.body?.totalCount) || items.length }
}

/** 한 번에 다 오지 않으면(번화가) 다음 쪽도 받는다. 예전에는 200건에서 잘려 가게 대부분이 빠졌다. */
const publicAll = async (serviceKey: string, lat: number, lng: number, radius: number, filter: Record<string, string>) => {
  const first = await publicPage(serviceKey, lat, lng, radius, filter, 1)
  const items = [...first.items]
  for (let page = 2; page <= PUBLIC_MAX_PAGES && items.length < first.total; page++) {
    items.push(...(await publicPage(serviceKey, lat, lng, radius, filter, page)).items)
  }
  return items
}

export const publicInRadius = async (serviceKey: string, lat: number, lng: number, radius: number) => {
  const [food, convenience] = await Promise.all([
    publicAll(serviceKey, lat, lng, radius, { indsLclsCd: 'I2' }),
    // 편의점 목록이 실패해도 음식점·카페 짝 맞추기는 계속한다.
    publicAll(serviceKey, lat, lng, radius, { indsLclsCd: 'G2' }).then((items) => items.filter((i) => i.indsSclsCd === CONVENIENCE_CODE)).catch(() => []),
  ])
  return [...food, ...convenience].map((i) => publicToCandidate(i, { lat, lng })).filter((v): v is Candidate => v !== null)
}
