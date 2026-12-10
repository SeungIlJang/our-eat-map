// 카드(통장) 내역 가져오기: 파일에서 읽은 표를 기록 후보로 바꾸는 순수 로직.
//
//  1) 표에서 제목 줄을 찾고, 카드사 포맷(어느 열이 날짜·가맹점·금액인지)으로 줄을 읽는다.
//  2) 줄마다 분류한다: 입금·취소 / 배달 / 사람 이름 / 식당 아님 / 가게.
//  3) 가게 이름으로 찾은 결과(카카오)를 보고 판정한다: 바로 넣기(ready) / 확인 필요(check) / 넣지 않음(skip).
//
// 파일 읽기(SheetJS)와 서버 호출은 services/cardImport.ts 가 맡는다. 여기는 화면·네트워크 없이 테스트할 수 있다.
import type { Candidate } from '@/types'

export interface CardFormat {
  id: string
  name: string
  dateHeader: string
  timeHeader: string // 없으면 ''
  merchantHeader: string
  amountHeader: string // 없으면 ''
  mine?: boolean
}
export type FormatColumns = Pick<CardFormat, 'dateHeader' | 'timeHeader' | 'merchantHeader' | 'amountHeader'>

export type Cell = string | number | boolean | Date | null | undefined
export type Table = Cell[][]

export interface StatementRow {
  at: Date // 현지 시각
  hasTime: boolean // 파일에 시각이 없으면 낮 12시로 둔다
  amount: number | null
  name: string // 파일에 찍힌 이름 그대로
}

const pad = (n: number) => String(n).padStart(2, '0')
export const cellText = (cell: Cell) => (cell == null || cell instanceof Date ? '' : String(cell).replace(/\s+/g, ' ').trim())

// ── 날짜·시각·금액 읽기 ─────────────────────────────────────────

const validDate = (y: number, m: number, d: number) => y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31

/** 셀 하나에서 날짜(와 있으면 시각)를 읽는다. 엑셀 날짜 숫자, "2026.02.21 18:59:54", "2026-02-21", "20260221", "26.02.21" 을 안다. */
export function parseDateCell(cell: Cell): { y: number; m: number; d: number; time: [number, number, number] | null } | null {
  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) return null
    const time: [number, number, number] | null = cell.getHours() || cell.getMinutes() || cell.getSeconds() ? [cell.getHours(), cell.getMinutes(), cell.getSeconds()] : null
    return { y: cell.getFullYear(), m: cell.getMonth() + 1, d: cell.getDate(), time }
  }
  if (typeof cell === 'number') {
    if (cell >= 20000101 && cell <= 21001231 && Number.isInteger(cell)) return parseDateCell(String(cell))
    if (cell < 36526 || cell > 73415) return null // 엑셀 날짜 숫자: 2000-01-01 ~ 2100-12-31
    const ms = Math.round((cell - 25569) * 86400000)
    const date = new Date(ms) // 엑셀 날짜에는 시간대가 없다. UTC 로 풀어 그 숫자를 현지 시각으로 쓴다.
    const hasTime = Math.abs(cell - Math.round(cell)) > 1e-9
    return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate(), time: hasTime ? [date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()] : null }
  }
  const text = cellText(cell)
  if (!text) return null
  let y = 0, m = 0, d = 0, rest = ''
  let hit = /^(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*[일.]?(.*)$/.exec(text)
  if (hit) [y, m, d, rest] = [Number(hit[1]), Number(hit[2]), Number(hit[3]), hit[4]]
  else if ((hit = /^(\d{4})(\d{2})(\d{2})(?!\d)(.*)$/.exec(text))) [y, m, d, rest] = [Number(hit[1]), Number(hit[2]), Number(hit[3]), hit[4]]
  else if ((hit = /^(\d{2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})(?!\d)(.*)$/.exec(text))) [y, m, d, rest] = [2000 + Number(hit[1]), Number(hit[2]), Number(hit[3]), hit[4]]
  else return null
  if (!validDate(y, m, d)) return null
  return { y, m, d, time: parseTimeCell(rest) }
}

/** 시각만 든 셀: "18:59:54", "18:59", "185954", 엑셀 시각 숫자(0~1). */
export function parseTimeCell(cell: Cell): [number, number, number] | null {
  if (typeof cell === 'number') {
    if (cell >= 0 && cell < 1) { const s = Math.round(cell * 86400); return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60] }
    return parseTimeCell(String(cell).padStart(6, '0'))
  }
  const text = cellText(cell)
  let hit = /(\d{1,2})\s*:\s*(\d{2})(?:\s*:\s*(\d{2}))?/.exec(text)
  if (!hit) hit = /^\D*(\d{2})(\d{2})(\d{2})?\D*$/.exec(text)
  if (!hit) return null
  const [h, min, s] = [Number(hit[1]), Number(hit[2]), Number(hit[3] ?? 0)]
  return h < 24 && min < 60 && s < 60 ? [h, min, s] : null
}

export function parseAmount(cell: Cell): number | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null
  const text = cellText(cell).replace(/[,\s원₩]/g, '')
  if (!/^[-+]?\d+(\.\d+)?$/.test(text)) return null
  return Number(text)
}

// ── 제목 줄과 열 찾기 ───────────────────────────────────────────

const SCAN_ROWS = 60

/** 제목 줄: 글자 칸이 둘 이상이고, 바로 아래(빈 줄은 건너뜀) 줄의 어느 칸이 날짜로 읽히는 첫 줄. 없으면 -1. */
export function findHeaderRow(table: Table): number {
  for (let i = 0; i < Math.min(table.length, SCAN_ROWS); i++) {
    const row = table[i] ?? []
    if (row.filter((c) => cellText(c) && !parseDateCell(c)).length < 2) continue
    const below = table.slice(i + 1, i + 4).find((r) => r?.some((c) => cellText(c) || c instanceof Date))
    if (!below) continue
    if (row.some((c, j) => cellText(c) && !parseDateCell(c) && parseDateCell(below[j]))) return i
  }
  return -1
}

const DATE_WORDS = [/거래일시|이용일시|승인일시|매출일시/, /이용일자|거래일자|승인일자|매출일자/, /이용일|거래일|승인일|매출일|결제일/, /일자|날짜|일시|date/i]
const TIME_WORDS = [/시간|시각|time/i]
const MERCHANT_WORDS = [/가맹점/, /이용하신\s*곳|이용처|사용처|거래처|상호/, /내용|적요|merchant/i]
const AMOUNT_WORDS = [/이용금액|거래금액|승인금액|결제금액|매출금액/, /출금/, /금액|amount/i]
const firstMatch = (headers: string[], words: RegExp[], skip: string[] = []) => {
  for (const word of words) { const hit = headers.find((h) => h && !skip.includes(h) && word.test(h)); if (hit) return hit }
  return ''
}

/** 제목 줄에서 날짜·시간·가맹점·금액 열을 짐작한다(포맷을 등록할 때 미리 골라 두는 값). 못 찾으면 ''. */
export function guessColumns(headers: string[]): FormatColumns {
  const dateHeader = firstMatch(headers, DATE_WORDS)
  const merchantHeader = firstMatch(headers, MERCHANT_WORDS, [dateHeader])
  const timeHeader = firstMatch(headers, TIME_WORDS, [dateHeader, merchantHeader])
  const amountHeader = firstMatch(headers, AMOUNT_WORDS, [dateHeader, merchantHeader, timeHeader])
  return { dateHeader, timeHeader, merchantHeader, amountHeader }
}

const headersOf = (row: Cell[] | undefined) => (row ?? []).map(cellText)
const hasColumns = (headers: string[], f: FormatColumns) =>
  [f.dateHeader, f.merchantHeader, f.timeHeader, f.amountHeader].every((h) => !h || headers.includes(h))

/** 이 파일에 맞는 포맷을 찾는다: 포맷의 열 제목이 모두 한 줄에 들어 있는 첫 줄. */
export function matchFormat<T extends FormatColumns>(table: Table, formats: T[]): { format: T; headerRow: number } | null {
  for (let i = 0; i < Math.min(table.length, SCAN_ROWS); i++) {
    const headers = headersOf(table[i])
    if (headers.filter(Boolean).length < 2) continue
    const format = formats.find((f) => hasColumns(headers, f))
    if (format) return { format, headerRow: i }
  }
  return null
}

/** 제목 줄 아래를 포맷대로 읽는다. 날짜나 이름이 없는 줄(합계·빈 줄)은 건너뛴다. */
export function readRows(table: Table, headerRow: number, format: FormatColumns): StatementRow[] {
  const headers = headersOf(table[headerRow])
  const col = (h: string) => (h ? headers.indexOf(h) : -1)
  const [dateCol, timeCol, nameCol, amountCol] = [col(format.dateHeader), col(format.timeHeader), col(format.merchantHeader), col(format.amountHeader)]
  if (dateCol < 0 || nameCol < 0) return []
  const rows: StatementRow[] = []
  for (const line of table.slice(headerRow + 1)) {
    if (!line) continue
    const date = parseDateCell(line[dateCol])
    const raw = line[nameCol]
    const name = raw == null || raw instanceof Date ? '' : String(raw).trim() // 찍힌 그대로(가운데 공백도 그대로: 기록 id 와 해외 결제 표기 판별에 쓴다)
    if (!date || !name) continue
    const time = (timeCol >= 0 ? parseTimeCell(line[timeCol]) : null) ?? date.time
    rows.push({
      at: new Date(date.y, date.m - 1, date.d, ...(time ?? [12, 0, 0])),
      hasTime: !!time,
      amount: amountCol >= 0 ? parseAmount(line[amountCol]) : null,
      name,
    })
  }
  return rows
}

// ── 분류 ────────────────────────────────────────────────────────

export type RowKind = 'income' | 'delivery' | 'person' | 'notFood' | 'shop'

const SURNAMES = new Set('김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예봉경사부가복태목형피두감음빈동온호범좌팽승간상시갈단견당화창')
const DELIVERY = /쿠팡이츠|배달의민족|우아한형제|요기요|땡겨요/
const NOT_FOOD = /주차|인생네컷|포토|시네마|CGV|메가박스|쿠팡|네이버페이|카카오페이|코페이|택시|주유|약국|병원|의원|다이소|올리브영|노래|해수피아|사우나|찜질|호텔|모텔|펜션|숙박|티머니|교통|통신|보험|더현대|백화점|아울렛|스파|마트$|마켓/

/**
 * 쓴 돈이 음수로 찍히는 파일인지(통장 내역). 카드 내역은 보통 쓴 돈이 양수이고 취소가 음수다.
 * 금액 열이 없거나 부호가 한 가지뿐이면 전부 쓴 돈으로 본다.
 */
export function spendIsNegative(rows: StatementRow[]): boolean {
  let neg = 0, pos = 0
  for (const row of rows) { if (row.amount === null) continue; if (row.amount < 0) neg++; else if (row.amount > 0) pos++ }
  return neg > pos
}

export function kindOf(row: StatementRow, negativeSpend: boolean): RowKind {
  const n = row.name
  if (row.amount !== null && row.amount !== 0 && (row.amount > 0) === negativeSpend) return 'income' // 입금(통장) 또는 취소(카드)
  if (DELIVERY.test(n)) return 'delivery'
  if (/^[가-힣]{3}$/.test(n) && SURNAMES.has(n[0])) return 'person'
  if (/^[A-Z][A-Z ]{4,}$/.test(n)) return 'person'
  if (NOT_FOOD.test(n)) return 'notFood'
  return 'shop'
}

/** 검색어로 쓸 이름: 법인 표기를 떼고, 영수증식 표기(씨유·지에스25)를 간판 이름으로 바꾼다. */
export function cleanName(name: string): string {
  let n = name.replace(/\(주\)|주식회사|\(유\)|유한회사/g, ' ')
  n = n.replace(/씨유\(CU\)|씨유/g, 'CU ').replace(/지에스\(GS\)25|지에스25/g, 'GS25 ').replace('스타벅스코리아', '스타벅스')
  n = n.replace(/\([^)]*$/, ' ') // 잘린 괄호 "우리바다수산 (성산" → 앞부분
  if (/[A-Za-z.,]{4,}\s{3,}/.test(n)) n = n.replace(/[A-Z]{3}$/, '') // 해외 결제 표기
  return n.replace(/\s+/g, ' ').trim()
}

const norm = (s: string) => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, '')
const bigrams = (s: string) => new Set(Array.from({ length: Math.max(s.length - 1, 0) }, (_, i) => s.slice(i, i + 2)))

export type NameMatch = 'same' | 'part' | 'near' | 'diff'
/** 내역의 이름과 가게 이름이 얼마나 같은지: 같음 / 한쪽이 다른 쪽을 포함 / 비슷함(두 글자 묶음이 절반 이상 겹침) / 다름. */
export function matchName(statement: string, place: string): NameMatch {
  const a = norm(statement), b = norm(place)
  if (!a || !b) return 'diff'
  if (a === b) return 'same'
  if (a.includes(b) || b.includes(a)) return 'part'
  const A = bigrams(a), B = bigrams(b)
  let both = 0
  for (const x of A) if (B.has(x)) both++
  return A.size && B.size && (2 * both) / (A.size + B.size) >= 0.5 ? 'near' : 'diff'
}

export interface LatLng { lat: number; lng: number }
export function distanceKm(a: LatLng, b: LatLng): number {
  const r = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

// ── 판정 ────────────────────────────────────────────────────────

export interface SearchResult { near: Candidate[]; nation: Candidate[]; nationTotal: number; error: boolean }
export type Verdict = 'ready' | 'check' | 'skip'
export interface Decision {
  verdict: Verdict
  why: string
  place: Candidate | null // 넣을 가게(확인 필요일 때는 가장 그럴듯한 곳)
  candidates: Candidate[] // 확인 필요일 때 고를 수 있는 다른 후보(place 포함)
  km: number | null // 기준 위치에서 거리
}

const isFood = (c: Candidate) => c.type === 'restaurant' || c.type === 'cafe' || c.type === 'convenience'
const spot = (c: Candidate): LatLng | null => (c.lat !== null && c.lng !== null ? { lat: c.lat, lng: c.lng } : null)
const skip = (why: string): Decision => ({ verdict: 'skip', why, place: null, candidates: [], km: null })

/** 전국에 한 곳뿐이고 이름도 맞는 음식점·카페·편의점. 그날 어디에 있었는지의 근거로 쓴다. */
export function strongMatch(query: string, result: SearchResult | undefined): Candidate | null {
  if (!result || result.error) return null
  const food = result.nation.filter(isFood)
  if (result.nationTotal !== 1 || food.length !== 1) return null
  const kind = matchName(query, food[0].name)
  return kind === 'same' || kind === 'part' ? food[0] : null
}

const AWAY_KM = 30 // 동네에서 이만큼 넘게 떨어진 "확실한 곳"이 있으면 그날은 여행 중으로 본다
const FAR_KM = 7 // 근처에 한 곳뿐이어도 이만큼 넘게 멀면 확인을 받는다

export function decide(input: {
  kind: RowKind
  query: string // cleanName 한 이름
  usedQuery: string // 실제로 찾은 이름(잘린 이름으로 다시 찾았으면 더 짧다)
  result: SearchResult | undefined // usedQuery 를 기준 위치에서 찾은 결과
  strong: Candidate | null
  anchor: LatLng
  away: boolean // 기준 위치가 동네가 아니라 여행지인지
}): Decision {
  const { kind, query, usedQuery, result, strong, anchor, away } = input
  const where = away ? '여행지' : '동네'
  if (kind === 'income') return skip('입금·취소 내역')
  if (kind === 'delivery') return skip('배달 결제라 어느 가게인지 알 수 없음')
  if (!query) return skip('이름 없음')
  if (!result || result.error) return { verdict: 'skip', why: '검색 실패(다시 시도해 주세요)', place: null, candidates: [], km: null }

  const localFood = result.near.filter(isFood)
  const nationFood = result.nation.filter(isFood)
  const withKm = (d: Decision): Decision => {
    const at = d.place && spot(d.place)
    return at ? { ...d, km: Math.round(distanceKm(anchor, at) * 10) / 10 } : d
  }

  if (kind === 'person') {
    const exact = localFood.filter((c) => matchName(query, c.name) === 'same')
    if (!exact.length) return skip('사람 이름(개인 송금·노점 추정)')
    return withKm({ verdict: 'check', why: '사람 이름 같지만 근처에 같은 이름의 가게가 있음', place: exact[0], candidates: exact.slice(0, 6), km: null })
  }

  const good = localFood.filter((c) => ['same', 'part'].includes(matchName(usedQuery, c.name)))
  const similar = localFood.filter((c) => matchName(usedQuery, c.name) === 'near')
  const elsewhere = nationFood.filter((c) => matchName(usedQuery, c.name) !== 'diff')
  let decision: Decision
  if (strong) decision = { verdict: 'ready', why: '전국에 한 곳뿐', place: strong, candidates: [strong], km: null }
  else if (good.length === 1) decision = { verdict: 'ready', why: `${where} 근처에 한 곳${usedQuery !== query ? ' (잘린 이름으로 찾음)' : ''}`, place: good[0], candidates: good, km: null }
  else if (good.length > 1) decision = { verdict: 'check', why: `${where} 근처에 같은 이름이 ${good.length}곳 — 가장 가까운 곳`, place: good[0], candidates: good.slice(0, 6), km: null }
  else if (similar.length) decision = { verdict: 'check', why: '이름이 조금 다른 가게가 검색됨', place: similar[0], candidates: similar.slice(0, 6), km: null }
  else if (elsewhere.length) decision = { verdict: 'check', why: `${where} 근처에는 없고 다른 지역에서 검색됨`, place: elsewhere[0], candidates: elsewhere.slice(0, 6), km: null }
  else if (localFood.length || nationFood.length) decision = skip('같은 이름의 가게를 찾지 못함(찍힌 이름이 간판과 다를 수 있음)')
  else if (result.near.length || result.nation.length) decision = skip('음식점이 아닌 곳으로 검색됨')
  else decision = skip('검색되지 않음(찍힌 이름이 간판과 다를 수 있음)')

  decision = withKm(decision)
  // 근처에 한 곳뿐이라도 멀면 다른 가게일 수 있다. 전국에 한 곳뿐인 경우는 그대로 둔다.
  if (decision.verdict === 'ready' && !strong && decision.km !== null && decision.km > FAR_KM) {
    decision = { ...decision, verdict: 'check', why: `${where} 근처에 한 곳이지만 ${decision.km}km 떨어져 있음` }
  }
  if (kind === 'notFood') {
    decision = decision.place
      ? { ...decision, verdict: 'check', why: '식당이 아닌 결제로 보이지만 가게가 검색됨' }
      : skip('식당이 아닌 결제(주차·쇼핑·영화 등)')
  }
  return decision
}

// ── 전체 흐름 ───────────────────────────────────────────────────

export interface ImportItem {
  row: StatementRow
  key: string // 같은 줄을 다시 올려도 같은 값(기록 id 를 만드는 데 쓴다)
  kind: RowKind
  query: string
  decision: Decision
}

/** 기록 id 를 만드는 열쇠: 날짜·시각 | 금액 | 찍힌 이름. 같은 날 같은 가게에서 같은 금액을 두 번 썼으면 뒤에 #2 를 붙인다. */
export function rowKeys(rows: StatementRow[]): string[] {
  const seen = new Map<string, number>()
  return rows.map((row) => {
    const d = row.at
    const base = `eat:${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}|${row.amount ?? ''}|${row.name}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return n === 1 ? base : `${base}#${n}`
  })
}

const dayKey = (d: Date, offset = 0) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}` }
const round2 = (p: LatLng): LatLng => ({ lat: Math.round(p.lat * 100) / 100, lng: Math.round(p.lng * 100) / 100 })
const centerKey = (p: LatLng) => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`

export type SearchFn = (queries: string[], center: LatLng) => Promise<Map<string, SearchResult>>

/**
 * 내역 줄들을 기록 후보로 바꾼다.
 *  1차: 모든 이름을 동네 기준으로 찾는다. 전국에 한 곳뿐인 가게는 "확실"로 보고 그날의 위치 근거로 쓴다.
 *  2차: 동네에서 30km 넘게 떨어진 확실한 곳이 있는 날(앞뒤 하루 포함)은 여행 중으로 보고, 그날의 이름은 여행지 근처에서 다시 찾는다.
 *  3차: 아무것도 안 나온 이름은 끝 글자를 한두 자 떼고 다시 찾는다(이름이 잘려 찍힌 경우).
 */
export async function planImport(rows: StatementRow[], home: LatLng, search: SearchFn, onProgress?: (done: number, total: number) => void): Promise<ImportItem[]> {
  const negative = spendIsNegative(rows)
  const keys = rowKeys(rows)
  const items = rows.map((row, i) => ({ row, key: keys[i], kind: kindOf(row, negative), query: cleanName(row.name) }))
  const searchable = items.filter((it) => it.kind !== 'income' && it.kind !== 'delivery' && it.query)

  const cache = new Map<string, SearchResult>()
  const get = (q: string, center: LatLng) => cache.get(`${q}|${centerKey(center)}`)
  let done = 0, total = 0
  const fetchAll = async (wanted: Map<string, { center: LatLng; queries: Set<string> }>) => {
    for (const { center, queries } of wanted.values()) {
      const missing = [...queries].filter((q) => !get(q, center))
      total += missing.length
      onProgress?.(done, total)
      const found = missing.length ? await search(missing, center) : new Map<string, SearchResult>()
      for (const q of missing) cache.set(`${q}|${centerKey(center)}`, found.get(q) ?? { near: [], nation: [], nationTotal: 0, error: true })
      done += missing.length
      onProgress?.(done, total)
    }
  }
  const want = (map: Map<string, { center: LatLng; queries: Set<string> }>, center: LatLng, q: string) => {
    const k = centerKey(center)
    if (!map.has(k)) map.set(k, { center, queries: new Set() })
    map.get(k)!.queries.add(q)
  }

  // 1차
  const homeCenter = round2(home)
  const first = new Map<string, { center: LatLng; queries: Set<string> }>()
  for (const it of searchable) want(first, homeCenter, it.query)
  await fetchAll(first)

  const strong = new Map<string, Candidate>()
  for (const q of new Set(searchable.map((it) => it.query))) { const hit = strongMatch(q, get(q, homeCenter)); if (hit) strong.set(q, hit) }

  // 그날의 기준 위치
  const byDay = new Map<string, LatLng[]>()
  for (const it of items) {
    const at = it.kind === 'shop' && strong.get(it.query) && spot(strong.get(it.query)!)
    if (at) byDay.set(dayKey(it.row.at), [...(byDay.get(dayKey(it.row.at)) ?? []), at])
  }
  const anchorOf = (date: Date): { anchor: LatLng; away: boolean } => {
    let points: LatLng[] = []
    for (const offset of [0, -1, 1]) { points = byDay.get(dayKey(date, offset)) ?? []; if (points.length) break }
    const far = points.filter((p) => distanceKm(home, p) > AWAY_KM)
    if (!far.length) return { anchor: homeCenter, away: false }
    return { anchor: round2({ lat: far.reduce((s, p) => s + p.lat, 0) / far.length, lng: far.reduce((s, p) => s + p.lng, 0) / far.length }), away: true }
  }
  const anchors = new Map(searchable.map((it) => [it, anchorOf(it.row.at)]))

  // 2차
  const second = new Map<string, { center: LatLng; queries: Set<string> }>()
  for (const it of searchable) want(second, anchors.get(it)!.anchor, it.query)
  await fetchAll(second)

  // 3차: 잘린 이름
  const used = new Map<typeof items[number], string>()
  for (const cut of [1, 2]) {
    const retry = new Map<string, { center: LatLng; queries: Set<string> }>()
    const pending: { it: typeof items[number]; shorter: string }[] = []
    for (const it of searchable) {
      if (it.kind !== 'shop' || used.has(it)) continue
      const { anchor } = anchors.get(it)!
      const res = get(it.query, anchor)
      if (!res || res.error || res.near.length || res.nation.length) continue
      const shorter = it.query.slice(0, -cut).trim()
      if (norm(shorter).length < 4) continue
      want(retry, anchor, shorter)
      pending.push({ it, shorter })
    }
    await fetchAll(retry)
    for (const { it, shorter } of pending) if (get(shorter, anchors.get(it)!.anchor)?.near.length) used.set(it, shorter)
  }

  return items.map((it) => {
    const at = anchors.get(it)
    const usedQuery = used.get(it) ?? it.query
    return {
      ...it,
      decision: decide({
        kind: it.kind, query: it.query, usedQuery, result: at ? get(usedQuery, at.anchor) : undefined,
        strong: it.kind === 'person' ? null : strong.get(it.query) ?? null, anchor: at?.anchor ?? homeCenter, away: at?.away ?? false,
      }),
    }
  })
}

// ── 기록 id ─────────────────────────────────────────────────────

const NAMESPACE = '6f1d1c1e-0000-4000-8000-00006f656d31'
/** 이름 기반 UUID(v5). 같은 줄은 언제 올려도 같은 id 가 되어 두 번 들어가지 않는다. */
export async function uuidV5(name: string): Promise<string> {
  const ns = Uint8Array.from(NAMESPACE.replace(/-/g, '').match(/../g)!.map((h) => parseInt(h, 16)))
  const text = new TextEncoder().encode(name)
  const data = new Uint8Array(ns.length + text.length)
  data.set(ns); data.set(text, ns.length)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', data)).slice(0, 16)
  hash[6] = (hash[6] & 0x0f) | 0x50
  hash[8] = (hash[8] & 0x3f) | 0x80
  const hex = [...hash].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
