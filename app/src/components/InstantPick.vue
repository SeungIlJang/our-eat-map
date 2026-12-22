<script setup lang="ts">
// 바로 추천: 홈의 "지금 뭐 먹지?" 버튼. 누르는 즉시 지금 먹을 만한 것을 하나 골라 보여 주고,
// "다른 추천"으로 넘겨 볼 수 있다. "여기로 정했어요"를 누르면 홈 맨 위에 남는다(기록은 먹은 뒤에). 지금 보기 범위(전체 또는 그룹 하나)의 기록과 먹자 목록에서 고른다.
import { computed, ref, watch } from 'vue'
import { IonButton, IonIcon, IonModal } from '@ionic/vue'
import { refreshOutline, sparklesOutline } from 'ionicons/icons'
import { PICK_RULES, instantPicks, type InstantPick } from '@/lib/instantPick'
import { cellCenter, homeCell } from '@/lib/weather'
import { currentPosition, lastPosition, locationChoice } from '@/services/location'
import type { LatLng } from '@/types'
import { showOnMap } from '@/services/recordSheet'
import { decideToday } from '@/services/todayPick'
import { instantRequested } from '@/services/tipNotify'
import CoachTip from '@/components/CoachTip.vue'
import { useScope } from '@/services/scope'
import { useScopedWishes } from '@/services/wishActions'
import { useGroupsStore } from '@/stores/groups'

const { group, scopedEats } = useScope()
const wishes = useScopedWishes()
const groups = useGroupsStore()

const open = ref(false)
const picks = ref<InstantPick[]>([])
const index = ref(0)
const pick = computed<InstantPick | null>(() => picks.value[index.value] ?? null)
const groupName = computed(() => (!group.value && groups.multiple && pick.value ? groups.nameOf(pick.value.groupId) : ''))

/**
 * 어느 지역에서 고를지: 위치를 쓰기로 했으면 지금 있는 곳, 아니면 요즘(90일) 기록이 가장 많은 동네.
 * 서울에 있는데 여행 갔던 제주의 가게를 권하지 않게 한다. 둘 다 모르면 지역을 가리지 않는다.
 */
const near = ref<LatLng | null>(null)
const nearBy = ref<'here' | 'home' | null>(null)
async function findNear() {
  const here = lastPosition.value ?? (locationChoice.value === 'allowed' ? await currentPosition(3000) : null)
  if (here) { near.value = here; nearBy.value = 'here'; return }
  near.value = cellCenter(homeCell(scopedEats.value, new Date()))
  nearBy.value = near.value ? 'home' : null
}
const pickNow = () => instantPicks(scopedEats.value, wishes.value, new Date(), Math.random, 8, near.value)
const nearText = computed(() => (nearBy.value === 'here' ? `지금 있는 곳 ${PICK_RULES.nearKm}km 안에서 골랐어요` : nearBy.value === 'home' ? `요즘 주로 먹는 동네 ${PICK_RULES.nearKm}km 안에서 골랐어요` : '기록과 먹자 목록에서 골랐어요'))

async function start() {
  await findNear()
  picks.value = pickNow()
  index.value = 0
  open.value = true
}
// 추천 알림을 눌러 들어왔으면 바로 연다.
watch(instantRequested, (asked) => {
  if (!asked) return
  instantRequested.value = false
  void start()
}, { immediate: true })
/** 다른 추천: 다음 후보로. 끝까지 봤으면 다시 골라 처음부터. */
function next() {
  if (index.value + 1 < picks.value.length) { index.value += 1; return }
  const seen = pick.value?.key
  const again = pickNow()
  // 방금 본 것이 바로 또 나오지 않게 뒤로 보낸다.
  picks.value = again.length > 1 && again[0].key === seen ? [...again.slice(1), again[0]] : again
  index.value = 0
}
/**
 * 여기로 정했어요: 추천은 먹기 전에 보는 것이라 여기서 기록하지 않는다.
 * 홈 맨 위에 "오늘 먹기로 한 곳"으로 올려 두고, 먹은 뒤 거기서 "먹었어요"를 누른다.
 */
function decide() {
  const p = pick.value
  if (!p) return
  open.value = false
  decideToday({ title: p.title, groupId: p.groupId, place: p.place ?? null, menu: p.place ? p.menu ?? null : p.title, wishId: p.wish?.id ?? null })
}
function toMap() {
  const p = pick.value
  if (!p?.place) return
  open.value = false
  showOnMap(p.place.id)
}
</script>

<template>
  <button class="instant" @click="start">
    <ion-icon :icon="sparklesOutline" aria-hidden="true" />
    <span class="grow"><strong>지금 뭐 먹지?</strong><span class="muted">누르면 바로 하나 골라 드려요</span></span>
    <span class="go">바로 추천</span>
  </button>

  <ion-modal :is-open="open" :initial-breakpoint="1" :breakpoints="[0, 1]" class="auto-height" @did-dismiss="open = false">
    <div class="ion-padding sheet" aria-live="polite">
      <h2>지금 뭐 먹지?</h2>
      <template v-if="pick">
        <div class="pick">
          <span v-if="groupName" class="badge">{{ groupName }}</span>
          <strong class="title">{{ pick.title }}</strong>
          <span class="reason">{{ pick.reason }}</span>
          <span v-if="pick.sub" class="muted">{{ pick.sub }}</span>
        </div>
        <CoachTip id="instant-decide">정하면 홈 맨 위에 남아요. 기록은 <strong>먹은 뒤</strong> 거기서 “먹었어요”를 눌러요.</CoachTip>
        <ion-button expand="block" size="large" @click="decide">{{ pick.place ? '여기로 정했어요' : '이걸로 정했어요' }}</ion-button>
        <div class="row">
          <ion-button v-if="picks.length > 1" fill="outline" @click="next"><ion-icon slot="start" :icon="refreshOutline" />다른 추천</ion-button>
          <ion-button v-if="pick.place && pick.place.lat !== null" fill="outline" @click="toMap">지도에서 보기</ion-button>
        </div>
        <p class="muted small">{{ index + 1 }} / {{ picks.length }} · {{ nearText }}. 정해 두면 홈 맨 위에 남고, 먹고 나서 “먹었어요”를 누르면 기록돼요.</p>
      </template>
      <template v-else>
        <p class="muted">{{ near ? `${nearBy === 'here' ? '지금 있는 곳' : '요즘 주로 먹는 동네'} ${PICK_RULES.nearKm}km 안에는 ` : '' }}아직 골라 드릴 만한 곳이 없어요. 어제·오늘 간 곳은 빼고 골라요. 기록이 쌓이거나 담에먹자에 올려 두면 여기서 골라 드릴게요.</p>
      </template>
      <ion-button expand="block" fill="clear" color="medium" @click="open = false">닫기</ion-button>
    </div>
  </ion-modal>
</template>

<style scoped>
.instant { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 60px; margin-top: 14px; padding: 10px 14px; border: 1px solid var(--ion-color-primary); border-radius: 16px; background: var(--app-card); color: inherit; font: inherit; text-align: left; }
.instant:active { background: var(--app-accent-soft); }
.instant ion-icon { flex: none; font-size: 26px; color: var(--ion-color-primary); }
.instant .grow { flex: 1; min-width: 0; display: grid; }
.instant strong { font-size: 17px; }
.instant .muted { font-size: 14px; }
.instant .go { flex: none; padding: 8px 14px; border-radius: 20px; background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font-size: 15px; font-weight: 700; }

ion-modal.auto-height { --height: auto; }
.sheet { display: grid; gap: 12px; padding-bottom: calc(16px + env(safe-area-inset-bottom)); }
.sheet h2 { font-size: 16px; font-weight: 700; margin: 6px 0 0; color: var(--app-accent-text); }
.sheet p { margin: 0; }
.sheet ion-button { margin: 0; }
.pick { display: grid; gap: 4px; padding: 16px; border-radius: 16px; background: var(--app-accent-soft); }
.badge { justify-self: start; padding: 1px 8px; border-radius: 10px; background: var(--app-card); color: var(--app-accent-text); font-size: 12px; font-weight: 700; }
.title { font-size: 26px; font-weight: 800; line-height: 1.25; overflow-wrap: anywhere; }
.reason { font-size: 16px; font-weight: 700; color: var(--app-accent-text); }
.pick .muted { font-size: 15px; }
.row { display: flex; gap: 8px; }
.row ion-button { flex: 1; min-height: 48px; }
.small { font-size: 13px; text-align: center; }
</style>
