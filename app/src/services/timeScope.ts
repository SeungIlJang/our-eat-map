// 시간에 맞춰 그룹 자동 선택. 앱을 켤 때와 다른 앱에서 돌아올 때만 확인하고, 쓰는 도중에는 바꾸지 않는다.
// 칩을 직접 바꾸면 그 시간대가 끝날 때까지는 자동으로 바꾸지 않는다.
import { ref, watch } from 'vue'
import { nextScope, timeLabel, timeSlot } from '@/lib/timeScope'
import { tipPrefOf } from '@/services/tipPrefs'
import { notifyAction, recordSheet } from '@/services/recordSheet'
import { useFiltersStore } from '@/stores/filters'
import { useGroupsStore } from '@/stores/groups'

const ENABLED_KEY = 'oem_time_scope'
const MANUAL_KEY = 'oem_scope_manual'

/** 그룹 화면의 "시간에 맞춰 그룹 자동 선택". 기본은 켬. */
export const timeScopeOn = ref(localStorage.getItem(ENABLED_KEY) !== 'off')
export function setTimeScopeOn(on: boolean) {
  timeScopeOn.value = on
  localStorage.setItem(ENABLED_KEY, on ? 'on' : 'off')
}

let auto = false // 자동으로 바꾸는 중(직접 고른 것으로 치지 않는다)
let watching = false

/** 칩이 바뀌는 것을 지켜보다가, 자동으로 바꾼 것이 아니면 "이 시간대에 직접 고름"으로 적어 둔다. */
function watchManual() {
  if (watching) return
  watching = true
  const filters = useFiltersStore()
  watch(() => filters.scope, () => {
    if (auto) return
    localStorage.setItem(MANUAL_KEY, timeSlot(new Date()))
  }, { flush: 'sync' })
}

/** 지금 시간에 맞는 그룹으로 칩을 바꾼다. 바꿨으면 한 번 알리고 되돌릴 수 있게 한다. */
export function applyTimeScope(now = new Date()) {
  watchManual()
  if (recordSheet.open) return // 기록하는 중에는 건드리지 않는다
  const filters = useFiltersStore()
  const groups = useGroupsStore()
  const list = groups.visible.map((g) => ({ id: g.id, pref: tipPrefOf(g.id) }))
  const id = nextScope({ current: filters.scope, groups: list, now, manualSlot: localStorage.getItem(MANUAL_KEY), enabled: timeScopeOn.value })
  if (!id) return
  const before = filters.scope
  const group = groups.visible.find((g) => g.id === id)
  auto = true
  filters.scope = id
  auto = false
  void notifyAction(`${timeLabel(tipPrefOf(id), now)}이라 ${group?.name ?? ''} 그룹을 보여 드려요`, [
    { text: '되돌리기', handler: () => { filters.scope = before } },
  ])
}
