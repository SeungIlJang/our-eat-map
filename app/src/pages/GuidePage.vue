<script setup lang="ts">
// 사용법: 상황별로 "~하려면" 무엇을 누르는지 모아 둔 페이지. 설정에서 들어온다.
import { IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonPage, IonTitle, IonToolbar } from '@ionic/vue'
import { GUIDE_SECTIONS, INTRO_SLIDES } from '@/lib/guide'
import { guideIntro, resetCoach } from '@/services/coach'
import { notifyInfo } from '@/services/recordSheet'
import { startTour } from '@/services/tour'

function showTips() {
  resetCoach()
  void notifyInfo('화면마다 안내 말풍선이 다시 나와요.')
}
</script>

<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button default-href="/settings" text="" /></ion-buttons>
        <ion-title>사용법</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="page">
        <section class="card tour-card">
          <div class="grow">
            <strong>화면 따라 둘러보기</strong>
            <span class="muted">실제 화면의 버튼을 하나씩 비추며 알려드려요. 10단계, 1분쯤 걸려요.</span>
          </div>
          <ion-button @click="startTour()">시작</ion-button>
        </section>

        <section class="card summary" aria-label="한눈에 보기">
          <h2>한눈에 보기</h2>
          <ol>
            <li v-for="s in INTRO_SLIDES" :key="s.title"><span class="emoji" aria-hidden="true">{{ s.emoji }}</span><span><strong>{{ s.title }}</strong><span class="muted">{{ s.body }}</span></span></li>
          </ol>
        </section>

        <!-- 처음에는 맨 위 하나만 펼쳐 둔다. 제목을 누르면 펼치고 접는다. -->
        <details v-for="(g, i) in GUIDE_SECTIONS" :key="g.id" class="card" :open="i === 0">
          <summary><span class="emoji" aria-hidden="true">{{ g.emoji }}</span><span class="grow">{{ g.title }}</span></summary>
          <ol class="steps">
            <li v-for="step in g.steps" :key="step">{{ step }}</li>
          </ol>
        </details>

        <div class="actions">
          <ion-button expand="block" fill="outline" @click="guideIntro.open = true">소개 다시 보기</ion-button>
          <ion-button expand="block" fill="outline" @click="showTips">안내 말풍선 다시 보기</ion-button>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.page { max-width: 640px; margin: 0 auto; padding: 8px 16px 40px; display: grid; gap: 10px; }
ion-title { font-weight: 800; font-size: 20px; }
h2 { font-size: 17px; font-weight: 700; margin: 0 0 10px; }
.tour-card { display: flex; align-items: center; gap: 12px; border: 1px solid var(--ion-color-primary); }
.tour-card .grow { display: grid; gap: 2px; }
.tour-card strong { font-size: 17px; }
.tour-card .muted { font-size: 14px; line-height: 1.5; }
.summary ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.summary li { display: flex; gap: 12px; align-items: flex-start; }
.summary li > span:last-child { display: grid; gap: 2px; }
.summary .muted { font-size: 14px; line-height: 1.5; }
.emoji { flex: none; width: 28px; font-size: 22px; text-align: center; }
details { padding: 0; }
summary { display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 0 14px; font-size: 17px; font-weight: 700; list-style: none; cursor: pointer; }
summary::-webkit-details-marker { display: none; }
summary::after { content: '＋'; flex: none; color: var(--app-muted); font-weight: 400; }
details[open] summary::after { content: '－'; }
.grow { flex: 1; min-width: 0; }
.steps { margin: 0; padding: 0 16px 16px 40px; display: grid; gap: 10px; font-size: 16px; line-height: 1.55; }
.actions { display: grid; gap: 8px; margin-top: 8px; }
ion-button { min-height: 44px; margin: 0; }
</style>
