// 식사 알림 예약. 시즌 알림처럼 폰이 스스로 띄우는 예약 알림이고(서버·위치를 쓰지 않는다), PC 브라우저에서는 예약하지 않는다.
// 추천 설정·그룹·기록이 바뀌면 다시 잡는다(이미 기록한 시간대는 묻지 않는다).
import { ref } from 'vue'
import { MEAL_ID_MAX, MEAL_ID_MIN, mealAlertText, mealAlerts } from '@/lib/mealNotify'
import type { TipPref } from '@/lib/tipPrefs'
import { canNotify } from '@/services/seasonNotify'

const CHOICE_KEY = 'oem_meal_notify'
/** 식사 알림을 받을지. 기본은 끔(설정에서 켠다). */
export const mealNotifyOn = ref(localStorage.getItem(CHOICE_KEY) === 'on')

const plugin = () => import('@capacitor/local-notifications')

async function clearScheduled() {
  const { LocalNotifications: notifications } = await plugin()
  const pending = (await notifications.getPending()).notifications.filter((n) => n.id >= MEAL_ID_MIN && n.id <= MEAL_ID_MAX)
  if (pending.length) await notifications.cancel({ notifications: pending.map((n) => ({ id: n.id })) })
}

let queue: Promise<unknown> = Promise.resolve()

export function rescheduleMealAlerts(prefs: TipPref[], eatenAt: Date[]): Promise<void> {
  if (!canNotify) return Promise.resolve()
  const run = queue.then(async () => {
    const { LocalNotifications: notifications } = await plugin()
    await clearScheduled()
    if (!mealNotifyOn.value) return
    if ((await notifications.checkPermissions()).display !== 'granted') return
    const alerts = mealAlerts(prefs, eatenAt, new Date())
    if (!alerts.length) return
    await notifications.schedule({
      notifications: alerts.map((a) => ({ id: a.id, ...mealAlertText(a.time), schedule: { at: a.at, allowWhileIdle: true }, extra: { open: 'record' } })),
    })
  }).catch((error) => { console.warn('meal notify: schedule failed', error) })
  queue = run
  return run
}

/** 켜기: 알림 권한을 묻는다. 'denied' 면 폰 설정에서 허용해야 한다. */
export async function turnOnMealNotify(): Promise<'on' | 'denied' | 'web'> {
  if (canNotify) {
    const { LocalNotifications: notifications } = await plugin()
    let permission = await notifications.checkPermissions()
    if (permission.display !== 'granted') permission = await notifications.requestPermissions()
    if (permission.display !== 'granted') { setOn(false); return 'denied' }
  }
  setOn(true)
  return canNotify ? 'on' : 'web'
}

export async function turnOffMealNotify() {
  setOn(false)
  if (canNotify) await queue.then(clearScheduled).catch(() => undefined)
}

function setOn(on: boolean) {
  mealNotifyOn.value = on
  localStorage.setItem(CHOICE_KEY, on ? 'on' : 'off')
}
