// 그룹별 추천 설정을 이 기기에 기억한다(내 취향이라 다른 구성원과 나누지 않는다).
import { ref } from 'vue'
import { DEFAULT_TIP_PREF, cleanTipPref, type TipPref } from '@/lib/tipPrefs'

const KEY = 'oem_tip_prefs'
const read = (): Record<string, TipPref> => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}')
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([id, p]) => [id, cleanTipPref(p)])) : {}
  } catch { return {} }
}
const prefs = ref<Record<string, TipPref>>(read())

export const tipPrefOf = (groupId: string): TipPref => prefs.value[groupId] ?? DEFAULT_TIP_PREF
export function setTipPref(groupId: string, pref: TipPref) {
  prefs.value = { ...prefs.value, [groupId]: cleanTipPref(pref) }
  localStorage.setItem(KEY, JSON.stringify(prefs.value))
}
