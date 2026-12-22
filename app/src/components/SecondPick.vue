<script setup lang="ts">
// 2차 추천: 방금(3시간 안) 식사를 기록했으면 홈에 "2차 어디 가지?"가 나온다.
// 그 가게에서 걸어갈 거리(500m)의 카페·술집·디저트를 보여 주고, 고르면 "오늘 먹기로 한 곳"에 올린다.
import { computed, ref, watch } from 'vue'
import { IonButton, IonIcon, IonModal, IonSpinner } from '@ionic/vue'
import { wineOutline } from 'ionicons/icons'
import { api } from '@/api'
import { formatDistance } from '@/lib/places'
import { SECOND_KINDS, SECOND_RULES, defaultSecondKind, rankSecond, secondAnchor, type SecondCandidate, type SecondItem, type SecondKind } from '@/lib/secondPick'
import { secondRequested, secondSkipped, skipSecond } from '@/services/secondPick'
import { decideToday } from '@/services/todayPick'
import { useEatsStore } from '@/stores/eats'
import { useWishesStore } from '@/stores/wishes'
import CoachTip from '@/components/CoachTip.vue'

const eats = useEatsStore()
const wishes = useWishesStore()

// 시각이 지나면 사라져야 하므로 홈을 다시 볼 때마다 기준 시각을 새로 잡는다.
const now = ref(new Date())
const refresh = () => { now.value = new Date() }
document.addEventListener('visibilitychange', refresh)
watch(() => eats.eats.length, refresh)

const anchor = computed(() => secondAnchor(eats.eats, now.value))
const shown = computed(() => !!anchor.value && secondSkipped.value !== anchor.value.id)

const open = ref(false)
const kind = ref<SecondKind>('cafe')
const state = ref<'loading' | 'ok' | 'error'>('loading')
const found = ref<SecondCandidate[]>([])
const items = computed<SecondItem[]>(() => (anchor.value ? rankSecond(found.value, eats.eats, wishes.wishes, anchor.value.place) : []))

let request = 0
async function load() {
  const place = anchor.value?.place
  if (!place || place.lat === null || place.lng === null) return
  const mine = ++request
  state.value = 'loading'
  found.value = []
  try {
    const { candidates } = await api.second({ lat: place.lat, lng: place.lng }, kind.value, SECOND_RULES.radius)
    if (mine !== request) return
    found.value = candidates
    state.value = 'ok'
  } catch {
    if (mine === request) state.value = 'error'
  }
}
function start() {
  refresh()
  if (!anchor.value) return
  kind.value = defaultSecondKind(new Date())
  open.value = true
  void load()
}
function setKind(value: SecondKind) {
  if (kind.value === value) return
  kind.value = value
  void load()
}
// 기록을 저장한 알림에서 "2차 추천"을 눌러 들어왔으면 바로 연다.
watch(secondRequested, (asked) => {
  if (!asked) return
  secondRequested.value = false
  start()
}, { immediate: true })

function choose(item: SecondItem) {
  const a = anchor.value
  if (!a) return
  open.value = false
  const name = item.candidate.displayName ?? item.candidate.name
  decideToday({ title: item.visited?.name ?? name, groupId: a.groupId, place: item.visited, candidate: item.visited ? null : item.candidate, menu: null, wishId: null })
  skipSecond(a.id)
}
function skip() {
  if (anchor.value) skipSecond(anchor.value.id)
  open.value = false
}
const meta = (item: SecondItem) => [item.candidate.category, formatDistance(item.candidate.distance)].filter(Boolean).join(' · ')
</script>

<template>
  <button v-if="shown && anchor" class="second" @click="start">
    <ion-icon :icon="wineOutline" aria-hidden="true" />
    <span class="grow"><strong>2차 어디 가지?</strong><span class="muted">{{ anchor.place.name }} 근처에서 골라 드려요</span></span>
    <span class="go">2차 추천</span>
  </button>

  <ion-modal :is-open="open" :initial-breakpoint="1" :breakpoints="[0, 1]" class="auto-height" @did-dismiss="open = false">
    <div v-if="anchor" class="ion-padding sheet">
      <h2>2차 어디 가지?</h2>
      <p class="muted">{{ anchor.place.name }}에서 걸어갈 만한 곳({{ SECOND_RULES.radius }}m 안)이에요.</p>

      <div class="chips" role="group" aria-label="2차 종류">
        <button v-for="k in SECOND_KINDS" :key="k.value" type="button" class="chip" :class="{ on: kind === k.value }" :aria-pressed="kind === k.value" @click="setKind(k.value)">{{ k.label }}</button>
      </div>

      <div v-if="state === 'loading'" class="status" aria-busy="true"><ion-spinner name="crescent" /> 찾는 중…</div>
      <div v-else-if="state === 'error'" class="status">
        <span>주변 가게를 불러오지 못했어요.</span>
        <ion-button fill="outline" @click="load">다시 시도</ion-button>
      </div>
      <p v-else-if="!items.length" class="status">이 근처에는 찾은 곳이 없어요. 다른 종류를 눌러 보세요.</p>
      <template v-else>
        <CoachTip id="second-choose">가게를 누르면 홈 맨 위 <strong>오늘 먹기로 한 곳</strong>에 올라가요. 다녀온 뒤 “먹었어요”를 눌러요.</CoachTip>
        <ul aria-live="polite">
          <li v-for="item in items" :key="item.candidate.kakaoPlaceId ?? item.candidate.name">
            <button type="button" class="row" @click="choose(item)">
              <span class="grow">
                <strong>{{ item.visited?.name ?? item.candidate.displayName ?? item.candidate.name }}</strong>
                <span class="muted">{{ meta(item) }}</span>
              </span>
              <span v-if="item.wished" class="badge wish">먹자</span>
              <span v-else-if="item.visited" class="badge">가본 곳</span>
              <span class="pick">여기로</span>
            </button>
          </li>
        </ul>
        <p class="muted small">가까운 순이에요. 먹자에 올린 곳과 가 본 곳을 먼저 보여 드려요. 영업 중인지는 따로 확인해 주세요.</p>
      </template>

      <ion-button expand="block" fill="clear" color="medium" @click="skip">오늘은 안 가요</ion-button>
    </div>
  </ion-modal>
</template>

<style scoped>
.second { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 60px; margin-top: 10px; padding: 10px 14px; border: 1px solid var(--app-border, rgba(0, 0, 0, 0.12)); border-radius: 16px; background: var(--app-card); color: inherit; font: inherit; text-align: left; }
.second:active { background: var(--app-accent-soft); }
.second ion-icon { flex: none; font-size: 26px; color: var(--ion-color-primary); }
.grow { flex: 1; min-width: 0; display: grid; }
.second strong { font-size: 17px; }
.second .muted { font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.go { flex: none; padding: 8px 14px; border-radius: 20px; border: 1px solid var(--ion-color-primary); color: var(--ion-color-primary); font-size: 15px; font-weight: 700; }
ion-modal.auto-height { --height: auto; }
.sheet { display: grid; gap: 12px; padding-bottom: calc(8px + env(safe-area-inset-bottom)); }
h2 { font-size: 21px; font-weight: 700; margin: 6px 0 0; }
p { margin: 0; }
.status { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 120px; color: var(--app-muted); text-align: center; flex-wrap: wrap; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.row { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 60px; padding: 10px 12px; border: 0; border-radius: 14px; background: var(--app-card); color: inherit; font: inherit; text-align: left; }
.row:active { background: var(--app-accent-soft); }
.row strong { font-size: 17px; overflow-wrap: anywhere; }
.row .muted { font-size: 14px; }
.badge { flex: none; padding: 2px 8px; border-radius: 10px; background: var(--app-accent-soft); color: var(--ion-color-primary); font-size: 12px; font-weight: 700; }
.badge.wish { background: rgba(var(--ion-color-warning-rgb), 0.2); color: var(--ion-color-warning-shade); }
.pick { flex: none; padding: 8px 12px; border-radius: 18px; background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font-size: 14px; font-weight: 700; }
.small { font-size: 13px; }
ion-button { margin: 0; min-height: 44px; }
</style>
