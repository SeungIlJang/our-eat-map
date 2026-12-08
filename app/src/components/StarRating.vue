<script setup lang="ts">
// 별점 입력: 탭하거나 좌우로 끌어 0.5 단위로 고른다. 같은 값을 다시 탭하면 지운다.
import { computed, ref } from 'vue'
import { IonIcon } from '@ionic/vue'
import { star, starHalf, starOutline } from 'ionicons/icons'

const props = defineProps<{ modelValue: number | null }>()
const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>()

const track = ref<HTMLElement>()
let startValue: number | null = null
let dragging = false
let moved = false

const valueAt = (clientX: number) => {
  const rect = track.value!.getBoundingClientRect()
  const raw = ((clientX - rect.left) / rect.width) * 5
  return Math.min(5, Math.max(0.5, Math.ceil(raw * 2) / 2))
}

function down(event: PointerEvent) {
  dragging = true
  moved = false
  startValue = props.modelValue
  track.value!.setPointerCapture(event.pointerId)
  emit('update:modelValue', valueAt(event.clientX))
}
function move(event: PointerEvent) {
  if (!dragging) return
  const value = valueAt(event.clientX)
  if (value !== props.modelValue) { moved = true; emit('update:modelValue', value) }
}
function up(event: PointerEvent) {
  if (!dragging) return
  dragging = false
  if (!moved && startValue === valueAt(event.clientX)) emit('update:modelValue', null)
}
function key(event: KeyboardEvent) {
  const step = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 0.5 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -0.5 : 0
  if (!step) return
  event.preventDefault()
  const next = Math.min(5, Math.max(0, (props.modelValue ?? 0) + step))
  emit('update:modelValue', next === 0 ? null : next)
}

const icons = computed(() => [1, 2, 3, 4, 5].map((n) => {
  const v = props.modelValue ?? 0
  return v >= n ? star : v >= n - 0.5 ? starHalf : starOutline
}))
</script>

<template>
  <div class="rating">
    <div
      ref="track" class="track" role="slider" tabindex="0" aria-label="별점"
      aria-valuemin="0" aria-valuemax="5" :aria-valuenow="modelValue ?? 0" :aria-valuetext="modelValue ? `${modelValue}점` : '별점 없음'"
      @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="dragging = false" @keydown="key"
    >
      <ion-icon v-for="(icon, i) in icons" :key="i" :icon="icon" :class="{ empty: icon === starOutline }" aria-hidden="true" />
    </div>
    <span class="value">{{ modelValue ? modelValue.toFixed(1) : '탭하거나 끌어서 선택' }}</span>
  </div>
</template>

<style scoped>
.rating { display: flex; align-items: center; gap: 12px; }
.track { display: inline-flex; touch-action: pan-y; cursor: pointer; border-radius: 8px; user-select: none; }
.track:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
/* 별 하나가 44px 터치 영역이 되게 한다. */
ion-icon { font-size: 34px; padding: 5px; color: var(--app-star); pointer-events: none; }
ion-icon.empty { color: var(--app-border); }
.value { color: var(--app-muted); font-size: 15px; }
</style>
