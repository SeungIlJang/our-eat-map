// 그룹 저장소.
//
// 모든 기록은 그룹 하나에 속한다. 혼자 쓰는 것도 구성원이 한 명인 그룹이다(가입하면 서버가 하나 만들어 준다).
// 그룹 목록은 기기에도 남겨 오프라인에서도 기록할 그룹을 고를 수 있다. 만들기·참여·나가기는 온라인에서만 된다.
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { api } from '@/api'
import type { Group } from '@/types'
import { deviceStore } from '@/services/deviceStore'
import { syncTipPrefs } from '@/services/tipPrefs'

const INVITE_KEY = 'oem_pending_invite'

/** 초대 링크로 들어왔지만 아직 참여 처리를 못 한 코드(로그인 전일 수 있어 기기에 남긴다). */
export const pendingInvite = ref<string | null>(localStorage.getItem(INVITE_KEY))
export function setPendingInvite(code: string | null) {
  pendingInvite.value = code
  if (code) localStorage.setItem(INVITE_KEY, code)
  else localStorage.removeItem(INVITE_KEY)
}

export const useGroupsStore = defineStore('groups', () => {
  const groups = ref<Group[]>([])
  const lastGroupId = ref<string | null>(null) // 마지막으로 기록한 그룹. 다음 기록의 기본값이 된다.
  const loaded = ref(false) // 서버에서 한 번이라도 받아 왔는지
  let userId: number | null = null
  let ready: Promise<void> = Promise.resolve() // 기기 저장분을 다 읽었는지

  const byId = computed(() => new Map(groups.value.map((g) => [g.id, g])))
  /** 새 기록의 기본 그룹: 마지막에 쓴 그룹, 없으면 첫 그룹. 그룹을 아직 못 받아 왔으면 ''(서버가 첫 그룹에 넣는다). */
  /** 숨기지 않은 그룹. 홈·지도·기록의 그룹 칩과 기록할 때의 그룹 선택에는 이것만 나온다(숨긴 그룹은 그룹 탭에만). */
  const visible = computed(() => groups.value.filter((g) => !g.hidden))
  const hiddenIds = computed(() => new Set(groups.value.filter((g) => g.hidden).map((g) => g.id)))
  /** 내가 속해 있고 숨기지 않은 그룹인가. */
  const shown = (id: string) => byId.value.has(id) && !hiddenIds.value.has(id)
  const defaultGroupId = computed(() => (lastGroupId.value && shown(lastGroupId.value) ? lastGroupId.value : visible.value[0]?.id ?? ''))
  /** 보이는 그룹이 둘 이상인지. 하나만 쓸 때는 그룹 관련 표시를 줄인다. */
  const multiple = computed(() => visible.value.length > 1)
  const nameOf = (id: string) => byId.value.get(id)?.name ?? ''

  function persist() {
    if (userId === null) return
    void deviceStore.saveGroups(userId, { groups: groups.value, lastGroupId: lastGroupId.value })
  }

  function load(forUserId: number): Promise<void> {
    if (userId === forUserId) return ready
    userId = forUserId
    groups.value = []
    lastGroupId.value = null
    loaded.value = false
    ready = deviceStore.loadGroups(forUserId).then((saved) => {
      if (userId !== forUserId || loaded.value) return // 계정이 바뀌었거나 서버에서 이미 받아 왔다
      groups.value = saved.groups
      lastGroupId.value = lastGroupId.value ?? saved.lastGroupId
    })
    return ready
  }

  function reset() {
    userId = null
    groups.value = []
    lastGroupId.value = null
    loaded.value = false
  }

  function put(group: Group) {
    groups.value = byId.value.has(group.id) ? groups.value.map((g) => (g.id === group.id ? group : g)) : [...groups.value, group]
    persist()
    return group
  }

  async function refresh() {
    if (userId === null) return
    await ready
    groups.value = await api.groups()
    loaded.value = true
    persist()
    syncTipPrefs(groups.value)
  }

  function use(groupId: string) {
    if (!groupId || lastGroupId.value === groupId) return
    lastGroupId.value = groupId
    persist()
  }

  const create = async (name: string) => put(await api.createGroup(name))
  const join = async (code: string) => put(await api.joinGroup(code))
  const rename = async (id: string, name: string) => put(await api.renameGroup(id, name))
  const renewInvite = async (id: string) => put(await api.renewInvite(id))
  /**
   * 그룹 순서를 바꾼다(끌어서 옮긴 결과). 화면은 바로 바뀌고 서버에는 뒤에서 저장한다.
   * 연달아 옮기면 마지막 순서만 남으면 되므로, 늦게 온 이전 응답으로 덮지 않는다.
   */
  let orderSeq = 0
  async function setOrder(next: Group[]) {
    if (next.length !== groups.value.length || next.every((g, i) => g.id === groups.value[i].id)) return
    groups.value = next
    persist()
    const seq = ++orderSeq
    const saved = await api.orderGroups(next.map((g) => g.id))
    if (seq === orderSeq) { groups.value = saved; persist() }
  }

  /** 그룹을 내 화면에서 숨기거나 다시 보이게 한다. 화면은 바로 바뀌고, 서버 저장에 실패하면 되돌린다. */
  async function setHidden(id: string, hidden: boolean) {
    const before = groups.value
    groups.value = before.map((g) => (g.id === id ? { ...g, hidden } : g))
    try {
      put(await api.hideGroup(id, hidden))
    } catch (error) {
      groups.value = before
      throw error
    }
  }

  async function leave(id: string) {
    groups.value = await api.leaveGroup(id)
    persist()
  }

  return { groups, visible, hiddenIds, shown, lastGroupId, loaded, byId, defaultGroupId, multiple, nameOf, setHidden, load, reset, refresh, use, create, join, rename, renewInvite, setOrder, leave }
})
