// 오늘 먹기로 한 곳을 이 기기에 기억한다(한 번에 하나, 날이 바뀌면 사라진다. 다른 구성원에게는 보이지 않는다).
import { ref } from 'vue'
import { dayKey, readTodayPick, type TodayPick } from '@/lib/todayPick'
import { notifyInfo } from '@/services/recordSheet'

const KEY = 'oem_today_pick'
export const todayPick = ref<TodayPick | null>(readTodayPick(localStorage.getItem(KEY), new Date()))

/** 날이 바뀌었는지 다시 본다(홈을 다시 열 때). */
export function refreshTodayPick() {
  todayPick.value = readTodayPick(localStorage.getItem(KEY), new Date())
}

/** 여기로 정했어요. 이미 정한 것이 있으면 바꾼다. */
export function decideToday(pick: Omit<TodayPick, 'day'>) {
  todayPick.value = { ...pick, day: dayKey(new Date()) }
  localStorage.setItem(KEY, JSON.stringify(todayPick.value))
  void notifyInfo(`오늘은 ${pick.title}! 먹고 나서 홈 맨 위의 “먹었어요”를 눌러 주세요.`)
}

export function clearTodayPick() {
  todayPick.value = null
  localStorage.removeItem(KEY)
}
