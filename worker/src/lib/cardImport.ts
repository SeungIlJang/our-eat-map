// 카드 내역 가져오기: 서버가 받는 값의 검증. 내역 파일은 앱(폰) 안에서만 읽고, 서버에는 가게 이름(검색어)과 포맷(열 제목)만 온다.

export const IMPORT_LIMITS = {
  /** 한 번에 찾는 가게 수. 가게 하나에 카카오 검색 2번(동네 근처 + 전국)이라, Workers 무료 요금제의 요청당 외부 호출 50번 안에 들어오게 한다. */
  queriesPerRequest: 15,
  queryLength: 50,
  /** 한 사람이 등록할 수 있는 포맷 수(장난으로 목록을 채우지 못하게). */
  formatsPerUser: 20,
  nameLength: 20,
  headerLength: 40,
  /** 동네 근처로 볼 반경(m). 카카오 키워드 검색의 최대값이다. */
  nearRadius: 20000,
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')

export type CardFormatInput = { name: string; dateHeader: string; timeHeader: string; merchantHeader: string; amountHeader: string }

/** 포맷 등록 입력. 카드사 이름·날짜 열·가맹점 열은 꼭 있어야 한다. 시간·금액 열은 없을 수 있다(''). */
export function cleanFormat(input: Record<string, unknown>): CardFormatInput | null {
  const format = {
    name: text(input.name, IMPORT_LIMITS.nameLength),
    dateHeader: text(input.dateHeader, IMPORT_LIMITS.headerLength),
    timeHeader: text(input.timeHeader, IMPORT_LIMITS.headerLength),
    merchantHeader: text(input.merchantHeader, IMPORT_LIMITS.headerLength),
    amountHeader: text(input.amountHeader, IMPORT_LIMITS.headerLength),
  }
  if (!format.name || !format.dateHeader || !format.merchantHeader) return null
  if (format.dateHeader === format.merchantHeader) return null
  return format
}

/** 검색어 목록: 빈 것·중복을 빼고 길이와 개수를 자른다. */
export function cleanQueries(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  for (const value of input) {
    const q = text(value, IMPORT_LIMITS.queryLength)
    if (q) seen.add(q)
    if (seen.size >= IMPORT_LIMITS.queriesPerRequest) break
  }
  return [...seen]
}
