import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { Period, RankSort } from '@/lib/stats'
import type { PlaceType } from '@/types'

const KEY = 'oem_filters_v1'

/** 홈·지도가 함께 쓰는 보기 조건. 앱을 다시 켜도 마지막 선택이 남는다. */
export const useFiltersStore = defineStore('filters', () => {
  let saved: Record<string, unknown> = {}
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') } catch { /* 기본값을 쓴다 */ }

  /** 보기 범위: 'all'(내 모든 그룹 합산) 또는 그룹 id. */
  const scope = ref<string>(typeof saved.scope === 'string' ? saved.scope : 'all')
  const period = ref<Period>((['month', '3months', 'all'] as const).find((p) => p === saved.period) ?? 'month')
  const types = ref<PlaceType[]>(Array.isArray(saved.types) ? (saved.types as PlaceType[]) : [])
  const sort = ref<RankSort>((['count', 'rating', 'recent'] as const).find((s) => s === saved.sort) ?? 'count')

  /** 홈 순위를 무엇으로 볼지: 곳(몇 번 갔나) 또는 메뉴(무엇을 몇 번 먹었나). */
  const rankBy = ref<'place' | 'menu'>(saved.rankBy === 'menu' ? 'menu' : 'place')

  function toggleType(type: PlaceType) {
    types.value = types.value.includes(type) ? types.value.filter((t) => t !== type) : [...types.value, type]
  }

  watch([scope, period, types, sort, rankBy], () => {
    localStorage.setItem(KEY, JSON.stringify({ scope: scope.value, period: period.value, types: types.value, sort: sort.value, rankBy: rankBy.value }))
  })

  return { scope, period, types, sort, rankBy, toggleType }
})
