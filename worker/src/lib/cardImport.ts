// 카드 내역 가져오기: 서버가 받는 값의 검증. 내역 파일은 앱(폰) 안에서만 읽고, 서버에는 가게 이름(검색어)과 기준 동네 좌표만 온다.

export const IMPORT_LIMITS = {
  /** 한 번에 찾는 가게 수. 가게 하나에 카카오 검색 2번(동네 근처 + 전국)이라, Workers 무료 요금제의 요청당 외부 호출 50번 안에 들어오게 한다. */
  queriesPerRequest: 15,
  queryLength: 50,
  /** 한 사람이 하루(한국 시각)에 올릴 수 있는 횟수와 찾을 수 있는 가게 이름 수. 카카오·서버의 무료 한도를 한 사람이 다 쓰지 않게 한다. */
  uploadsPerDay: 5,
  queriesPerDay: 1500,
  /** 동네 근처로 볼 반경(m). 카카오 키워드 검색의 최대값이다. */
  nearRadius: 20000,
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')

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

export type ImportUsage = { uploads: number; queries: number }

/**
 * 하루 사용량 확인. 넘으면 까닭(사용자에게 보여 줄 말)을, 괜찮으면 null 을 돌려준다.
 * start = 새 파일을 올려 가게 찾기를 시작하는 요청(올린 횟수로 센다). count = 이번에 찾을 가게 이름 수.
 */
export function overDailyLimit(used: ImportUsage, start: boolean, count: number): string | null {
  if (start && used.uploads >= IMPORT_LIMITS.uploadsPerDay) return `카드 기록은 하루에 ${IMPORT_LIMITS.uploadsPerDay}번까지 올릴 수 있어요. 내일 다시 올려 주세요.`
  if (used.queries + count > IMPORT_LIMITS.queriesPerDay) return `오늘 찾을 수 있는 가게 수(${IMPORT_LIMITS.queriesPerDay}곳)를 넘었어요. 남은 내역은 내일 다시 올려 주세요.`
  return null
}
