// 메뉴판 사진 읽기에서 쓰는 순수 함수(테스트: tests/menuBoard.test.mjs).

/** 하루 사용량 한도. Workers AI 무료 한도(하루 10,000 뉴런)는 계정 전체가 나눠 쓴다(house-item 과 함께). */
export const MENU_LIMITS = {
  /** 사용자 한 명이 하루(UTC)에 메뉴판을 읽을 수 있는 횟수 */
  readsPerUserPerDay: 5,
  /** 모든 사용자를 합쳐 하루(UTC)에 읽을 수 있는 횟수 */
  readsPerDay: 15,
  /** 가게 하나에 둘 수 있는 메뉴 수 */
  menusPerPlace: 80,
  /** 메뉴 이름 길이(기록의 메뉴 입력과 같다) */
  nameLength: 40,
}

/** 모델 답에서 JSON 객체만 꺼낸다. 앞뒤에 설명이나 코드 블록 표시가 붙어 와도 읽는다. */
export function parseModelReply(reply: unknown): Record<string, unknown> | null {
  if (reply && typeof reply === 'object') return reply as Record<string, unknown>
  if (typeof reply !== 'string') return null
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try { return JSON.parse(reply.slice(start, end + 1)) } catch { return null }
}

/**
 * 메뉴 이름 목록을 다듬는다: 문자열만, 가격·통화 표시와 앞뒤 기호를 떼고, 빈 것·숫자뿐인 것·중복을 버린다.
 * 사용자가 보낸 목록(기록 저장에 딸려 오는 것)에도 같은 규칙을 쓴다.
 */
export function cleanMenuNames(value: unknown, max = MENU_LIMITS.menusPerPlace): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const name = item
      .replace(/\s+/g, ' ')
      .replace(/[₩￦]?\s*\d{1,3}(,\d{3})+\s*원?/g, ' ') // 12,000 / ₩12,000원
      .replace(/[₩￦]\s*\d+|\d{3,}\s*원/g, ' ') // ₩9000 / 9000원
      .replace(/\s+(\d+\.\d|\d{3,})\s*$/g, ' ') // 줄 끝에 붙은 가격(예: "아메리카노 4.5", "김밥 3500"). "세트 2" 같은 이름은 둔다
      .replace(/^[\s\-·•*.,:]+|[\s\-·•*.,:]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MENU_LIMITS.nameLength)
      .trim()
    if (!name || !/[A-Za-z가-힣]/.test(name)) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(name)
    if (out.length >= max) break
  }
  return out
}
