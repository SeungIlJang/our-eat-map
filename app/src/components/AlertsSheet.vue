<script setup lang="ts">
// 알림 확인: 홈 위의 종 아이콘. 켜 둔 알림이 앞으로 언제 어떤 문구로 울리는지 보여 주고, 설정으로 바로 간다.
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { IonButton, IonModal } from '@ionic/vue'
import { ALERT_KIND_LABEL, upcomingAlerts, type AlertKind, type UpcomingAlert } from '@/lib/alertList'
import { dayHeading, dayKey, timeOfDay } from '@/lib/datetime'
import { tipPrefOf } from '@/services/tipPrefs'
import { mealNotifyOn } from '@/services/mealNotify'
import { tipNotifyOn } from '@/services/tipNotify'
import { NOTIFY_DENIED_HELP, canNotify, seasonNotifyChoice } from '@/services/seasonNotify'
import { useEatsStore } from '@/stores/eats'
import { useGroupsStore } from '@/stores/groups'
import { useWishesStore } from '@/stores/wishes'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()
const router = useRouter()
const eats = useEatsStore()
const groups = useGroupsStore()
const wishes = useWishesStore()

const switches = computed(() => ({ tip: tipNotifyOn.value, meal: mealNotifyOn.value, season: seasonNotifyChoice.value === 'on' }))
const kinds: { kind: AlertKind; name: string }[] = [
  { kind: 'tip', name: '추천 알림' }, { kind: 'meal', name: '식사 알림' }, { kind: 'season', name: '시즌 알림' },
]
const anyOn = computed(() => Object.values(switches.value).some(Boolean))

const alerts = ref<UpcomingAlert[]>([])
/** 폰에서 알림 권한을 꺼 두었으면 켜 둔 알림도 울리지 않는다. */
const denied = ref(false)
watch(() => props.open, async (open) => {
  if (!open) return
  alerts.value = upcomingAlerts(switches.value, groups.visible.map((g) => tipPrefOf(g.id)), eats.eats.map((e) => new Date(e.eatenAt)), wishes.wishes, new Date())
  denied.value = false
  if (canNotify && anyOn.value) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      denied.value = (await LocalNotifications.checkPermissions()).display !== 'granted'
    } catch { /* 확인하지 못하면 안내하지 않는다 */ }
  }
})

const days = computed(() => {
  const out: { key: string; heading: string; items: UpcomingAlert[] }[] = []
  for (const a of alerts.value) {
    const iso = a.at.toISOString()
    const key = dayKey(iso)
    if (out.at(-1)?.key !== key) out.push({ key, heading: dayHeading(iso), items: [] })
    out.at(-1)!.items.push(a)
  }
  return out
})

// 시트를 먼저 닫고 나서 설정으로 간다(닫기 전에 화면을 바꾸면 시트가 설정 화면 위에 남는다).
const modal = ref<{ $el: HTMLIonModalElement } | null>(null)
let goSettings = false
function toSettings() {
  goSettings = true
  void modal.value?.$el.dismiss()
}
function dismissed() {
  emit('close')
  if (goSettings) { goSettings = false; void router.push('/settings') }
}
</script>

<template>
  <ion-modal ref="modal" :is-open="open" :initial-breakpoint="0.75" :breakpoints="[0, 0.75, 1]" @did-dismiss="dismissed">
    <div class="ion-padding sheet">
      <h2>알림</h2>

      <div class="switches" aria-label="알림 켜짐 상태">
        <span v-for="k in kinds" :key="k.kind" class="switch" :class="{ on: switches[k.kind] }">{{ k.name }} {{ switches[k.kind] ? '켜짐' : '꺼짐' }}</span>
      </div>

      <p v-if="denied" class="warn" role="alert">{{ NOTIFY_DENIED_HELP }}</p>
      <p v-if="!canNotify && anyOn" class="muted">PC 브라우저에서는 울리지 않아요. 폰 앱에서 이 목록대로 울려요.</p>

      <template v-if="!anyOn">
        <p class="empty">켜 둔 알림이 없어요. 설정에서 켜면 여기에 울릴 알림이 보여요.</p>
      </template>
      <template v-else-if="!days.length">
        <p class="empty">앞으로 울릴 알림이 없어요. 추천 알림과 식사 알림은 그룹 추천 설정의 시간대를 따르고, 시즌 알림은 시즌먹자에 올린 것이 있어야 울려요.</p>
      </template>
      <section v-for="d in days" v-else :key="d.key" class="day">
        <h3>{{ d.heading }}</h3>
        <ul>
          <li v-for="a in d.items" :key="a.key">
            <span class="time">{{ timeOfDay(a.at.toISOString()) }}</span>
            <span class="grow">
              <span class="kind" :class="a.kind">{{ ALERT_KIND_LABEL[a.kind] }}</span>
              <strong>{{ a.title }}</strong>
              <span class="muted">{{ a.body }}</span>
            </span>
          </li>
        </ul>
      </section>

      <p v-if="anyOn" class="muted small">앱을 열 때마다 일주일 치를 다시 잡아요. 그 시간대에 이미 기록했으면 울리지 않아요.</p>
      <ion-button expand="block" fill="outline" size="large" @click="toSettings">알림 설정</ion-button>
    </div>
  </ion-modal>
</template>

<style scoped>
.sheet { display: grid; gap: 14px; padding-bottom: calc(16px + env(safe-area-inset-bottom)); }
h2 { font-size: 21px; font-weight: 700; margin: 6px 0 0; }
h3 { font-size: 15px; font-weight: 700; color: var(--app-muted); margin: 0 0 6px; }
p { margin: 0; }
.switches { display: flex; flex-wrap: wrap; gap: 8px; }
.switch { padding: 6px 12px; border-radius: 16px; background: var(--app-card); color: var(--app-muted); font-size: 14px; }
.switch.on { background: var(--app-accent-soft); color: var(--ion-color-primary); font-weight: 700; }
.warn { padding: 10px 12px; border-radius: 12px; background: rgba(var(--ion-color-danger-rgb), 0.12); color: var(--ion-color-danger); font-size: 15px; }
.empty { padding: 18px 4px; color: var(--app-muted); font-size: 15px; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
li { display: flex; gap: 12px; align-items: flex-start; min-height: 44px; padding: 10px 12px; border-radius: 14px; background: var(--app-card); }
.time { flex: none; width: 84px; font-size: 15px; font-weight: 700; white-space: nowrap; }
.grow { flex: 1; min-width: 0; display: grid; gap: 2px; }
.grow strong { font-size: 16px; }
.grow .muted { font-size: 14px; }
.kind { justify-self: start; padding: 1px 8px; border-radius: 10px; font-size: 12px; font-weight: 700; background: var(--app-accent-soft); color: var(--ion-color-primary); }
.kind.meal { background: rgba(var(--ion-color-success-rgb), 0.14); color: var(--ion-color-success); }
.kind.season { background: rgba(var(--ion-color-warning-rgb), 0.18); color: var(--ion-color-warning-shade); }
.small { font-size: 13px; }
ion-button { margin: 0; }
</style>
