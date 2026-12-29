// 추천의 기준 자리: 지금 있는 곳(위치를 쓰기로 했고 방금 확인했을 때), 모르면 요즘 주로 먹는 동네.
// "오늘의 추천"과 "지금 뭐 먹지?"가 같은 기준으로 먼 곳(서울에 있는데 제주의 가게)을 뺀다.
import { ref } from 'vue'
import type { Eat, LatLng } from '@/types'
import { cellCenter, homeCell } from '@/lib/weather'
import { currentPosition, lastPosition, lastPositionAt, locationChoice } from '@/services/location'

export type NearBy = 'here' | 'home' | null
export interface Near { near: LatLng | null; by: NearBy }

/** 확인한 지 이만큼 지난 위치는 "지금 있는 곳"으로 보지 않는다(그 사이 멀리 옮겼을 수 있다). */
export const HERE_FRESH_MS = 30 * 60000
/** 화면에 다시 들어올 때 올려서, 위치가 낡았는지 다시 따지게 한다. */
const tick = ref(0)

const freshHere = (): LatLng | null =>
  lastPosition.value && Date.now() - lastPositionAt.value <= HERE_FRESH_MS ? lastPosition.value : null
const homeOf = (eats: Eat[]): Near => {
  const near = cellCenter(homeCell(eats, new Date()))
  return { near, by: near ? 'home' : null }
}

/** 지금 아는 것으로 바로 답한다(기다리지 않는다). 화면에서 computed 로 쓴다. */
export function nearNow(eats: Eat[]): Near {
  void tick.value
  const here = freshHere()
  return here ? { near: here, by: 'here' } : homeOf(eats)
}

/** 위치를 새로 확인해서 답한다(위치를 쓰기로 했을 때만, 잠깐 기다린다). */
export async function locateNear(eats: Eat[], timeout = 3000): Promise<Near> {
  const here = (locationChoice.value === 'allowed' ? await currentPosition(timeout) : null) ?? freshHere()
  return here ? { near: here, by: 'here' } : homeOf(eats)
}

/** 화면에 들어올 때: 위치가 없거나 낡았으면 뒤에서 새로 확인한다. */
export function refreshHere() {
  tick.value++
  if (locationChoice.value === 'allowed' && !freshHere()) void currentPosition(5000).then(() => { tick.value++ })
}
