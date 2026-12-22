<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonPage, IonTitle, IonToolbar, alertController } from '@ionic/vue'
import { api } from '@/api'
import { relativeDay, timeOfDay } from '@/lib/datetime'
import { locationChoice, setLocationChoice } from '@/services/location'
import { locationIntro, notifyError, notifyInfo } from '@/services/recordSheet'
import { resetCoach } from '@/services/coach'
import { forgetLastProvider } from '@/services/socialAuth'
import { APP_VERSION, BUILD_ID, pendingUpdate } from '@/services/liveUpdate'
import { versionLabel } from '@/lib/liveUpdate'
import { useAuthStore } from '@/stores/auth'
import { useEatsStore } from '@/stores/eats'
import { useWishesStore } from '@/stores/wishes'
import { tipNotifyOn, turnOffTipNotify, turnOnTipNotify } from '@/services/tipNotify'
import { mealNotifyOn, turnOffMealNotify, turnOnMealNotify } from '@/services/mealNotify'
import { NOTIFY_DENIED_HELP, canNotify, seasonNotifyChoice, turnOffSeasonNotify, turnOnSeasonNotify } from '@/services/seasonNotify'

const router = useRouter()
const auth = useAuthStore()
const store = useEatsStore()

async function enableTipNotify() {
  const result = await turnOnTipNotify()
  if (result === 'denied') void notifyError(NOTIFY_DENIED_HELP)
  else if (result === 'web') void notifyInfo('켜 두었어요. 실제 알림은 폰 앱에서 옵니다.')
}
async function enableMealNotify() {
  const result = await turnOnMealNotify()
  if (result === 'denied') void notifyError(NOTIFY_DENIED_HELP)
  else if (result === 'web') void notifyInfo('켜 두었어요. 실제 알림은 폰 앱에서 옵니다.')
}
async function enableNotify() {
  const result = await turnOnSeasonNotify(useWishesStore().wishes)
  if (result === 'denied') void notifyError(NOTIFY_DENIED_HELP)
}

const syncText = computed(() => {
  if (store.syncing) return '동기화하는 중…'
  if (store.lastSyncedAt === null) return '아직 서버와 맞춘 적이 없어요'
  const iso = new Date(store.lastSyncedAt).toISOString()
  return `마지막 동기화: ${relativeDay(iso)} ${timeOfDay(iso)}`
})

async function confirm(header: string, message: string, action: string) {
  const alert = await alertController.create({ header, message, buttons: [{ text: '취소', role: 'cancel' }, { text: action, role: 'destructive' }] })
  await alert.present()
  return (await alert.onDidDismiss()).role === 'destructive'
}

async function logout() {
  // 아직 올라가지 않은 기록은 기기에 남아 있고, 같은 계정으로 다시 로그인하면 올라간다.
  const waiting = store.outbox.length
  if (waiting && !(await confirm('로그아웃', `아직 서버에 올라가지 않은 기록이 ${waiting}건 있어요. 이 기기에 남겨 두고, 다시 로그인하면 올립니다.`, '로그아웃'))) return
  auth.logout()
  router.replace('/login')
}

async function deleteAccount() {
  if (!(await confirm('계정 삭제', '내가 남긴 기록이 모두 지워집니다. 함께 쓰는 그룹에 내가 남긴 기록도 다른 구성원의 화면에서 사라지고, 나만 있던 그룹은 그룹째 지워집니다. 함께 쓰는 그룹의 먹자 목록에 올린 것은 그룹에 남습니다. 되돌릴 수 없어요. 정말 삭제할까요?', '삭제'))) return
  try {
    await api.deleteAccount()
  } catch (error) {
    return void notifyError(error instanceof Error ? error.message : '계정을 삭제하지 못했습니다.')
  }
  const userId = auth.user?.id
  if (userId !== undefined) localStorage.removeItem(`oem_data_v1_${userId}`)
  forgetLastProvider()
  auth.logout()
  router.replace('/login')
}
</script>

<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button default-href="/tabs/home" text="" /></ion-buttons>
        <ion-title>설정</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="page">
        <div class="card">
          <div class="label">계정</div>
          <div class="value">{{ auth.user?.name ?? '…' }}</div>
        </div>

        <div class="card row">
          <div class="grow">
            <div class="label">사용법</div>
            <div class="muted">기록하기, 추천받기, 같이 쓰기를 상황별로 알려드려요.</div>
          </div>
          <ion-button fill="outline" router-link="/guide">보기</ion-button>
        </div>

        <div class="card row">
          <div class="grow">
            <div class="label">위치</div>
            <div class="muted">{{ locationChoice === 'allowed' ? '기록할 때 주변 가게를 먼저 보여드려요.' : '꺼져 있어요. 검색과 직접 입력으로 기록할 수 있어요.' }}</div>
          </div>
          <ion-button v-if="locationChoice === 'allowed'" fill="outline" color="medium" @click="setLocationChoice('later')">끄기</ion-button>
          <ion-button v-else fill="outline" @click="locationIntro.open = true">켜기</ion-button>
        </div>

        <div class="card row">
          <div class="grow">
            <div class="label">시즌 알림</div>
            <div class="muted">{{ seasonNotifyChoice === 'on' ? '시즌먹자의 철이 시작되는 달 1일 오전에 알려드려요.' : '꺼져 있어요. 켜면 철이 시작될 때 알려드려요.' }}<template v-if="!canNotify"> 실제 알림은 폰 앱에서 옵니다.</template></div>
          </div>
          <ion-button v-if="seasonNotifyChoice === 'on'" fill="outline" color="medium" @click="turnOffSeasonNotify()">끄기</ion-button>
          <ion-button v-else fill="outline" @click="enableNotify">켜기</ion-button>
        </div>

        <div class="card row">
          <div class="grow">
            <div class="label">추천 알림</div>
            <div class="muted">{{ tipNotifyOn ? '그룹 추천 설정의 시간대(아침 7시 반 · 점심 11시 반 · 저녁 5시 반)에 “뭐 먹지?”를 알려드려요. 누르면 지금 먹을 만한 곳을 바로 추천해요. 앱을 일주일 넘게 열지 않으면 알림이 멈춰요.' : '꺼져 있어요. 켜면 식사 시간 전에 추천을 받아 보라고 알려드려요.' }}<template v-if="!canNotify"> 실제 알림은 폰 앱에서 옵니다.</template></div>
          </div>
          <ion-button v-if="tipNotifyOn" fill="outline" color="medium" @click="turnOffTipNotify()">끄기</ion-button>
          <ion-button v-else fill="outline" @click="enableTipNotify">켜기</ion-button>
        </div>

        <div class="card row">
          <div class="grow">
            <div class="label">식사 알림</div>
            <div class="muted">{{ mealNotifyOn ? '그룹 추천 설정의 시간대(아침 9시 · 점심 1시 · 저녁 7시 반)에 “맛있게 드셨나요?”를 알려드려요. 누르면 지금 있는 식당을 찾아 바로 기록해요. 그 시간대에 이미 기록했으면 알리지 않아요.' : '꺼져 있어요. 켜면 식사 시간에 기록을 잊지 않게 알려드려요.' }}<template v-if="!canNotify"> 실제 알림은 폰 앱에서 옵니다.</template></div>
          </div>
          <ion-button v-if="mealNotifyOn" fill="outline" color="medium" @click="turnOffMealNotify()">끄기</ion-button>
          <ion-button v-else fill="outline" @click="enableMealNotify">켜기</ion-button>
        </div>

        <div class="card row">
          <div class="grow">
            <div class="label">기능 안내</div>
            <div class="muted">화면마다 한 번씩 나오는 안내 말풍선을 처음부터 다시 봐요.</div>
          </div>
          <ion-button fill="outline" @click="resetCoach(); notifyInfo('안내를 다시 보여 드릴게요')">다시 보기</ion-button>
        </div>

        <div class="card row">
          <div class="grow">
            <div class="label">동기화</div>
            <div class="muted">{{ syncText }}<template v-if="store.outbox.length"> · 대기 {{ store.outbox.length }}건</template></div>
            <div v-if="store.syncError" class="error" role="alert">{{ store.syncError }}</div>
          </div>
          <ion-button fill="outline" :disabled="store.syncing" @click="store.sync()">지금 동기화</ion-button>
        </div>

        <div class="card">
          <div class="label">버전</div>
          <div class="muted">{{ versionLabel(APP_VERSION, BUILD_ID) }}</div>
          <div v-if="pendingUpdate" class="muted">새 버전 {{ pendingUpdate }}을 받아 두었어요. 앱을 다시 켜면 적용됩니다.</div>
        </div>

        <ion-button expand="block" fill="outline" color="medium" @click="logout">로그아웃</ion-button>
        <ion-button expand="block" fill="clear" color="danger" @click="deleteAccount">계정 삭제</ion-button>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.page { max-width: 640px; margin: 0 auto; padding: 8px 16px 40px; display: grid; gap: 10px; }
ion-title { font-weight: 800; font-size: 20px; }
.row { display: flex; align-items: center; gap: 12px; }
.grow { flex: 1; }
.label { font-weight: 700; }
.value { font-size: 17px; margin-top: 2px; }
.error { color: var(--ion-color-danger); font-size: 14px; margin-top: 4px; }
ion-button { min-height: 44px; }
</style>
