<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { IonButton, IonContent, IonIcon, IonPage, IonSpinner, alertController } from '@ionic/vue'
import { chatbubbleEllipses, logoGoogle } from 'ionicons/icons'
import { useAuthStore } from '@/stores/auth'
import { APP_VERSION, BUILD_ID } from '@/services/liveUpdate'
import { versionLabel } from '@/lib/liveUpdate'
import { PROVIDER_LABEL, SocialAuthError, describeLoginError, getLastProvider, type SocialProvider } from '@/services/socialAuth'

const router = useRouter()
const auth = useAuthStore()
const isDev = import.meta.env.DEV

// 지난번에 로그인한 방식. 다른 방식으로 들어가 계정이 둘로 나뉘지 않도록 그 버튼을 맨 위에 두고 "최근 사용"을 붙인다.
const lastProvider = getLastProvider()
const BUTTONS: Record<SocialProvider, { label: string; icon: string }> = {
  kakao: { label: '카카오로 시작하기', icon: chatbubbleEllipses },
  google: { label: 'Google로 시작하기', icon: logoGoogle },
}
const providers: SocialProvider[] = lastProvider === 'google' ? ['google', 'kakao'] : ['kakao', 'google']
const pending = ref<SocialProvider | 'dev' | null>(null)
const devName = ref('테스트')

async function run(kind: SocialProvider | 'dev', login: () => Promise<void>) {
  if (pending.value) return
  pending.value = kind
  try {
    await login()
    router.replace('/tabs/home')
  } catch (e) {
    // 사용자가 직접 취소한 경우는 오류로 알리지 않는다.
    if (e instanceof SocialAuthError && e.code === 'ACCESS_DENIED') return
    const { title, message } = describeLoginError(e)
    const alert = await alertController.create({ header: title, message, buttons: ['확인'] })
    await alert.present()
  } finally {
    pending.value = null
  }
}
</script>

<template>
  <ion-page>
    <ion-content class="ion-padding">
      <div class="wrap">
        <div class="hero">
          <img class="logo" src="/favicon.svg" alt="" width="88" height="88" />
          <h1>우리의 먹지도</h1>
          <p>밖에서 먹은 걸 기록하고,<br />어디를 몇 번 갔는지 한눈에.</p>
        </div>

        <!-- 주요 버튼은 엄지가 닿는 화면 아래쪽에 둔다. -->
        <div class="actions">
          <p v-if="lastProvider" class="muted hint">지난번에 <strong>{{ PROVIDER_LABEL[lastProvider] }}</strong>로 로그인했어요</p>
          <ion-button
            v-for="p in providers" :key="p"
            expand="block" size="large" :class="p" :fill="p === 'google' ? 'outline' : 'solid'" :color="p === 'google' ? 'dark' : undefined"
            :disabled="!!pending" :aria-label="p === lastProvider ? `${BUTTONS[p].label}, 최근 사용` : BUTTONS[p].label"
            @click="run(p, () => auth.loginWith(p))"
          >
            <ion-spinner v-if="pending === p" slot="start" name="crescent" />
            <ion-icon v-else slot="start" :icon="BUTTONS[p].icon" />
            {{ BUTTONS[p].label }}
            <span v-if="p === lastProvider" slot="end" class="recent">최근 사용</span>
          </ion-button>

          <!-- 로그인 전에도 어떤 버전이 돌고 있는지 알 수 있게 한다(OTA 적용 확인, 문의 대응). -->
          <p class="version">버전 {{ versionLabel(APP_VERSION, BUILD_ID) }}</p>

          <!-- 개발 중에만 보인다. 서버도 로컬 환경에서만 받아 준다. -->
          <div v-if="isDev" class="dev">
            <input v-model="devName" aria-label="개발용 로그인 이름" maxlength="40" />
            <ion-button fill="clear" :disabled="!!pending" @click="run('dev', () => auth.devLogin(devName))">개발용 로그인</ion-button>
          </div>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.wrap { min-height: 100%; display: flex; flex-direction: column; max-width: 480px; margin: 0 auto; }
.hero { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; }
.logo { width: 88px; height: 88px; }
h1 { font-size: 30px; font-weight: 800; margin: 12px 0 8px; }
.hero p { color: var(--app-muted); font-size: 17px; margin: 0; }
.actions { display: flex; flex-direction: column; gap: 10px; padding-bottom: calc(16px + env(safe-area-inset-bottom)); }
.hint { text-align: center; margin: 0 0 4px; }
.version { text-align: center; margin: 6px 0 0; font-size: 13px; color: var(--app-muted); }
.kakao { --background: #fee500; --background-activated: #e6cf00; --color: #191600; }
.recent { margin-left: 8px; padding: 3px 8px; border-radius: 999px; background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font-size: 12px; font-weight: 700; letter-spacing: 0; white-space: nowrap; }
.dev { display: flex; gap: 8px; align-items: center; margin-top: 8px; }
.dev input { flex: 1; min-height: 44px; border: 1px solid var(--app-border); border-radius: 10px; padding: 0 12px; background: var(--app-card); color: inherit; font-size: 16px; }
</style>
