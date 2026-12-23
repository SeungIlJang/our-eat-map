// 먹자 목록에서 하는 일: 먹었어요 · 되돌리기 · 지우기. 모두 바로 반영하고 알림에서 되돌릴 수 있다.
import { computed } from 'vue'
import { useFiltersStore } from '@/stores/filters'
import { useGroupsStore } from '@/stores/groups'
import { useWishesStore } from '@/stores/wishes'
import { useAuthStore } from '@/stores/auth'
import { confirmDelete, editRecord, notifyAction, openRecordFor } from '@/services/recordSheet'
import { useEatsStore } from '@/stores/eats'
import { placeFromCandidate } from '@/lib/places'
import { samePlaceName } from '@/lib/wishes'
import type { Eat, Wish } from '@/types'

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

/**
 * 먹자 목록에 장소를 적어 두었으면 그 가게에 지금 시각으로 기록을 만든다(메뉴 = 먹을 것).
 * 이름이 같은 가 본 가게가 있으면 그 가게에, 없으면 적어 둔 이름(과 지도 위치)으로 새 장소를 만든다.
 */
function recordWish(wish: Wish): Eat | null {
  const name = wish.placeName?.trim()
  if (!name) return null
  const eats = useEatsStore()
  const groups = useGroupsStore()
  const user = useAuthStore().user
  const groupId = groups.byId.has(wish.groupId) ? wish.groupId : groups.defaultGroupId
  const base = { id: crypto.randomUUID(), groupId, userId: user?.id ?? 0, userName: user?.name ?? null, eatenAt: new Date().toISOString(), rating: null, memo: null, menus: [wish.title], source: 'manual' as const }
  const known = eats.eats.find((e) => samePlaceName(e.place.name, name))?.place
  if (known) {
    const eat: Eat = { ...base, place: known }
    eats.save(eat, eats.placeRef(eat))
    return eat
  }
  const built = placeFromCandidate({ source: 'custom', name, type: 'restaurant', lat: wish.lat ?? null, lng: wish.lng ?? null, address: null, distance: null }, name, null)
  const eat: Eat = { ...base, place: built.place }
  eats.save(eat, built.payload)
  return eat
}

/**
 * 먹었어요: 먹은 날을 지금으로 적고, 장소를 적어 둔 것이면 그 가게에 기록까지 바로 저장한다.
 * 장소가 없는 것은 먹음 표시만 하고, 알림의 "어디서 먹었는지 기록"으로 이어 갈 수 있다(메뉴는 미리 들어가 있다).
 */
export function markEaten(wish: Wish) {
  const store = useWishesStore()
  store.save({ ...wish, doneAt: new Date().toISOString() })
  const eat = recordWish(wish)
  if (eat) {
    void notifyAction(`${eat.place.name} · ${wish.title} 기록했어요`, [
      { text: '내용 추가', handler: () => { editRecord(eat) } },
      { text: '취소', handler: () => { useEatsStore().remove(eat.id); store.save(wish) } },
    ])
    return
  }
  void notifyAction(`${wish.title} 먹었어요! 먹자 목록에 표시했어요`, [
    { text: '어디서 먹었는지 기록', handler: () => { openRecordFor([wish.title]) } },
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

/** 먹자 지우기: 먼저 묻는다. 지웠으면 true. */
export async function removeWish(wish: Wish): Promise<boolean> {
  if (!(await confirmDelete('먹자 목록에서 지울까요?', `${wish.title}${wish.placeName ? ` · ${wish.placeName}` : ''}을(를) 지워요. 같은 그룹 사람의 목록에서도 사라져요.`))) return false
  const store = useWishesStore()
  store.remove(wish.id)
  void notifyAction(`${wish.title} 지웠어요`, [{ text: '실행 취소', handler: () => store.save(wish) }])
  return true
}
