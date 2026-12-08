// 보기 범위: "전체"(내가 속한 모든 그룹의 기록을 합친 것) 또는 그룹 하나.
// 홈·지도·기록 탭이 같은 범위를 함께 쓴다.
import { computed } from 'vue'
import { useEatsStore } from '@/stores/eats'
import { useFiltersStore } from '@/stores/filters'
import { useGroupsStore } from '@/stores/groups'

export function useScope() {
  const eats = useEatsStore()
  const filters = useFiltersStore()
  const groups = useGroupsStore()

  /** 지금 보고 있는 그룹. 전체 보기이거나, 고른 그룹에서 나갔으면 null. */
  const group = computed(() => (filters.scope === 'all' ? null : groups.byId.get(filters.scope) ?? null))
  const scopedEats = computed(() => (group.value ? eats.eats.filter((e) => e.groupId === group.value!.id) : eats.eats))

  return { group, scopedEats }
}

/** "또 갔어요"처럼 그룹을 묻지 않고 바로 기록할 때 쓸 그룹: 보고 있는 그룹 → 그 장소를 마지막으로 기록한 그룹 → 기본 그룹. */
export function groupForPlace(placeId: string): string {
  const eats = useEatsStore()
  const filters = useFiltersStore()
  const groups = useGroupsStore()
  if (filters.scope !== 'all' && groups.byId.has(filters.scope)) return filters.scope
  const last = [...eats.eats].filter((e) => e.place.id === placeId && groups.byId.has(e.groupId))
    .sort((a, b) => Date.parse(b.eatenAt) - Date.parse(a.eatenAt))[0]
  return last?.groupId ?? groups.defaultGroupId
}
