<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { IonIcon, IonLabel, IonPage, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs } from '@ionic/vue'
import { add, bookmark, home, map, people, time } from 'ionicons/icons'
import RecordSheet from '@/components/RecordSheet.vue'
import { locationChoice } from '@/services/location'
import { locationIntro, openRecord } from '@/services/recordSheet'
import { guideIntro, guideIntroSeen } from '@/services/coach'
import { tour } from '@/services/tour'

// 위치 권한은 첫 실행에 바로 묻지 않는다. 왜 필요한지 설명하는 안내를 먼저 보여 주고, 거기서 고르면 묻는다.
// 처음 들어왔으면 앱 소개 → (화면 둘러보기) → 위치 안내 순서로, 하나가 끝난 뒤에 다음 것을 띄운다(겹치지 않게).
const askLocation = () => { if (locationChoice.value === null && !guideIntro.open && !tour.active) locationIntro.open = true }
onMounted(() => {
  if (guideIntroSeen()) return askLocation()
  guideIntro.open = true
})
watch(() => [guideIntro.open, tour.active], ([intro, touring]) => { if (!intro && !touring) setTimeout(askLocation, 400) })
</script>

<template>
  <ion-page>
    <ion-tabs>
      <ion-router-outlet />
      <ion-tab-bar id="main-tab-bar" slot="bottom">
        <ion-tab-button tab="home" href="/tabs/home"><ion-icon :icon="home" /><ion-label>홈</ion-label></ion-tab-button>
        <ion-tab-button tab="map" href="/tabs/map"><ion-icon :icon="map" /><ion-label>지도</ion-label></ion-tab-button>
        <ion-tab-button tab="wish" href="/tabs/wish"><ion-icon :icon="bookmark" /><ion-label>먹자</ion-label></ion-tab-button>
        <ion-tab-button tab="timeline" href="/tabs/timeline"><ion-icon :icon="time" /><ion-label>기록</ion-label></ion-tab-button>
        <ion-tab-button tab="groups" href="/tabs/groups"><ion-icon :icon="people" /><ion-label>그룹</ion-label></ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>

    <!-- 수동 기록 버튼. 어느 탭에서든 엄지가 닿는 오른쪽 아래에 떠 있다. -->
    <button class="fab" aria-label="먹은 것 기록하기" @click="openRecord"><ion-icon :icon="add" /></button>

    <RecordSheet />
  </ion-page>
</template>

<style scoped>
ion-tab-button { font-size: 12px; min-height: 56px; }
.fab {
  position: absolute; right: 16px; bottom: calc(56px + env(safe-area-inset-bottom) + 16px); z-index: 10;
  width: 60px; height: 60px; border-radius: 30px; border: 0;
  background: var(--ion-color-primary); color: var(--ion-color-primary-contrast);
  display: grid; place-items: center; font-size: 32px;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.25);
}
.fab:active { background: var(--ion-color-primary-shade); }
.fab:focus-visible { outline: 3px solid var(--ion-color-primary-tint); outline-offset: 3px; }
</style>
