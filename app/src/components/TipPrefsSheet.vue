<script setup lang="ts">
// 그룹의 추천 설정: 추천 받기, 그리고 평일과 주말에 각각 언제 받을지. 고르는 대로 바로 저장된다.
// 예) 우리끼리: 평일 저녁 · 주말 하루 종일 / 직장: 평일 점심 · 주말 안 받기
import { computed } from 'vue'
import { IonButton, IonModal } from '@ionic/vue'
import { TIP_TIMES, tipPrefLabel, type TipDayPref, type TipPref, type TipTime } from '@/lib/tipPrefs'
import { setTipPref, tipPrefOf } from '@/services/tipPrefs'
import type { Group } from '@/types'

const props = defineProps<{ group: Group | null }>()
const emit = defineEmits<{ close: [] }>()

type DayKey = 'weekday' | 'weekend'
const DAYS: { key: DayKey; label: string }[] = [{ key: 'weekday', label: '평일' }, { key: 'weekend', label: '주말' }]

const pref = computed(() => tipPrefOf(props.group?.id ?? ''))
const update = (change: Partial<TipPref>) => { if (props.group) setTipPref(props.group.id, { ...pref.value, ...change }) }
const setDay = (key: DayKey, day: TipDayPref) => update({ [key]: day })
/** 시간을 누르면 그 시간을 켜고 끈다. 마지막 하나를 끄면 하루 종일로 돌아간다. */
function toggleTime(key: DayKey, time: TipTime) {
  const day = pref.value[key]
  const times = day.on && day.times.includes(time) ? day.times.filter((t) => t !== time) : [...(day.on ? day.times : []), time]
  setDay(key, { on: true, times })
}
</script>

<template>
  <ion-modal :is-open="!!group" :initial-breakpoint="1" :breakpoints="[0, 1]" class="auto-height" @did-dismiss="emit('close')">
    <div v-if="group" class="ion-padding sheet">
      <h2>{{ group.name }} 추천 설정</h2>
      <p class="muted">홈의 “오늘의 추천”에 이 그룹의 기록으로 만든 추천을 언제 보여 줄지 정해요. 평일과 주말을 따로 정할 수 있고, 기기를 바꿔도 유지돼요. 시간을 정해 두면 앱을 열 때 그 시간에는 이 그룹을 먼저 보여 줘요.</p>

      <div class="field">
        <span class="label">추천 받기</span>
        <div class="chips">
          <button type="button" class="chip" :class="{ on: pref.on }" :aria-pressed="pref.on" @click="update({ on: true })">받기</button>
          <button type="button" class="chip" :class="{ on: !pref.on }" :aria-pressed="!pref.on" @click="update({ on: false })">안 받기</button>
        </div>
      </div>

      <template v-if="pref.on">
        <div v-for="d in DAYS" :key="d.key" class="field">
          <span class="label">{{ d.label }} <span class="muted">시간은 여러 개 고를 수 있어요</span></span>
          <div class="chips wrap" role="group" :aria-label="`${d.label}에 추천 받을 시간`">
            <button type="button" class="chip" :class="{ on: !pref[d.key].on }" :aria-pressed="!pref[d.key].on" @click="setDay(d.key, { on: false, times: [] })">안 받기</button>
            <button type="button" class="chip" :class="{ on: pref[d.key].on && !pref[d.key].times.length }" :aria-pressed="pref[d.key].on && !pref[d.key].times.length" @click="setDay(d.key, { on: true, times: [] })">하루 종일</button>
            <button
              v-for="t in TIP_TIMES" :key="t.value" type="button" class="chip"
              :class="{ on: pref[d.key].on && pref[d.key].times.includes(t.value) }" :aria-pressed="pref[d.key].on && pref[d.key].times.includes(t.value)"
              @click="toggleTime(d.key, t.value)"
            >{{ t.label }} <span class="hours">{{ t.hours }}</span></button>
          </div>
        </div>
      </template>

      <p class="now">지금 설정: <strong>{{ tipPrefLabel(pref) }}</strong></p>
      <ion-button expand="block" size="large" @click="emit('close')">확인</ion-button>
    </div>
  </ion-modal>
</template>

<style scoped>
ion-modal.auto-height { --height: auto; }
.sheet { display: grid; gap: 14px; padding-bottom: calc(16px + env(safe-area-inset-bottom)); }
h2 { font-size: 21px; font-weight: 700; margin: 6px 0 0; }
p { margin: 0; }
.field { display: grid; gap: 8px; }
.label { font-size: 14px; font-weight: 700; color: var(--app-muted); }
.label .muted { font-weight: 400; }
.chips.wrap { flex-wrap: wrap; }
.hours { font-size: 12px; opacity: 0.75; }
.now { font-size: 15px; }
ion-button { margin: 0; }
</style>
