// 기능 안내 말풍선: 어떤 안내를 이미 봤는지 이 기기에 기억한다. "알겠어요"를 누른 안내는 다시 나오지 않는다.
import { ref } from 'vue'

const KEY = 'oem_coach_seen'
const read = (): string[] => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
const seen = ref<string[]>(read())

export const coachSeen = (id: string) => seen.value.includes(id)
export function dismissCoach(id: string) {
  if (seen.value.includes(id)) return
  seen.value = [...seen.value, id]
  localStorage.setItem(KEY, JSON.stringify(seen.value))
}
/** 설정에서 "안내 다시 보기"를 눌렀을 때. */
export function resetCoach() {
  seen.value = []
  localStorage.removeItem(KEY)
}
