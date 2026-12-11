// 그룹별 추천 설정을 서버에 둘 때의 모양 확인. 앱의 app/src/lib/tipPrefs.ts 와 같은 꼴이다.
import { invalid } from './http.ts'

const TIMES = ['morning', 'lunch', 'dinner']
const bad = () => invalid('추천 설정이 올바르지 않습니다.')

const parseDay = (value: unknown) => {
  const v = value as { on?: unknown; times?: unknown } | null
  if (!v || typeof v !== 'object' || typeof v.on !== 'boolean' || !Array.isArray(v.times)) throw bad()
  if (v.times.some((t) => !TIMES.includes(t as string))) throw bad()
  // 받지 않는 날에는 시간을 남기지 않는다. 시간은 정해진 순서로, 겹치지 않게.
  return { on: v.on, times: v.on ? TIMES.filter((t) => (v.times as unknown[]).includes(t)) : [] }
}

/** 받은 설정을 확인하고 저장할 꼴로 정리한다. */
export function parseTipPref(value: unknown) {
  const v = value as { on?: unknown; weekday?: unknown; weekend?: unknown } | null
  if (!v || typeof v !== 'object' || typeof v.on !== 'boolean') throw bad()
  return { on: v.on, weekday: parseDay(v.weekday), weekend: parseDay(v.weekend) }
}

/** 저장해 둔 글자열을 읽는다. 없거나 깨졌으면 null(앱이 기본값으로 본다). */
export function readTipPref(text: unknown) {
  if (typeof text !== 'string' || !text) return null
  try { return parseTipPref(JSON.parse(text)) } catch { return null }
}
