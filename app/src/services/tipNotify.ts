// 추천 알림 예약. 식사·시즌 알림처럼 폰이 스스로 띄우는 예약 알림이다(서버·위치를 쓰지 않는다). PC 브라우저에서는 예약하지 않는다.
// 추천 설정·그룹·기록이 바뀌면 다시 잡는다(그 시간대에 이미 먹었다고 기록했으면 알리지 않는다).
import { ref } from 'vue'
import { TIP_ID_MAX, TIP_ID_MIN, tipAlertText, tipAlerts } from '@/lib/tipNotify'
import type { TipPref } from '@/lib/tipPrefs'
import { canNotify } from '@/services/seasonNotify'

const CHOICE_KEY = 'oem_tip_notify'
/** 추천 알림을 받을지. 기본은 끔(설정에서 켠다). */
export const tipNotifyOn = ref(localStorage.getItem(CHOICE_KEY) === 'on')
/** 알림을 눌러 들어왔을 때 홈의 "지금 뭐 먹지?"를 열어 달라는 표시. 홈이 아직 뜨지 않았어도 남아 있다가 뜨면 열린다. */
export const instantRequested = ref(false)

const plugin = () => import('@capacitor/local-notifications')

async function clearScheduled() {
  const { LocalNotifications: notifications } = await plugin()
  const pending = (await notifications.getPending()).notifications.filter((n) => n.id >= TIP_ID_MIN && n.id <= TIP_ID_MAX)
  if (pending.length) await notifications.cancel({ notifications: pending.map((n) => ({ id: n.id })) })
}

let queue: Promise<unknown> = Promise.resolve()

export function rescheduleTipAlerts(prefs: TipPref[], eatenAt: Date[]): Promise<void> {
  if (!canNotify) return Promise.resolve()
  const run = queue.then(async () => {
    const { LocalNotifications: notifications } = await plugin()
    await clearScheduled()
    if (!tipNotifyOn.value) return
    if ((await notifications.checkPermissions()).display !== 'granted') return
    const alerts = tipAlerts(prefs, eatenAt, new Date())
    if (!alerts.length) return
    await notifications.schedule({
      notifications: alerts.map((a) => ({ id: a.id, ...tipAlertText(a.time), schedule: { at: a.at, allowWhileIdle: true }, extra: { open: 'tip' } })),
    })
  }).catch((error) => { console.warn('tip notify: schedule failed', error) })
  queue = run
  return run
}

/** 켜기: 알림 권한을 묻는다. 'denied' 면 폰 설정에서 허용해야 한다. */
export async function turnOnTipNotify(): Promise<'on' | 'denied' | 'web'> {
  if (canNotify) {
    const { LocalNotifications: notifications } = await plugin()
    let permission = await notifications.checkPermissions()
    if (permission.display !== 'granted') permission = await notifications.requestPermissions()
    if (permission.display !== 'granted') { setOn(false); return 'denied' }
  }
  setOn(true)
  return canNotify ? 'on' : 'web'
}

export async function turnOffTipNotify() {
  setOn(false)
  if (canNotify) await queue.then(clearScheduled).catch(() => undefined)
}

function setOn(on: boolean) {
  tipNotifyOn.value = on
  localStorage.setItem(CHOICE_KEY, on ? 'on' : 'off')
}
