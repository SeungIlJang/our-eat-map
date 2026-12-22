// 2차 추천 시트를 다른 곳(기록 저장 알림)에서 열어 달라고 할 때 쓰는 표시. 홈의 SecondPick 이 보고 연다.
import { ref } from 'vue'

export const secondRequested = ref(false)

const SKIP_KEY = 'oem_second_skip'
/** "오늘은 안 가요"를 누른 기록. 그 기록으로는 홈에 다시 권하지 않는다. */
export const secondSkipped = ref(localStorage.getItem(SKIP_KEY) ?? '')
export function skipSecond(eatId: string) {
  secondSkipped.value = eatId
  localStorage.setItem(SKIP_KEY, eatId)
}
