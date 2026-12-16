// 시즌 알림: 시즌먹자의 철이 시작하는 달 1일 오전에 폰 알림을 띄운다.
//
// 서버에서 보내는 알림이 아니라, 폰이 스스로 정해진 날에 띄우는 예약 알림이다(인터넷이 없어도 온다).
// 그래서 목록이 바뀔 때마다 이 폰에 받아 둔 시즌먹자를 기준으로 예약을 다시 잡는다.
// 같은 그룹 사람이 올린 것도, 내 폰이 그 목록을 한 번 받아 오면 예약된다.
// PC 브라우저(개발용)에서는 예약하지 않는다.
import { ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import { seasonAlertText, seasonAlerts } from '@/lib/wishes'
import type { Wish } from '@/types'

const CHOICE_KEY = 'oem_season_notify'
export type NotifyChoice = 'on' | 'off'

/** 시즌 알림을 받을지. null 이면 아직 물어보지 않았다(시즌먹자를 처음 올릴 때 설명과 함께 묻는다). */
export const seasonNotifyChoice = ref<NotifyChoice | null>((['on', 'off'] as const).find((v) => v === localStorage.getItem(CHOICE_KEY)) ?? null)

export const canNotify = Capacitor.isNativePlatform()
/** 알림 권한을 거부했을 때의 안내. 설정 앱의 메뉴 이름이 아이폰과 안드로이드에서 다르다. */
export const NOTIFY_DENIED_HELP = Capacitor.getPlatform() === 'ios'
  ? '알림 권한이 꺼져 있어요. 설정 → 앱 → 모두의 먹지도 → 알림에서 허용해 주세요.'
  : '알림 권한이 꺼져 있어요. 폰 설정 → 앱 → 모두의 먹지도 → 알림에서 허용해 주세요.'
const ID_MIN = 7_000_000
const ID_MAX = 7_999_999

// 주의: 플러그인 객체(Proxy)를 async 함수에서 그대로 돌려주면 await 가 끝나지 않는다(liveUpdate.ts 의 설명 참고). 모듈을 돌려준다.
const plugin = () => import('@capacitor/local-notifications')

async function clearScheduled() {
  const { LocalNotifications: notifications } = await plugin()
  const pending = (await notifications.getPending()).notifications.filter((n) => n.id >= ID_MIN && n.id <= ID_MAX)
  if (pending.length) await notifications.cancel({ notifications: pending.map((n) => ({ id: n.id })) })
}

let queue: Promise<unknown> = Promise.resolve()

/** 지금 목록에 맞춰 예약을 다시 잡는다. 꺼져 있으면 잡아 둔 것을 모두 지운다. */
export function rescheduleSeasonAlerts(wishes: Wish[]): Promise<void> {
  if (!canNotify) return Promise.resolve()
  const snapshot = JSON.parse(JSON.stringify(wishes)) as Wish[]
  const run = queue.then(async () => {
    const { LocalNotifications: notifications } = await plugin()
    await clearScheduled()
    if (seasonNotifyChoice.value !== 'on') return
    if ((await notifications.checkPermissions()).display !== 'granted') return
    const alerts = seasonAlerts(snapshot, new Date())
    if (!alerts.length) return
    await notifications.schedule({
      notifications: alerts.map((alert) => ({
        id: alert.id,
        ...seasonAlertText(alert),
        schedule: { at: alert.at, allowWhileIdle: true },
        extra: { open: 'season' },
      })),
    })
  }).catch((error) => { console.warn('season notify: schedule failed', error) })
  queue = run
  return run
}

/**
 * 알림 켜기. 폰의 알림 권한을 묻고, 허용하면 예약한다.
 * 돌려주는 값: 'on' 켜짐 / 'denied' 권한을 거부함(폰 설정에서 허용해야 한다) / 'web' PC 브라우저라 예약은 안 됨.
 */
export async function turnOnSeasonNotify(wishes: Wish[]): Promise<'on' | 'denied' | 'web'> {
  if (canNotify) {
    const { LocalNotifications: notifications } = await plugin()
    let permission = await notifications.checkPermissions()
    if (permission.display !== 'granted') permission = await notifications.requestPermissions()
    if (permission.display !== 'granted') {
      setChoice('off')
      return 'denied'
    }
  }
  setChoice('on')
  await rescheduleSeasonAlerts(wishes)
  return canNotify ? 'on' : 'web'
}

export async function turnOffSeasonNotify() {
  setChoice('off')
  if (canNotify) await queue.then(clearScheduled).catch(() => undefined)
}

function setChoice(choice: NotifyChoice) {
  seasonNotifyChoice.value = choice
  localStorage.setItem(CHOICE_KEY, choice)
}

/** 알림을 눌러 앱이 열리면 먹자 탭의 시즌먹자를 보여 준다. */
export async function onSeasonAlertTap(open: () => void): Promise<() => void> {
  if (!canNotify) return () => {}
  const handle = await (await plugin()).LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    if (event.notification.extra?.open === 'season') open()
  })
  return () => { void handle.remove() }
}

/** 추천 알림을 눌러 앱이 열리면 홈의 "지금 뭐 먹지?"를 연다. */
export async function onTipAlertTap(open: () => void): Promise<() => void> {
  if (!canNotify) return () => {}
  const handle = await (await plugin()).LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    if (event.notification.extra?.open === 'tip') open()
  })
  return () => { void handle.remove() }
}

/** 식사 알림을 눌러 앱이 열리면 기록 시트를 연다. */
export async function onMealAlertTap(open: () => void): Promise<() => void> {
  if (!canNotify) return () => {}
  const handle = await (await plugin()).LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    if (event.notification.extra?.open === 'record') open()
  })
  return () => { void handle.remove() }
}
