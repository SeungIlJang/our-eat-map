// 그룹별 색. 지도 핀을 그룹마다 다른 색으로 칠해, "전체"로 볼 때 어느 그룹에서 간 곳인지 한눈에 보이게 한다.
// 색은 내 그룹 목록의 순서대로 돌아가며 정한다(순서를 바꾸면 색도 따라 바뀐다). 모두 흰 글자가 읽히는 진한 색이다.
export const GROUP_COLORS = ['#d9480f', '#1971c2', '#2b8a3e', '#862e9c', '#c2255c', '#0b7285', '#5f3dc4', '#846204']

/** 먹자 목록의 핀 색. 기록 핀(동그라미)과 모양도 다르다. */
export const WISH_COLORS = { later: '#f08c00', season: '#099268' } as const

/** 그룹 id 마다 색. 목록에 없는 그룹(나간 그룹의 남은 기록)은 첫 색. */
export function groupColors(groupIds: string[]): (groupId: string) => string {
  const index = new Map(groupIds.map((id, i) => [id, i]))
  return (groupId) => GROUP_COLORS[(index.get(groupId) ?? 0) % GROUP_COLORS.length]
}

/** 장소마다 어느 그룹 색으로 칠할지: 그 장소를 가장 최근에 기록한 그룹. */
export function placeGroups(eats: { groupId: string; eatenAt: string; place: { id: string } }[]): Map<string, string> {
  const latest = new Map<string, { groupId: string; at: number }>()
  for (const eat of eats) {
    const at = Date.parse(eat.eatenAt)
    const seen = latest.get(eat.place.id)
    if (!seen || at > seen.at) latest.set(eat.place.id, { groupId: eat.groupId, at })
  }
  return new Map([...latest].map(([placeId, v]) => [placeId, v.groupId]))
}
