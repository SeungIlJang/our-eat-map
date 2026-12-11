// 먹자 목록에서 하는 일: 먹었어요 · 되돌리기 · 지우기. 모두 바로 반영하고 알림에서 되돌릴 수 있다.
import { computed } from 'vue'
import { useFiltersStore } from '@/stores/filters'
import { useGroupsStore } from '@/stores/groups'
import { useWishesStore } from '@/stores/wishes'
import { useAuthStore } from '@/stores/auth'
import { notifyAction, openRecord } from '@/services/recordSheet'
import type { Wish } from '@/types'

/** 지금 보기 범위(전체 또는 그룹 하나)에 해당하는 먹자 목록. */
export function useScopedWishes() {
  const store = useWishesStore()
  const filters = useFiltersStore()
  const groups = useGroupsStore()
  // 전체 보기에서는 숨긴 그룹의 것을 뺀다.
  return computed(() => (filters.scope !== 'all' && groups.shown(filters.scope)
    ? store.wishes.filter((w) => w.groupId === filters.scope)
    : groups.hiddenIds.size ? store.wishes.filter((w) => !groups.hiddenIds.has(w.groupId)) : store.wishes))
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

/** 담에먹자에 올린다(추천에서 "다음에 먹을래요"). 보고 있는 그룹, 전체 보기면 기본 그룹에 올린다. 이미 올라 있으면 다시 올리지 않는다. */
export function addLater(title: string, placeName: string | null, inGroup?: string): boolean {
  const store = useWishesStore()
  const filters = useFiltersStore()
  const groups = useGroupsStore()
  const groupId = inGroup && groups.shown(inGroup) ? inGroup : filters.scope !== 'all' && groups.shown(filters.scope) ? filters.scope : groups.defaultGroupId
  if (store.wishes.some((w) => w.kind === 'later' && !w.doneAt && w.groupId === groupId && w.title === title)) {
    void notifyAction(`${title}, 이미 담에먹자에 있어요`, [])
    return false
  }
  const user = useAuthStore().user
  const wish: Wish = { id: crypto.randomUUID(), groupId, userId: user?.id ?? null, userName: user?.name ?? null, kind: 'later', title, placeName, memo: null, months: [], doneAt: null, createdAt: new Date().toISOString() }
  store.save(wish)
  void notifyAction(`${title}, 담에먹자에 올렸어요`, [{ text: '실행 취소', handler: () => store.remove(wish.id) }])
  return true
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
