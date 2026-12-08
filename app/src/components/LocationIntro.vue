<script setup lang="ts">
// 위치 안내. 시스템 권한 창을 띄우기 전에 왜 필요한지 먼저 설명한다.
// "나중에"를 골라도 검색·직접 입력으로 모든 기록을 할 수 있다.
import { ref } from 'vue'
import { IonButton, IonModal, IonSpinner } from '@ionic/vue'
import { enableLocation, setLocationChoice } from '@/services/location'
import { locationIntro } from '@/services/recordSheet'

const busy = ref(false)
const failure = ref<string | null>(null)

async function allow() {
  busy.value = true
  failure.value = await enableLocation()
  busy.value = false
  if (!failure.value) locationIntro.open = false
}
function later() {
  setLocationChoice('later')
  locationIntro.open = false
}
</script>

<template>
  <ion-modal :is-open="locationIntro.open" :initial-breakpoint="1" :breakpoints="[0, 1]" class="auto-height" @did-dismiss="locationIntro.open = false; failure = null">
    <!-- 높이를 내용에 맞추는 시트라 ion-content(높이 0이 된다) 대신 일반 div 를 쓴다. -->
    <div class="ion-padding">
      <div class="intro">
        <div class="emoji" aria-hidden="true">📍</div>
        <h2>근처 가게를 바로 보여드릴게요</h2>
        <ul>
          <li>기록할 때 <strong>지금 있는 곳 주변 가게</strong>를 먼저 보여드려요. 검색할 필요가 없어요.</li>
          <li>위치는 후보를 찾을 때만 쓰고, <strong>이동 경로는 저장하지 않아요.</strong></li>
          <li>허용하지 않아도 이름 검색과 직접 입력으로 모두 기록할 수 있어요.</li>
        </ul>
        <p v-if="failure" class="failure" role="alert">{{ failure }} 기기 설정에서 위치 권한을 허용한 뒤 다시 시도해 주세요.</p>
        <ion-button expand="block" size="large" :disabled="busy" @click="allow">
          <ion-spinner v-if="busy" slot="start" name="crescent" />
          {{ failure ? '다시 시도' : '위치 사용하기' }}
        </ion-button>
        <ion-button expand="block" fill="clear" color="medium" :disabled="busy" @click="later">나중에</ion-button>
      </div>
    </div>
  </ion-modal>
</template>

<style scoped>
ion-modal.auto-height { --height: auto; }
.intro { padding-bottom: env(safe-area-inset-bottom); }
.emoji { font-size: 44px; text-align: center; }
h2 { font-size: 21px; font-weight: 700; text-align: center; margin: 8px 0 14px; }
ul { margin: 0 0 18px; padding-left: 20px; display: grid; gap: 10px; }
.failure { color: var(--ion-color-danger); font-size: 15px; }
</style>
