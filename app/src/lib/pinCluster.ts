// 지도에서 서로 겹치는 핀을 하나의 원으로 묶는다(숫자는 묶인 핀들의 합).
// 화면 좌표(px)로 계산하므로 지도를 확대하면 풀리고 축소하면 더 묶인다.

export interface PinPoint { id: string; x: number; y: number; count: number }
export interface PinCluster { ids: string[]; x: number; y: number; total: number }

/** 원 두 개가 이만큼(지름 합의 비율) 가까우면 겹친 것으로 본다. 살짝 닿는 정도는 그대로 둔다. */
const OVERLAP = 0.8

/**
 * 겹치는 핀끼리 묶는다. sizeOf(횟수) = 원의 지름(px).
 * 묶인 원은 횟수의 합만큼 커지므로, 커진 원이 또 옆 핀을 가리면 그것도 묶는다(더 겹치는 것이 없을 때까지).
 * 묶음의 자리는 횟수로 무게를 준 가운데. alone 에 든 핀(지금 고른 핀)은 묶지 않는다.
 */
export function clusterPins(points: PinPoint[], sizeOf: (count: number) => number, alone: ReadonlySet<string> = new Set()): PinCluster[] {
  const fixed: PinCluster[] = []
  let list: PinCluster[] = []
  for (const p of points) (alone.has(p.id) ? fixed : list).push({ ids: [p.id], x: p.x, y: p.y, total: p.count })
  for (;;) {
    let merged = false
    const next: PinCluster[] = []
    for (const c of list) {
      const hit = next.find((o) => Math.hypot(o.x - c.x, o.y - c.y) < ((sizeOf(o.total) + sizeOf(c.total)) / 2) * OVERLAP)
      if (!hit) { next.push({ ...c, ids: [...c.ids] }); continue }
      const total = hit.total + c.total
      hit.x = (hit.x * hit.total + c.x * c.total) / total
      hit.y = (hit.y * hit.total + c.y * c.total) / total
      hit.total = total
      hit.ids.push(...c.ids)
      merged = true
    }
    list = next
    if (!merged) break
  }
  return [...list, ...fixed]
}
