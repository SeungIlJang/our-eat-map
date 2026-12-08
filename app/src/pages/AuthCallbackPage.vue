<script setup lang="ts">
// 웹 소셜 로그인 복귀 화면(/auth/callback#token=...). 앱에서는 딥링크(App.vue)로 돌아오므로 쓰이지 않는다.
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { IonContent, IonPage, IonSpinner, alertController } from '@ionic/vue'
import { useAuthStore } from '@/stores/auth'
import { SocialAuthError, describeLoginError, readCallbackUrl } from '@/services/socialAuth'

const router = useRouter()
const auth = useAuthStore()

onMounted(async () => {
  const url = window.location.href
  // 토큰이 주소창·방문 기록에 남지 않게 바로 지운다.
  window.history.replaceState(null, '', window.location.pathname)
  try {
    await auth.applyToken(readCallbackUrl(url))
    router.replace('/tabs/home')
  } catch (e) {
    router.replace('/login')
    if (e instanceof SocialAuthError && e.code === 'ACCESS_DENIED') return
    const { title, message } = describeLoginError(e)
    const alert = await alertController.create({ header: title, message, buttons: ['확인'] })
    await alert.present()
  }
})
</script>

<template>
  <ion-page>
    <ion-content class="ion-padding">
      <div class="center"><ion-spinner name="crescent" /><p>로그인하는 중…</p></div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.center { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: var(--app-muted); }
</style>
