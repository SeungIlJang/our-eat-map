<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { IonButton, IonContent, IonIcon, IonPage, IonSpinner, alertController } from '@ionic/vue'
import { chatbubbleEllipses, logoApple, logoGoogle } from 'ionicons/icons'
import { useAuthStore } from '@/stores/auth'
import { APP_VERSION, BUILD_ID } from '@/services/liveUpdate'
import { versionLabel } from '@/lib/liveUpdate'
import { clearTrace, loginTrace, trace, traceHeader } from '@/services/loginTrace'
import { appleLoginAvailable } from '@/services/appleAuth'
import { PROVIDER_LABEL, SocialAuthError, describeLoginError, getLastProvider, type SocialProvider } from '@/services/socialAuth'

const router = useRouter()
const auth = useAuthStore()
const isDev = import.meta.env.DEV

// 지난번에 로그인한 방식. 다른 방식으로 들어가 계정이 둘로 나뉘지 않도록 그 버튼을 맨 위에 두고 "최근 사용"을 붙인다.
const lastProvider = getLastProvider()
const BUTTONS: Record<SocialProvider, { label: string; icon: string }> = {
  kakao: { label: '카카오로 시작하기', icon: chatbubbleEllipses },
  google: { label: 'Google로 시작하기', icon: logoGoogle },
  // Apple 이 정한 버튼 문구 가운데 하나를 쓴다(로그인 / 등록 / 계속하기).
  apple: { label: 'Apple로 계속하기', icon: logoApple },
}
// Apple 로그인은 아이폰 앱에서만 보인다. 다른 로그인 버튼보다 덜 눈에 띄지 않게 같은 크기로 맨 위에 둔다.
const available: SocialProvider[] = appleLoginAvailable ? ['apple', 'kakao', 'google'] : ['kakao', 'google']
const providers: SocialProvider[] = lastProvider && available.includes(lastProvider)
  ? [lastProvider, ...available.filter((p) => p !== lastProvider)]
  : available
const pending = ref<SocialProvider | 'dev' | null>(null)
const devName = ref('테스트')

// 로그인 진단: 어느 단계에서 멈추는지 화면에서 바로 본다. 비밀 값은 남기지 않는다(services/loginTrace.ts).
// 평소에는 숨기고, 이 화면에서 로그인이 실패했을 때만 보여 준다(직접 취소한 경우는 실패로 치지 않는다).
const showTrace = ref(false)
const header = traceHeader(versionLabel(APP_VERSION, BUILD_ID))
const copied = ref(false)
async function copyTrace() {
  try {
    await navigator.clipboard.writeText([header, ...loginTrace.value].join('\n'))
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {
    copied.value = false
  }
}

async function run(kind: SocialProvider | 'dev', login: () => Promise<void>) {
  if (pending.value) return
  pending.value = kind
  try {
    await login()
    trace('홈으로 이동')
    router.replace('/tabs/home')
  } catch (e) {
    trace('로그인 끝(실패 또는 취소)', e instanceof SocialAuthError ? e.code : e)
    // 사용자가 직접 취소한 경우는 오류로 알리지 않는다.
    if (e instanceof SocialAuthError && e.code === 'ACCESS_DENIED') return
    showTrace.value = true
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
          <h1>모두의 먹지도</h1>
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

          <section v-if="showTrace && loginTrace.length" class="trace" aria-label="로그인 진단">
            <div class="trace-head">
              <strong>로그인 진단</strong>
              <span class="grow" />
              <button type="button" @click="copyTrace">{{ copied ? '복사됨' : '복사' }}</button>
              <button type="button" @click="clearTrace">지우기</button>
            </div>
            <p class="trace-env">{{ header }}</p>
            <ol>
              <li v-for="(line, i) in loginTrace.slice(-30)" :key="i">{{ line }}</li>
            </ol>
          </section>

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
/* 머리줄이 없는 화면이라 아이폰의 상태 표시줄·카메라 자리만큼 위를 띄운다. */
.wrap { min-height: 100%; display: flex; flex-direction: column; max-width: 480px; margin: 0 auto; padding-top: env(safe-area-inset-top); box-sizing: border-box; }
.hero { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; }
.logo { width: 88px; height: 88px; }
h1 { font-size: 30px; font-weight: 800; margin: 12px 0 8px; }
.hero p { color: var(--app-muted); font-size: 17px; margin: 0; }
.actions { display: flex; flex-direction: column; gap: 10px; padding-bottom: calc(16px + env(safe-area-inset-bottom)); }
.hint { text-align: center; margin: 0 0 4px; }
.version { text-align: center; margin: 6px 0 0; font-size: 13px; color: var(--app-muted); }
.trace { margin-top: 6px; padding: 10px 12px; border: 1px solid var(--app-border); border-radius: 12px; background: var(--app-card); font-size: 12px; text-align: left; }
.trace-head { display: flex; align-items: center; gap: 6px; font-size: 13px; }
.trace-head .grow { flex: 1; }
.trace-head button { min-height: 44px; padding: 0 12px; border: 1px solid var(--app-border); border-radius: 10px; background: none; color: var(--ion-color-primary); font: inherit; font-weight: 700; }
.trace-env { margin: 4px 0 6px; color: var(--app-muted); }
.trace ol { margin: 0; padding: 0; list-style: none; max-height: 220px; overflow-y: auto; font-family: ui-monospace, Menlo, Consolas, monospace; line-height: 1.5; overflow-wrap: anywhere; }
.trace li + li { border-top: 1px dashed var(--app-border); }
.apple { --background: #000; --background-activated: #2a2a2a; --color: #fff; }
@media (prefers-color-scheme: dark) { .apple { --background: #fff; --background-activated: #dedede; --color: #000; } }
.kakao { --background: #fee500; --background-activated: #e6cf00; --color: #191600; }
.recent { margin-left: 8px; padding: 3px 8px; border-radius: 999px; background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font-size: 12px; font-weight: 700; letter-spacing: 0; white-space: nowrap; }
.dev { display: flex; gap: 8px; align-items: center; margin-top: 8px; }
.dev input { flex: 1; min-height: 44px; border: 1px solid var(--app-border); border-radius: 10px; padding: 0 12px; background: var(--app-card); color: inherit; font-size: 16px; }
</style>
