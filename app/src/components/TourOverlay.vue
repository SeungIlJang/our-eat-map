<script setup lang="ts">
// 따라 하기: 화면을 어둡게 덮고 지금 설명하는 요소만 밝게 비춘다. 설명 카드의 "다음"으로 넘어간다.
// 덮개가 눌림을 막아서, 둘러보는 동안에는 실제 버튼이 눌리지 않는다.
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { TOUR_STEPS, cardPlace, type Box } from '@/lib/tour'
import { nextTourStep, prevTourStep, stopTour, tour } from '@/services/tour'

const router = useRouter()
const route = useRoute()
const step = computed(() => TOUR_STEPS[tour.index])
const last = computed(() => tour.index === TOUR_STEPS.length - 1)

const box = ref<Box | null>(null)
const root = ref<HTMLElement | null>(null)
const viewport = ref(window.innerHeight)
/** 화면을 옮기고 요소를 찾는 동안에는 카드를 잠깐 숨긴다(엉뚱한 자리에 떴다가 옮겨 가지 않게). */
const ready = ref(false)

const PAD = 6
/** 지금 보이는 화면에 있는 요소만(아이오닉은 지나온 화면을 지우지 않고 숨겨 둔다). */
function findTarget(selector: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(selector)) {
    if (el.closest('.ion-page-hidden, .tour')) continue
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}
function measure() {
  // 카드의 bottom 은 덮개 기준이므로, 높이도 덮개에서 잰다(주소창·키보드로 창 높이가 달라질 수 있다).
  viewport.value = root.value?.clientHeight || window.innerHeight
  const el = findTarget(step.value.selector)
  if (!el) { box.value = null; return }
  const r = el.getBoundingClientRect()
  // 화면 밖으로 밀려나 있으면 비추지 않는다.
  if (r.bottom < 0 || r.top > window.innerHeight) { box.value = null; return }
  box.value = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
}

let run = 0
let follow: ReturnType<typeof setInterval> | undefined
async function show() {
  const mine = ++run
  clearInterval(follow)
  ready.value = false
  if (route.path !== step.value.path) await router.push(step.value.path).catch(() => undefined)
  // 화면이 바뀌고 요소가 그려질 때까지 잠깐 기다린다. 끝까지 없으면 설명만 보여 준다.
  let el: HTMLElement | null = null
  for (let i = 0; i < 10 && mine === run && tour.active; i++) {
    await new Promise((r) => setTimeout(r, 120))
    el = findTarget(step.value.selector)
    if (el && i >= 2) break
  }
  if (mine !== run || !tour.active) return
  el?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
  measure()
  ready.value = true
  // 화면이 밀리거나 돌아가도 따라간다.
  follow = setInterval(measure, 300)
}

watch(() => [tour.active, tour.index] as const, ([active]) => {
  if (active) void show()
  else {
    run += 1
    clearInterval(follow)
    ready.value = false
    if (route.path !== '/tabs/home') void router.push('/tabs/home').catch(() => undefined)
  }
})
onUnmounted(() => clearInterval(follow))

const spotStyle = computed(() => (box.value
  ? { top: `${box.value.top}px`, left: `${box.value.left}px`, width: `${box.value.width}px`, height: `${box.value.height}px` }
  : null))
const cardStyle = computed(() => {
  const place = cardPlace(box.value, viewport.value)
  if ('center' in place) return { top: '50%', transform: 'translateY(-50%)' }
  return 'top' in place ? { top: `${place.top}px` } : { bottom: `${place.bottom}px` }
})
</script>

<template>
  <div v-if="tour.active" ref="root" class="tour" role="dialog" aria-modal="true" aria-label="화면 둘러보기" @click.stop @touchmove.prevent>
    <div v-if="spotStyle" class="spot" :style="spotStyle" />
    <div v-else class="dim" />
    <div v-if="ready" class="card" :style="cardStyle" aria-live="polite">
      <p class="count">{{ tour.index + 1 }} / {{ TOUR_STEPS.length }}</p>
      <h2>{{ step.title }}</h2>
      <p class="body">{{ step.body }}</p>
      <p v-if="!spotStyle" class="none">지금 화면에는 이 부분이 보이지 않아요. 설명만 읽고 넘어가세요.</p>
      <div class="actions">
        <button type="button" class="quiet" @click="stopTour()">그만 보기</button>
        <span class="grow" />
        <button v-if="tour.index > 0" type="button" class="line" @click="prevTourStep()">이전</button>
        <button type="button" class="main" @click="nextTourStep()">{{ last ? '끝내기' : '다음' }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tour { position: fixed; inset: 0; z-index: 40000; }
.dim { position: absolute; inset: 0; background: rgba(0, 0, 0, 0.62); }
/* 요소 자리만 비우고 바깥을 큰 그림자로 덮는다. */
.spot { position: absolute; border-radius: 16px; box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.62); outline: 3px solid #ffd43b; outline-offset: 0; transition: top 0.2s, left 0.2s, width 0.2s, height 0.2s; }
.card { position: absolute; left: 12px; right: 12px; max-width: 520px; margin: 0 auto; padding: 14px 16px 12px; border-radius: 16px; background: var(--ion-background-color, #fff); color: var(--ion-text-color, #111); box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35); }
.count { margin: 0; font-size: 13px; font-weight: 700; color: var(--app-muted); }
h2 { margin: 2px 0 6px; font-size: 19px; font-weight: 800; }
.body { margin: 0; font-size: 16px; line-height: 1.55; }
.none { margin: 8px 0 0; font-size: 14px; color: var(--app-muted); }
.actions { display: flex; align-items: center; gap: 8px; margin-top: 12px; }
.grow { flex: 1; }
button { min-height: 44px; padding: 0 16px; border-radius: 22px; font: inherit; font-size: 16px; font-weight: 700; }
.main { border: 0; background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); min-width: 84px; }
.line { border: 1px solid var(--ion-color-primary); background: none; color: var(--ion-color-primary); }
.quiet { border: 0; background: none; color: var(--app-muted); font-weight: 500; padding: 0 6px; }
</style>
