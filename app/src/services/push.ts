// 그룹 소식 알림(푸시): 같은 그룹 사람이 먹자에 올리면 서버가 보내는 알림. 공식 @capacitor/push-notifications(MIT)를 쓴다.
// 시즌·식사 알림(폰이 스스로 띄우는 예약 알림)과 달리 서버와 구글(FCM)을 거친다.
// 푸시 플러그인이 든 설치본에서만 보인다(예전 설치본·아이폰·PC 브라우저에서는 메뉴 자체가 나오지 않는다).
import { ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import { api } from '@/api'
import { seasonNotifyChoice } from '@/services/seasonNotify'

const CHOICE_KEY = 'oem_push'
const TOKEN_KEY = 'oem_push_token'

/** 이 설치본에서 푸시를 쓸 수 있는가. 아이폰은 아직 넣지 않았다. */
export const canPush = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('PushNotifications')
/** 그룹 소식 알림을 받을지. 기본은 끔(설정에서 켠다). */
export const pushOn = ref(localStorage.getItem(CHOICE_KEY) === 'on')

// 주의: 플러그인 객체(Proxy)를 async 함수에서 그대로 돌려주면 await 가 끝나지 않는다(liveUpdate.ts 의 설명 참고). 모듈을 돌려준다.
const plugin = () => import('@capacitor/push-notifications')

let listening = false
/** 구글이 내준 기기 토큰을 서버에 올린다. 토큰은 바뀔 수 있어 앱을 켤 때마다 다시 받는다. */
async function listen() {
  if (listening) return
  listening = true
  const { PushNotifications: push } = await plugin()
  await push.addListener('registration', ({ value }) => {
    localStorage.setItem(TOKEN_KEY, value)
    void uploadToken()
  })
  await push.addListener('registrationError', (error) => { console.warn('push: registration failed', error) })
}

/** 서버에 이 기기를 올린다. 시즌 알림을 켰는지도 같이 알려, 켠 기기에만 시즌 푸시가 오게 한다. */
export async function uploadToken() {
  const token = localStorage.getItem(TOKEN_KEY)
  if (!token || !pushOn.value) return
  await api.setPushToken(token, seasonNotifyChoice.value === 'on').catch(() => undefined)
}

/** 앱을 켰을 때: 켜 둔 상태면 토큰을 다시 받아 서버에 올린다. */
export async function startPush() {
  if (!canPush || !pushOn.value) return
  try {
    const { PushNotifications: push } = await plugin()
    if ((await push.checkPermissions()).receive !== 'granted') return
    await listen()
    await push.register()
  } catch (error) { console.warn('push: start failed', error) }
}

/** 켜기. 'denied' 면 폰 설정에서 알림을 허용해야 한다. */
export async function turnOnPush(): Promise<'on' | 'denied' | 'unavailable'> {
  if (!canPush) return 'unavailable'
  const { PushNotifications: push } = await plugin()
  let permission = await push.checkPermissions()
  if (permission.receive !== 'granted') permission = await push.requestPermissions()
  if (permission.receive !== 'granted') { setOn(false); return 'denied' }
  setOn(true)
  await listen()
  await push.register()
  return 'on'
}

/** 끄기·로그아웃: 서버에 올려 둔 이 기기의 토큰을 지운다. */
export async function forgetPushToken() {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) await api.deletePushToken(token).catch(() => undefined)
}
export async function turnOffPush() {
  setOn(false)
  await forgetPushToken()
}

function setOn(on: boolean) {
  pushOn.value = on
  localStorage.setItem(CHOICE_KEY, on ? 'on' : 'off')
}

/** 알림을 눌러 앱이 열렸을 때. data 는 서버가 넣은 값(open, groupId, tab). */
export async function onPushTap(open: (data: Record<string, string>) => void): Promise<() => void> {
  if (!canPush) return () => {}
  const handle = await (await plugin()).PushNotifications.addListener('pushNotificationActionPerformed', (event) => {
    open((event.notification.data ?? {}) as Record<string, string>)
  })
  return () => { void handle.remove() }
}
