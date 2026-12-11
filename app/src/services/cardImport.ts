// 카드 내역 가져오기: 파일 읽기와 서버 호출. 분류·판정은 lib/cardImport.ts 에 있다.
//
// 파일은 이 기기 안에서만 읽는다. 서버로 가는 것은 가게 이름(검색어)과 기준 동네 좌표뿐이다.
import { api } from '@/api'
import { ApiRequestError } from '@/api/client'
import { findHeaderRow, type LatLng, type SearchFn, type SearchResult, type Table } from '@/lib/cardImport'

/** 파일을 읽지 못한 까닭. 화면이 안내 문구로 바꾼다. */
export class StatementError extends Error {
  reason: 'password' | 'unreadable' | 'empty'
  constructor(reason: 'password' | 'unreadable' | 'empty') {
    super(reason)
    this.reason = reason
  }
}

/** CSV·TXT 는 카드사에 따라 EUC-KR 로 저장돼 있다. UTF-8 로 읽히지 않으면 EUC-KR 로 읽는다. */
function decodeText(bytes: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('euc-kr').decode(bytes) }
}

/** 엑셀(.xlsx .xls)·CSV 파일을 표(줄 × 칸)로 읽는다. 시트가 여러 개면 내역 제목 줄이 있는 첫 시트를 쓴다. */
export async function readStatement(file: File): Promise<Table> {
  const XLSX = await import('xlsx') // 엑셀 읽기는 크다(약 400KB). 이 기능을 쓸 때만 내려받는다.
  const bytes = new Uint8Array(await file.arrayBuffer())
  let book: import('xlsx').WorkBook
  try {
    // raw: 글자로 된 표(CSV·HTML)의 값을 멋대로 날짜·숫자로 바꾸지 않게 한다. 날짜·금액은 우리가 읽는다.
    book = /\.(csv|txt|tsv)$/i.test(file.name)
      ? XLSX.read(decodeText(bytes), { type: 'string', raw: true })
      : XLSX.read(bytes, { type: 'array', raw: true })
  } catch (error) {
    throw new StatementError(/password|encrypt/i.test(String((error as Error)?.message)) ? 'password' : 'unreadable')
  }
  const tables = book.SheetNames.map((name) => XLSX.utils.sheet_to_json<Table[number]>(book.Sheets[name], { header: 1, raw: true, defval: null }) as Table)
  const table = tables.find((t) => findHeaderRow(t) >= 0) ?? tables.find((t) => t.length > 0)
  if (!table) throw new StatementError('empty')
  return table
}

/** 하루 제한(올린 횟수·찾은 가게 수)에 걸렸다. message 는 서버가 준 안내 문구다. */
export class ImportLimitError extends Error {}

let uploadStarting = false
/** 새 파일로 가게 찾기를 시작한다고 알린다. 다음 첫 요청이 "올린 횟수" 한 번으로 세어진다. */
export const beginUpload = () => { uploadStarting = true }

const CHUNK = 15 // 서버가 한 번에 받는 가게 수(worker/src/lib/cardImport.ts 의 queriesPerRequest)

/** 가게 이름들을 기준 위치에서 찾는다. 한 묶음이 실패해도 나머지는 계속 찾고, 실패한 이름은 "검색 실패"로 남는다. 하루 제한에 걸리면 ImportLimitError 를 던진다. */
export const searchShops: SearchFn = async (queries: string[], center: LatLng) => {
  const found = new Map<string, SearchResult>()
  for (let i = 0; i < queries.length; i += CHUNK) {
    const part = queries.slice(i, i + CHUNK)
    try {
      const start = uploadStarting
      uploadStarting = false
      const { results } = await api.importMatch(part, center, start)
      for (const r of results) found.set(r.query, { near: r.near, nation: r.nation, nationTotal: r.nationTotal, error: r.error })
    } catch (error) {
      // 하루 제한에 걸리면 더 찾지 않고 멈춘다(나머지를 "검색 실패"로 채우지 않는다).
      if (error instanceof ApiRequestError && error.code === 'IMPORT_LIMIT') throw new ImportLimitError(error.message)
      console.warn('[import] match', error)
    }
  }
  return found
}
