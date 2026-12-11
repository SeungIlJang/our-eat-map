// 그룹별 추천 설정. 서버에 저장해 기기를 바꿔도 유지된다(내 취향이라 다른 구성원과 나누지 않는다).
// 기기에도 사본을 둬서 바로 바뀌고 오프라인에서도 쓴다. 아직 못 올린 그룹은 따로 적어 두었다가 다음에 올린다.
import { ref } from 'vue'
import { api } from '@/api'
import type { Group } from '@/types'
import { DEFAULT_TIP_PREF, cleanTipPref, type TipPref } from '@/lib/tipPrefs'
import { pendingAfterSync } from '@/lib/tipSync'

const KEY = 'oem_tip_prefs'
const DIRTY_KEY = 'oem_tip_prefs_dirty'
const read = (): Record<string, TipPref> => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}')
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([id, p]) => [id, cleanTipPref(p)])) : {}
  } catch { return {} }
}
const readDirty = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(DIRTY_KEY) || '[]')
    return Array.isArray(v) ? v.filter((id) => typeof id === 'string') : []
  } catch { return [] }
}
const prefs = ref<Record<string, TipPref>>(read())
let dirty = new Set(readDirty()) // 서버에 아직 못 올린 그룹

const save = () => {
  localStorage.setItem(KEY, JSON.stringify(prefs.value))
  localStorage.setItem(DIRTY_KEY, JSON.stringify([...dirty]))
}

/** 서버에 올린다. 실패하면(오프라인 등) 표시를 남겨 두고 다음 동기화 때 다시 올린다. */
async function push(groupId: string) {
  const sent = prefs.value[groupId]
  if (!sent) return
  try {
    await api.setTipPref(groupId, sent)
    // 올리는 사이에 또 바꿨으면 그 값은 그쪽 요청이 올린다.
    if (prefs.value[groupId] === sent) { dirty.delete(groupId); save() }
  } catch { /* 다음에 다시 */ }
}

// 한 번에 하나씩 올려, 연달아 바꿔도 마지막 값이 마지막에 저장되게 한다.
let queue: Promise<void> = Promise.resolve()
const enqueue = (groupId: string) => { queue = queue.then(() => push(groupId)) }

export const tipPrefOf = (groupId: string): TipPref => prefs.value[groupId] ?? DEFAULT_TIP_PREF
export function setTipPref(groupId: string, pref: TipPref) {
  prefs.value = { ...prefs.value, [groupId]: cleanTipPref(pref) }
  dirty.add(groupId)
  save()
  enqueue(groupId)
}

/** 서버에서 그룹 목록을 받아 온 뒤: 서버 값을 기기에 맞추고, 못 올린 설정(예전에 기기에만 둔 것 포함)을 올린다. */
export function syncTipPrefs(groups: Group[]) {
  const next = pendingAfterSync(groups.map((g) => ({ id: g.id, tipPref: g.tipPref })), prefs.value, dirty)
  prefs.value = Object.fromEntries(Object.entries(next.prefs).map(([id, p]) => [id, cleanTipPref(p)]))
  dirty = new Set(next.upload)
  save()
  for (const id of next.upload) enqueue(id)
}
