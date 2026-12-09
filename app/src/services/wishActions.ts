// 먹자 목록에서 하는 일: 먹었어요 · 되돌리기 · 지우기. 모두 바로 반영하고 알림에서 되돌릴 수 있다.
import { computed } from 'vue'
import { useFiltersStore } from '@/stores/filters'
import { useGroupsStore } from '@/stores/groups'
import { useWishesStore } from '@/stores/wishes'
import { notifyAction, openRecord } from '@/services/recordSheet'
import type { Wish } from '@/types'

/** 지금 보기 범위(전체 또는 그룹 하나)에 해당하는 먹자 목록. */
export function useScopedWishes() {
  const store = useWishesStore()
  const filters = useFiltersStore()
  const groups = useGroupsStore()
  return computed(() => (filters.scope !== 'all' && groups.byId.has(filters.scope) ? store.wishes.filter((w) => w.groupId === filters.scope) : store.wishes))
}

/** 먹었어요: 먹은 날을 지금으로 적는다. 알림에서 바로 기록으로 이어 갈 수 있다. */
export function markEaten(wish: Wish) {
  const store = useWishesStore()
  store.save({ ...wish, doneAt: new Date().toISOString() })
  void notifyAction(`${wish.title} 먹었어요!`, [
    { text: '기록하기', handler: () => { openRecord() } },
    { text: '실행 취소', handler: () => store.save(wish) },
  ])
}

/** 먹음 표시를 지운다(잘못 눌렀을 때, 또는 다시 먹고 싶을 때). */
export function unmarkEaten(wish: Wish) {
  const store = useWishesStore()
  store.save({ ...wish, doneAt: null })
  void notifyAction(`${wish.title} 다시 목록에 올렸어요`, [{ text: '실행 취소', handler: () => store.save(wish) }])
}

export function removeWish(wish: Wish) {
  const store = useWishesStore()
  store.remove(wish.id)
  void notifyAction(`${wish.title} 지웠어요`, [{ text: '실행 취소', handler: () => store.save(wish) }])
}
