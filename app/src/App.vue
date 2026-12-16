<script setup lang="ts">
import { onMounted, onUnmounted, watch } from 'vue'
import { IonApp, IonRouterOutlet, alertController, toastController, useBackButton, useIonRouter } from '@ionic/vue'
import { App } from '@capacitor/app'
import type { PluginListenerHandle } from '@capacitor/core'
import { useRouter } from 'vue-router'
import { setUnauthorizedHandler } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { useEatsStore } from '@/stores/eats'
import { pendingInvite, setPendingInvite, useGroupsStore } from '@/stores/groups'
import { SocialAuthError, consumeCallbackUrl, describeLoginError, isAuthCallbackUrl, readCallbackUrl } from '@/services/socialAuth'
import { maskUrl, trace } from '@/services/loginTrace'
import { closeRecord, notifyError, notifyInfo, openRecord, recordSheet, setNavigator } from '@/services/recordSheet'
import { useFiltersStore } from '@/stores/filters'
import { useWishesStore } from '@/stores/wishes'
import { onMealAlertTap, onSeasonAlertTap, rescheduleSeasonAlerts, seasonNotifyChoice } from '@/services/seasonNotify'
import { mealNotifyOn, rescheduleMealAlerts } from '@/services/mealNotify'
import { tipPrefOf } from '@/services/tipPrefs'
import { onPushTap, pushOn, startPush, uploadToken } from '@/services/push'
import { applyTimeScope } from '@/services/timeScope'
import LocationIntro from '@/components/LocationIntro.vue'
import UpdateOverlay from '@/components/UpdateOverlay.vue'

const ionRouter = useIonRouter()
const router = useRouter()
const auth = useAuthStore()
const eats = useEatsStore()
const groups = useGroupsStore()
const filters = useFiltersStore()
const wishes = useWishesStore()

setNavigator((path) => { void router.push(path) })

// 로그인 토큰이 만료되면 로그인 화면으로 보낸다. 기기에 남은 기록과 보낼 것은 지우지 않는다(다시 로그인하면 올라간다).
setUnauthorizedHandler(() => {
  auth.logout()
  router.replace('/login')
})

// 로그인하면 기기에 저장해 둔 내 기록을 먼저 보여 주고, 뒤에서 서버와 맞춘다.
watch(() => auth.user?.id, (userId) => {
  if (userId === undefined) { groups.reset(); wishes.reset(); return eats.reset() }
  groups.load(userId)
  eats.load(userId)
  wishes.load(userId)
  void eats.sync()
  void wishes.sync()
}, { immediate: true })

// 초대 링크로 들어왔으면 로그인된 뒤에 그 그룹에 참여시키고, 바로 그 그룹을 보여 준다.
watch([() => auth.user?.id, pendingInvite], async ([userId, code]) => {
  if (userId === undefined || !code) return
  setPendingInvite(null)
  try {
    const group = await groups.join(code)
    filters.scope = group.id
    groups.use(group.id)
    void eats.sync()
    void wishes.sync()
    void notifyInfo(`${group.name} 그룹에 참여했어요`)
  } catch (error) {
    void notifyError(error instanceof Error ? error.message : '그룹에 참여하지 못했습니다.')
  }
}, { immediate: true })

// 토큰은 있는데 사용자 정보가 없으면(저장분이 지워진 경우) 다시 받아 온다.
if (auth.isAuthenticated && !auth.user) void auth.fetchMe().catch(() => undefined)

watch(() => eats.rejected, (message) => {
  if (!message) return
  void notifyError(`저장하지 못한 기록이 있어요: ${message}`)
  eats.rejected = null
})

// 시즌 알림 예약은 폰에 받아 둔 목록을 따라간다. 목록이 바뀌면(내가 올리거나, 그룹 사람이 올린 것을 받아 오면) 다시 잡는다.
let rescheduleTimer: ReturnType<typeof setTimeout> | undefined
// 그룹 소식 알림(푸시)을 켠 기기는 시즌 알림도 서버가 보내므로, 같은 알림이 두 번 오지 않게 폰의 예약은 비운다.
watch([() => wishes.wishes, seasonNotifyChoice, pushOn], () => {
  clearTimeout(rescheduleTimer)
  rescheduleTimer = setTimeout(() => { void rescheduleSeasonAlerts(pushOn.value ? [] : wishes.wishes) }, 1500)
}, { deep: true })
// 시즌 알림을 켜고 끄면 서버에도 알린다.
watch(seasonNotifyChoice, () => { void uploadToken() })

// 식사 알림 예약: 추천 설정(보이는 그룹)과 기록을 따라간다. 이미 기록한 시간대는 묻지 않는다.
let mealTimer: ReturnType<typeof setTimeout> | undefined
watch([() => groups.visible.map((g) => tipPrefOf(g.id)), () => eats.eats.map((e) => e.eatenAt), mealNotifyOn], ([prefs, times]) => {
  clearTimeout(mealTimer)
  mealTimer = setTimeout(() => { void rescheduleMealAlerts(prefs, times.map((t) => new Date(t))) }, 1500)
}, { deep: true, immediate: true })

watch(() => wishes.rejected, (message) => {
  if (!message) return
  void notifyError(`먹자 목록에 올리지 못한 것이 있어요: ${message}`)
  wishes.rejected = null
})

// 온라인이 되거나 앱으로 돌아오면 밀린 기록을 올린다.
const syncNow = () => {
  if (!auth.isAuthenticated || document.visibilityState !== 'visible') return
  void eats.sync()
  void wishes.sync()
}

// 시간에 맞춰 그룹 고르기: 앱을 켜서 그룹을 처음 읽었을 때와 다른 앱에서 돌아왔을 때만 확인한다.
let scopeChecked = false
watch(() => groups.visible.length, (n) => {
  if (scopeChecked || !n || !auth.isAuthenticated) return
  scopeChecked = true
  applyTimeScope()
}, { immediate: true })
const checkScopeOnReturn = () => { if (document.visibilityState === 'visible' && auth.isAuthenticated) applyTimeScope() }

// 하드웨어 뒤로가기: 시트가 열려 있으면 시트를 닫고, 더 갈 곳이 없으면 "한 번 더 누르면 종료".
let lastBackPress = 0
useBackButton(-1, () => {
  if (recordSheet.open) return closeRecord()
  if (ionRouter.canGoBack()) return
  const now = Date.now()
  if (now - lastBackPress < 2000) return void App.exitApp()
  lastBackPress = now
  void toastController.create({ message: '한 번 더 누르면 종료됩니다', duration: 1500, position: 'bottom' }).then((t) => t.present())
})

// 소셜 로그인 딥링크를 받는 유일한 창구(house-item 과 같은 방식).
// signInWith() 가 기다리는 중이면 그쪽으로 넘기고, 대기자가 없을 때(앱이 다시 켜진 경우)만 여기서 마무리한다.
let urlListener: PluginListenerHandle | null = null
let stopAlertTap = () => {}
let stopMealTap = () => {}
let stopPushTap = () => {}
// 그룹 소식 알림: 로그인돼 있으면 앱을 켤 때 기기 토큰을 다시 올린다.
watch(() => auth.user?.id, (id) => { if (id !== undefined) void startPush() }, { immediate: true })
let lastHandledUrl = ''

async function handleDeepLink(url: string) {
  trace('앱이 주소를 받음', maskUrl(url))
  // 초대 링크: com.oureatmap.app://join?code=XXXX
  const invite = /^com\.oureatmap\.app:\/\/join\b.*[?&]code=([^&#]+)/i.exec(url)
  if (invite) { setPendingInvite(decodeURIComponent(invite[1])); router.replace('/tabs/groups'); return }
  if (!isAuthCallbackUrl(url)) return void trace('로그인 결과 주소가 아니라서 넘김')
  if (url === lastHandledUrl) return void trace('이미 처리한 주소라서 넘김')
  lastHandledUrl = url
  if (consumeCallbackUrl(url)) return
  trace('기다리는 로그인이 없어 앱이 직접 처리')
  try {
    await auth.applyToken(readCallbackUrl(url))
    router.replace('/tabs/home')
  } catch (error) {
    trace('직접 처리 실패', error)
    // 기다리던 로그인 화면이 없으므로(앱이 다시 켜졌거나 기다리다 그만둔 경우) 여기서 알린다.
    if (error instanceof SocialAuthError && error.code === 'ACCESS_DENIED') return
    const { title, message } = describeLoginError(error)
    void alertController.create({ header: title, message, buttons: ['확인'] }).then((a) => a.present())
  }
}

onMounted(async () => {
  window.addEventListener('online', syncNow)
  document.addEventListener('visibilitychange', syncNow)
  document.addEventListener('visibilitychange', checkScopeOnReturn)
  // 로그인 결과(딥링크)를 받는 리스너를 가장 먼저 건다. 다른 준비가 실패하거나 늦어져도 로그인은 되어야 한다.
  // (전에는 알림 리스너 다음에 걸어서, 알림 쪽이 멈추면 로그인 결과를 받을 곳이 없었다)
  try {
    urlListener = await App.addListener('appUrlOpen', ({ url }) => void handleDeepLink(url))
    trace('주소 받을 준비 됨')
  } catch (error) {
    trace('주소 받을 준비 실패', error)
  }
  // 앱이 꺼진 상태에서 딥링크로 켜지면 리스너를 걸기 전에 이벤트가 지나간다.
  try {
    const launch = await App.getLaunchUrl()
    if (launch?.url) await handleDeepLink(launch.url)
  } catch (error) {
    trace('시작 주소 확인 실패', error)
  }
  // 시즌 알림을 누르면 먹자 탭의 시즌먹자로 간다.
  try {
    // 그룹 소식 알림(푸시)을 누르면 그 그룹의 먹자 목록을 보여 준다.
    stopPushTap = await onPushTap((data) => {
      if (data.open !== 'wish') return
      if (data.groupId && groups.shown(data.groupId)) filters.scope = data.groupId
      localStorage.setItem('oem_wish_tab', data.tab === 'season' ? 'season' : 'later')
      void wishes.sync()
      router.replace('/tabs/wish')
    })
    // 식사 알림을 누르면 홈에서 기록 시트를 연다(위치로 "여기가 맞나요?"를 묻는다).
    stopMealTap = await onMealAlertTap(() => { router.replace('/tabs/home'); openRecord() })
    stopAlertTap = await onSeasonAlertTap(() => { localStorage.setItem('oem_wish_tab', 'season'); router.replace('/tabs/wish') })
  } catch (error) {
    trace('알림 준비 실패', error)
  }
})

onUnmounted(() => {
  window.removeEventListener('online', syncNow)
  document.removeEventListener('visibilitychange', syncNow)
  document.removeEventListener('visibilitychange', checkScopeOnReturn)
  void urlListener?.remove()
  stopAlertTap()
  stopMealTap()
  stopPushTap()
})
</script>

<template>
  <ion-app>
    <ion-router-outlet />
    <!-- 위치 안내는 홈·기록 시트·설정 어디서든 띄우므로 앱에 하나만 둔다. -->
    <LocationIntro />
    <!-- 켤 때 새 버전이 있으면 받는 동안 화면을 덮는다. -->
    <UpdateOverlay />
  </ion-app>
</template>
