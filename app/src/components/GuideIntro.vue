<script setup lang="ts">
// 첫 실행 소개: 처음 로그인했을 때 한 번, 앱으로 무엇을 하는지 3장으로 보여 준다. 설정의 사용법에서 다시 볼 수 있다.
import { computed, ref, watch } from 'vue'
import { IonButton, IonModal } from '@ionic/vue'
import { INTRO_SLIDES } from '@/lib/guide'
import { closeGuideIntro, guideIntro } from '@/services/coach'
import { startTour } from '@/services/tour'

const index = ref(0)
const slide = computed(() => INTRO_SLIDES[index.value])
const last = computed(() => index.value === INTRO_SLIDES.length - 1)
watch(() => guideIntro.open, (open) => { if (open) index.value = 0 })

function next() {
  if (!last.value) { index.value += 1; return }
  // 소개를 닫으면서 바로 화면 둘러보기로 잇는다(둘러보기를 먼저 켜야 위치 안내가 그 뒤로 밀린다).
  startTour()
  closeGuideIntro()
}
</script>

<template>
  <ion-modal :is-open="guideIntro.open" :initial-breakpoint="1" :breakpoints="[0, 1]" class="auto-height" @did-dismiss="closeGuideIntro()">
    <div class="ion-padding">
      <div class="intro" aria-live="polite">
        <div class="emoji" aria-hidden="true">{{ slide.emoji }}</div>
        <h2>{{ slide.title }}</h2>
        <p class="body">{{ slide.body }}</p>
        <div class="dots" :aria-label="`${INTRO_SLIDES.length}장 중 ${index + 1}장`">
          <span v-for="(_, i) in INTRO_SLIDES" :key="i" :class="{ on: i === index }" />
        </div>
        <p v-if="last" class="muted hint">이어서 실제 화면을 하나씩 짚어 드려요. 설정 → 사용법에서 언제든 다시 볼 수 있어요.</p>
        <ion-button expand="block" size="large" @click="next">{{ last ? '화면 둘러보기' : '다음' }}</ion-button>
        <ion-button expand="block" fill="clear" color="medium" @click="closeGuideIntro()">{{ last ? '바로 시작하기' : '건너뛰기' }}</ion-button>
      </div>
    </div>
  </ion-modal>
</template>

<style scoped>
ion-modal.auto-height { --height: auto; }
.intro { display: grid; gap: 10px; padding-bottom: env(safe-area-inset-bottom); text-align: center; }
.emoji { font-size: 52px; margin-top: 6px; }
h2 { font-size: 22px; font-weight: 700; margin: 0; }
.body { margin: 0; min-height: 4.6em; font-size: 16px; line-height: 1.55; }
.dots { display: flex; justify-content: center; gap: 8px; margin: 4px 0 8px; }
.dots span { width: 8px; height: 8px; border-radius: 50%; background: var(--app-muted); opacity: 0.35; }
.dots span.on { background: var(--ion-color-primary); opacity: 1; }
.hint { margin: 0; font-size: 14px; }
ion-button { margin: 0; }
</style>
