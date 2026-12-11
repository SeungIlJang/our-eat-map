<script setup lang="ts">
// 그룹의 추천 설정: 추천 받기 · 요일 · 시간. 고르는 대로 바로 저장된다.
import { computed } from 'vue'
import { IonButton, IonModal } from '@ionic/vue'
import { TIP_DAYS, TIP_TIMES, tipPrefLabel, type TipDays, type TipTime } from '@/lib/tipPrefs'
import { setTipPref, tipPrefOf } from '@/services/tipPrefs'
import type { Group } from '@/types'

const props = defineProps<{ group: Group | null }>()
const emit = defineEmits<{ close: [] }>()

const pref = computed(() => tipPrefOf(props.group?.id ?? ''))
const update = (change: Partial<ReturnType<typeof tipPrefOf>>) => { if (props.group) setTipPref(props.group.id, { ...pref.value, ...change }) }
const setDays = (days: TipDays) => update({ days })
const toggleTime = (time: TipTime) => update({ times: pref.value.times.includes(time) ? pref.value.times.filter((t) => t !== time) : [...pref.value.times, time] })
</script>

<template>
  <ion-modal :is-open="!!group" :initial-breakpoint="1" :breakpoints="[0, 1]" class="auto-height" @did-dismiss="emit('close')">
    <div v-if="group" class="ion-padding sheet">
      <h2>{{ group.name }} 추천 설정</h2>
      <p class="muted">홈의 “오늘의 추천”에 이 그룹의 기록으로 만든 추천을 언제 보여 줄지 정해요. 이 폰에만 적용돼요.</p>

      <div class="field">
        <span class="label">추천 받기</span>
        <div class="chips">
          <button type="button" class="chip" :class="{ on: pref.on }" :aria-pressed="pref.on" @click="update({ on: true })">받기</button>
          <button type="button" class="chip" :class="{ on: !pref.on }" :aria-pressed="!pref.on" @click="update({ on: false })">안 받기</button>
        </div>
      </div>

      <template v-if="pref.on">
        <div class="field">
          <span class="label">요일</span>
          <div class="chips">
            <button v-for="d in TIP_DAYS" :key="d.value" type="button" class="chip" :class="{ on: pref.days === d.value }" :aria-pressed="pref.days === d.value" @click="setDays(d.value)">{{ d.label }}</button>
          </div>
        </div>
        <div class="field">
          <span class="label">시간 <span class="muted">여러 개 고를 수 있어요</span></span>
          <div class="chips wrap">
            <button type="button" class="chip" :class="{ on: !pref.times.length }" :aria-pressed="!pref.times.length" @click="update({ times: [] })">하루 종일</button>
            <button v-for="t in TIP_TIMES" :key="t.value" type="button" class="chip" :class="{ on: pref.times.includes(t.value) }" :aria-pressed="pref.times.includes(t.value)" @click="toggleTime(t.value)">{{ t.label }} <span class="hours">{{ t.hours }}</span></button>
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
