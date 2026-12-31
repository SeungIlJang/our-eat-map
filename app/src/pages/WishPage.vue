<script setup lang="ts">
// 먹자 탭.
//  - 담에먹자: "다음에 이거 먹자" 하고 말만 하고 잊는 것을 적어 둔다. 먹으면 "먹었어요".
//  - 시즌먹자: "이때는 이거 꼭 먹어야 해". 먹는 달을 골라 두면 그 철에 맨 위로 올라오고 홈에도 뜬다. 해마다 돌아온다.
// 둘 다 그룹의 목록이다(구성원이 함께 올리고 본다).
import { computed, nextTick, ref } from 'vue'
import { IonButton, IonContent, IonFooter, IonHeader, IonIcon, IonModal, IonPage, IonRefresher, IonRefresherContent, IonSkeletonText, IonTitle, IonToolbar, alertController, onIonViewWillEnter } from '@ionic/vue'
import { add, checkmark, chevronDown, chevronUp, notificationsOffOutline, notificationsOutline } from 'ionicons/icons'
import { notifyError, notifyInfo } from '@/services/recordSheet'
import { NOTIFY_DENIED_HELP, seasonNotifyChoice, turnOnSeasonNotify } from '@/services/seasonNotify'
import ScopeChips from '@/components/ScopeChips.vue'
import CoachTip from '@/components/CoachTip.vue'
import { relativeDay } from '@/lib/datetime'
import { laterList, seasonLabel, seasonList } from '@/lib/wishes'
import { markEaten, removeWish, unmarkEaten, useScopedWishes } from '@/services/wishActions'
import { useAuthStore } from '@/stores/auth'
import { useFiltersStore } from '@/stores/filters'
import { useGroupsStore } from '@/stores/groups'
import { useWishesStore } from '@/stores/wishes'
import type { Candidate, LatLng, Wish, WishKind } from '@/types'
import { api } from '@/api'
import { lastPosition } from '@/services/location'

const store = useWishesStore()
const groups = useGroupsStore()
const filters = useFiltersStore()
const auth = useAuthStore()
const scoped = useScopedWishes()

const TAB_KEY = 'oem_wish_tab'
const tab = ref<WishKind>(localStorage.getItem(TAB_KEY) === 'season' ? 'season' : 'later')
const setTab = (kind: WishKind) => { tab.value = kind; localStorage.setItem(TAB_KEY, kind) }
// 알림을 눌러 들어오면 시즌먹자를 보여 준다(App.vue 가 TAB_KEY 를 바꿔 둔다).
onIonViewWillEnter(() => { tab.value = localStorage.getItem(TAB_KEY) === 'season' ? 'season' : 'later' })

// ── 시즌 알림 ──
async function enableNotify() {
  const result = await turnOnSeasonNotify(store.wishes)
  if (result === 'denied') void notifyError(NOTIFY_DENIED_HELP)
  else if (result === 'web') void notifyInfo('알림을 켰어요. 실제 알림은 폰 앱에서 옵니다.')
  else void notifyInfo('철이 시작되는 달 1일 오전에 알려드릴게요')
}
/** 시즌먹자를 처음 올릴 때 한 번, 왜 필요한지 설명하고 나서 묻는다(폰의 권한 창은 "알림 받기"를 누른 뒤에 뜬다). */
async function askNotifyOnce() {
  if (seasonNotifyChoice.value !== null) return
  const alert = await alertController.create({
    header: '철이 되면 알려드릴까요?',
    message: '시즌먹자의 철이 시작되는 달 1일 오전에 폰 알림으로 알려드려요. 설정에서 언제든 끌 수 있어요.',
    buttons: [{ text: '괜찮아요', role: 'cancel' }, { text: '알림 받기', role: 'confirm' }],
  })
  await alert.present()
  const { role } = await alert.onDidDismiss()
  if (role === 'confirm') await enableNotify()
  else if (role === 'cancel') { seasonNotifyChoice.value = 'off'; localStorage.setItem('oem_season_notify', 'off') }
}

const now = ref(new Date())
const later = computed(() => laterList(scoped.value))
const season = computed(() => seasonList(scoped.value, now.value))
const showDone = ref(false)

/** 여러 그룹을 합쳐 볼 때만 어느 그룹 것인지 보여 준다. */
const showGroup = computed(() => groups.multiple && (filters.scope === 'all' || !groups.shown(filters.scope)))
const meta = (w: Wish) => [
  w.placeName,
  showGroup.value ? groups.nameOf(w.groupId) : null,
  w.userId !== null && w.userId !== auth.user?.id ? w.userName : null,
].filter(Boolean) as string[]

async function refresh(event: CustomEvent) {
  now.value = new Date()
  await store.sync()
  ;(event.target as HTMLIonRefresherElement).complete()
}

// ── 올리기·고치기 시트 ──
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
const SEASONS: { label: string; months: number[] }[] = [
  { label: '봄', months: [3, 4, 5] }, { label: '여름', months: [6, 7, 8] }, { label: '가을', months: [9, 10, 11] }, { label: '겨울', months: [12, 1, 2] },
]
const sheet = ref<{ open: boolean; kind: WishKind; editing: Wish | null }>({ open: false, kind: 'later', editing: null })
const form = ref({ title: '', placeName: '', memo: '', months: [] as number[], groupId: '', spot: null as LatLng | null })

// 지도 위치(선택): 적은 장소 이름으로 가게를 찾아 고르면 지도에 핀으로 나온다. 고르지 않아도 올릴 수 있다.
const spotResults = ref<Candidate[]>([])
const spotState = ref<'idle' | 'loading' | 'empty' | 'error'>('idle')
const placeEl = ref<HTMLInputElement | null>(null)
/** 찾은 곳 목록이 뜨면 시트가 길어져 장소 칸이 화면 위로 밀린다. 무엇을 찾았는지 보이게 장소 칸을 맨 위로 올린다. */
const showPlaceInput = () => nextTick(() => placeEl.value?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
async function findSpot() {
  const query = form.value.placeName.trim()
  if (!query) return
  spotState.value = 'loading'
  spotResults.value = []
  try {
    const { candidates } = await api.search(query, lastPosition.value)
    spotResults.value = candidates.filter((c) => c.lat !== null && c.lng !== null).slice(0, 5)
    spotState.value = spotResults.value.length ? 'idle' : 'empty'
    void showPlaceInput()
  } catch {
    spotState.value = 'error'
  }
}
function pickSpot(c: Candidate) {
  form.value.placeName = c.displayName ?? c.name
  form.value.spot = { lat: c.lat!, lng: c.lng! }
  spotResults.value = []
}
const resetSpot = () => { spotResults.value = []; spotState.value = 'idle' }
const more = ref(false) // 장소·메모 칸을 펼쳤는지
const titleEl = ref<HTMLInputElement | null>(null)

const defaultGroup = () => (filters.scope !== 'all' && groups.shown(filters.scope) ? filters.scope : groups.defaultGroupId)

function openNew(kind: WishKind) {
  form.value = { title: '', placeName: '', memo: '', months: kind === 'season' ? [new Date().getMonth() + 1] : [], groupId: defaultGroup(), spot: null }
  more.value = false
  resetSpot()
  sheet.value = { open: true, kind, editing: null }
}
function openEdit(wish: Wish) {
  form.value = { title: wish.title, placeName: wish.placeName ?? '', memo: wish.memo ?? '', months: [...wish.months], groupId: wish.groupId, spot: typeof wish.lat === 'number' && typeof wish.lng === 'number' ? { lat: wish.lat, lng: wish.lng } : null }
  resetSpot()
  more.value = !!(wish.placeName || wish.memo)
  sheet.value = { open: true, kind: wish.kind, editing: wish }
}
const focusTitle = () => { if (!sheet.value.editing) void nextTick(() => titleEl.value?.focus()) }

const toggleMonth = (m: number) => {
  form.value.months = form.value.months.includes(m) ? form.value.months.filter((x) => x !== m) : [...form.value.months, m]
}
const sameMonths = (a: number[], b: number[]) => a.length === b.length && a.every((m) => b.includes(m))
const pickSeason = (months: number[]) => { form.value.months = sameMonths(form.value.months, months) ? [] : [...months] }

const canSubmit = computed(() => form.value.title.trim().length > 0 && (sheet.value.kind === 'later' || form.value.months.length > 0))

function submit() {
  if (!canSubmit.value) return
  const { kind, editing } = sheet.value
  const f = form.value
  const base = {
    groupId: f.groupId || defaultGroup(),
    title: f.title.trim(),
    placeName: f.placeName.trim() || null,
    // 장소 이름을 지우면 지도 위치도 함께 지운다.
    lat: f.placeName.trim() ? f.spot?.lat ?? null : null,
    lng: f.placeName.trim() ? f.spot?.lng ?? null : null,
    memo: f.memo.trim() || null,
    months: kind === 'season' ? [...f.months].sort((a, b) => a - b) : [],
  }
  if (editing) store.save({ ...editing, ...base })
  else {
    store.save({ id: crypto.randomUUID(), kind, userId: auth.user?.id ?? null, userName: auth.user?.name ?? null, doneAt: null, createdAt: new Date().toISOString(), ...base })
    groups.use(base.groupId)
  }
  sheet.value.open = false
  if (kind === 'season' && !editing) void askNotifyOnce()
}

async function removeEditing() {
  const wish = sheet.value.editing
  if (!wish) return
  // 묻는 창에서 취소하면 고치던 시트를 그대로 둔다.
  if (await removeWish(wish)) sheet.value.open = false
}
</script>

<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar><ion-title>먹자</ion-title></ion-toolbar>
    </ion-header>

    <ion-content>
      <ion-refresher slot="fixed" @ion-refresh="refresh"><ion-refresher-content /></ion-refresher>
      <div class="page">
        <div class="tabs" role="tablist" aria-label="먹자 종류">
          <button role="tab" :aria-selected="tab === 'later'" :class="{ on: tab === 'later' }" @click="setTab('later')">
            담에먹자<span v-if="later.open.length" class="count">{{ later.open.length }}</span>
          </button>
          <button role="tab" :aria-selected="tab === 'season'" :class="{ on: tab === 'season' }" @click="setTab('season')">
            시즌먹자<span v-if="season.filter((v) => v.inSeason && !v.done).length" class="count">{{ season.filter((v) => v.inSeason && !v.done).length }}</span>
          </button>
        </div>
        <ScopeChips />
        <CoachTip id="wish-spot">장소를 적고 <strong>“지도에 표시할 곳 찾기”</strong>를 누르면 지도에 다른 색 핀으로 나와요. 안 해도 올릴 수 있어요.</CoachTip>

        <div v-if="store.syncError" class="banner" role="alert">
          <span class="grow">{{ store.syncError }}<template v-if="store.outbox.length"> 올린 것 {{ store.outbox.length }}건은 기기에 저장돼 있고, 연결되면 올라갑니다.</template></span>
          <ion-button size="small" fill="outline" :disabled="store.syncing" @click="store.sync()">다시 시도</ion-button>
        </div>

        <template v-if="store.firstLoading">
          <div v-for="i in 3" :key="i" class="card item skeleton" aria-busy="true"><ion-skeleton-text animated style="width: 50%; height: 20px" /><ion-skeleton-text animated style="width: 35%; height: 16px" /></div>
        </template>

        <!-- 담에먹자 -->
        <template v-else-if="tab === 'later'">
          <div v-if="later.open.length === 0 && later.done.length === 0" class="empty card">
            <div class="emoji" aria-hidden="true">🤝</div>
            <h2>“다음에 이거 먹자”</h2>
            <p>말만 하고 잊어버리기 전에 적어 두세요.<br />먹을 것 이름만 적으면 됩니다.</p>
            <ion-button size="large" @click="openNew('later')">담에먹자 올리기</ion-button>
          </div>
          <template v-else>
            <p v-if="later.open.length === 0" class="muted lead">적어 둔 것을 다 먹었어요. 또 생각나면 올려 주세요.</p>
            <ul>
              <li v-for="w in later.open" :key="w.id" class="card item">
                <button class="plain-button body" :aria-label="`${w.title} 고치기`" @click="openEdit(w)">
                  <span v-hold-copy="w.title" class="name">{{ w.title }}</span>
                  <span class="meta"><span v-for="m in meta(w)" :key="m">{{ m }}</span><span>{{ relativeDay(w.createdAt, now) }} 올림</span></span>
                  <span v-if="w.memo" class="memo">{{ w.memo }}</span>
                </button>
                <button class="eat" :aria-label="`${w.title} 먹었어요`" @click="markEaten(w)">먹었<br />어요</button>
              </li>
            </ul>

            <template v-if="later.done.length">
              <button class="plain-button fold" :aria-expanded="showDone" @click="showDone = !showDone">
                먹은 것 {{ later.done.length }}개<ion-icon :icon="showDone ? chevronUp : chevronDown" aria-hidden="true" />
              </button>
              <ul v-if="showDone">
                <li v-for="w in later.done" :key="w.id" class="card item done">
                  <button class="plain-button body" :aria-label="`${w.title} 고치기`" @click="openEdit(w)">
                    <span v-hold-copy="w.title" class="name">{{ w.title }}</span>
                    <span class="meta"><span v-for="m in meta(w)" :key="m">{{ m }}</span><span>{{ relativeDay(w.doneAt!, now) }} 먹음</span></span>
                  </button>
                  <button class="eat ghost" :aria-label="`${w.title} 다시 올리기`" @click="unmarkEaten(w)">다시<br />올리기</button>
                </li>
              </ul>
            </template>
          </template>
        </template>

        <!-- 시즌먹자 -->
        <template v-else>
          <div v-if="season.length === 0" class="empty card">
            <div class="emoji" aria-hidden="true">🍂</div>
            <h2>“이때는 이거 꼭 먹어야 해”</h2>
            <p>철마다 챙겨 먹는 것을 적어 두세요.<br />그 달이 되면 맨 위와 홈에 알려드려요.</p>
            <ion-button size="large" @click="openNew('season')">시즌먹자 올리기</ion-button>
          </div>
          <template v-else>
          <button class="plain-button notify" :class="{ on: seasonNotifyChoice === 'on' }" :disabled="seasonNotifyChoice === 'on'" @click="enableNotify">
            <ion-icon :icon="seasonNotifyChoice === 'on' ? notificationsOutline : notificationsOffOutline" aria-hidden="true" />
            <span>{{ seasonNotifyChoice === 'on' ? '철이 시작되는 달 1일에 알려드려요' : '철이 되면 알림 받기' }}</span>
          </button>
          <ul>
            <li v-for="v in season" :key="v.wish.id" class="card item" :class="{ done: v.done, off: !v.inSeason }">
              <button class="plain-button body" :aria-label="`${v.wish.title} 고치기`" @click="openEdit(v.wish)">
                <span v-hold-copy="v.wish.title" class="name">{{ v.wish.title }}</span>
                <span class="meta">
                  <span class="badge" :class="{ now: v.inSeason }">{{ v.inSeason ? '지금 철' : `${v.until}달 뒤` }}</span>
                  <span>{{ seasonLabel(v.wish.months) }}</span>
                  <span v-for="m in meta(v.wish)" :key="m">{{ m }}</span>
                </span>
                <span v-if="v.wish.memo" class="memo">{{ v.wish.memo }}</span>
              </button>
              <button v-if="v.inSeason && !v.done" class="eat" :aria-label="`${v.wish.title} 먹었어요`" @click="markEaten(v.wish)">먹었<br />어요</button>
              <button v-else-if="v.done" class="eat ghost" :aria-label="`${v.wish.title} 이번 철에 먹음. 누르면 되돌립니다`" @click="unmarkEaten(v.wish)"><ion-icon :icon="checkmark" aria-hidden="true" /><br />먹음</button>
            </li>
          </ul>
          </template>
        </template>
      </div>
    </ion-content>

    <!-- 올리기 버튼은 엄지가 닿는 아래에. 오른쪽은 떠 있는 + 버튼 자리라 비워 둔다. -->
    <ion-footer class="ion-no-border">
      <div class="bar" data-toast-anchor>
        <ion-button expand="block" fill="outline" @click="openNew(tab)"><ion-icon slot="start" :icon="add" />{{ tab === 'later' ? '담에먹자 올리기' : '시즌먹자 올리기' }}</ion-button>
      </div>
    </ion-footer>

    <ion-modal :is-open="sheet.open" :initial-breakpoint="1" :breakpoints="[0, 1]" class="auto-height" @did-present="focusTitle" @did-dismiss="sheet.open = false">
      <div class="ion-padding sheet">
        <h2>{{ sheet.kind === 'later' ? '담에먹자' : '시즌먹자' }}{{ sheet.editing ? ' 고치기' : '' }}</h2>
        <form @submit.prevent="submit">
          <input
            ref="titleEl" v-model="form.title" class="input" maxlength="40" autocomplete="off" enterkeyhint="done"
            :placeholder="sheet.kind === 'later' ? '먹을 것 (예: 곱창, 마라탕)' : '먹을 것 (예: 방어회, 콩국수)'" aria-label="먹을 것"
          />

          <div v-if="sheet.kind === 'season'" class="field">
            <span class="label">언제 먹나요</span>
            <div class="chips wrap">
              <button v-for="s in SEASONS" :key="s.label" type="button" class="chip" :class="{ on: sameMonths(form.months, s.months) }" :aria-pressed="sameMonths(form.months, s.months)" @click="pickSeason(s.months)">{{ s.label }}</button>
            </div>
            <div class="months" role="group" aria-label="먹는 달">
              <button v-for="m in MONTHS" :key="m" type="button" class="chip month" :class="{ on: form.months.includes(m) }" :aria-pressed="form.months.includes(m)" @click="toggleMonth(m)">{{ m }}월</button>
            </div>
          </div>

          <div v-if="groups.multiple" class="field">
            <span class="label">어느 그룹</span>
            <div class="chips wrap">
              <button v-for="g in groups.visible" :key="g.id" type="button" class="chip" :class="{ on: form.groupId === g.id }" :aria-pressed="form.groupId === g.id" @click="form.groupId = g.id">{{ g.name }}</button>
            </div>
          </div>

          <template v-if="more">
            <input ref="placeEl" v-model="form.placeName" class="input place-input" maxlength="60" autocomplete="off" placeholder="어디서 (선택)" aria-label="어디서" />
            <!-- 지도 위치(선택): 고르면 지도 탭에 핀으로 나온다. -->
            <p v-if="form.spot" class="spot on"><span class="grow">지도에 표시돼요</span><button type="button" class="plain-button spot-btn" @click="form.spot = null">표시 안 하기</button></p>
            <button v-else-if="form.placeName.trim()" type="button" class="plain-button spot-btn" :disabled="spotState === 'loading'" @click="findSpot">{{ spotState === 'loading' ? '찾는 중…' : '지도에 표시할 곳 찾기 (선택)' }}</button>
            <p v-if="spotState === 'empty'" class="muted">찾은 곳이 없어요. 가게 이름을 조금 바꿔 보세요. 표시하지 않아도 올릴 수 있어요.</p>
            <p v-if="spotState === 'error'" class="muted">장소 검색에 연결하지 못했어요.</p>
            <ul v-if="spotResults.length" class="spots">
              <li v-for="c in spotResults" :key="c.kakaoPlaceId ?? c.publicId ?? c.name + c.address">
                <button type="button" class="plain-button spot-row" @click="pickSpot(c)"><strong>{{ c.displayName ?? c.name }}</strong><span v-if="c.address" class="muted">{{ c.address }}</span></button>
              </li>
            </ul>
            <input v-model="form.memo" class="input" maxlength="200" autocomplete="off" placeholder="메모 (선택)" aria-label="메모" />
          </template>
          <button v-else type="button" class="plain-button more" @click="more = true">+ 장소·메모 적기</button>

          <ion-button type="submit" expand="block" size="large" :disabled="!canSubmit">{{ sheet.editing ? '저장' : '올리기' }}</ion-button>
          <div class="row">
            <ion-button v-if="sheet.editing" fill="clear" color="danger" @click="removeEditing">지우기</ion-button>
            <ion-button fill="clear" color="medium" @click="sheet.open = false">취소</ion-button>
          </div>
        </form>
      </div>
    </ion-modal>
  </ion-page>
</template>

<style scoped>
ion-title { font-weight: 800; font-size: 20px; }
.page { max-width: 640px; margin: 0 auto; padding: 0 16px 24px; }
.lead { margin: 12px 4px; }

/* 담에먹자 / 시즌먹자 전환. 반씩 나눈 큰 버튼. */
.tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 4px; margin: 0 0 12px; background: var(--app-accent-soft); border-radius: 14px; }
.tabs button { min-height: 48px; border: 0; border-radius: 10px; background: none; color: var(--app-muted); font: inherit; font-size: 17px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 6px; }
.tabs button.on { background: var(--app-card); color: var(--ion-color-primary); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12); }
.tabs button:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
.count { min-width: 22px; padding: 0 6px; border-radius: 11px; background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font-size: 13px; line-height: 22px; }

ul { list-style: none; padding: 0; margin: 8px 0 0; display: grid; gap: 8px; }
.item { display: flex; align-items: center; gap: 12px; padding: 12px 12px 12px 14px; }
.item.skeleton { display: block; margin-top: 8px; }
.body { flex: 1; min-width: 0; display: grid; gap: 2px; min-height: 52px; align-content: center; }
.name { font-size: 18px; font-weight: 700; overflow-wrap: anywhere; }
.meta { display: flex; flex-wrap: wrap; align-items: center; column-gap: 10px; row-gap: 2px; font-size: 14px; color: var(--app-muted); }
.memo { font-size: 14px; overflow-wrap: anywhere; }
.done .name { text-decoration: line-through; color: var(--app-muted); font-weight: 600; }
.off .name { font-weight: 600; }
.badge { padding: 1px 8px; border-radius: 10px; border: 1px solid var(--app-border); font-size: 13px; font-weight: 700; }
.badge.now { border-color: transparent; background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); }

.eat {
  flex: none; width: 60px; min-height: 52px; border-radius: 12px; border: 1px solid var(--ion-color-primary);
  background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font: inherit; font-size: 14px; font-weight: 700; line-height: 1.2;
}
.eat:active { background: var(--ion-color-primary-shade); }
.eat.ghost { background: none; color: var(--app-muted); border-color: var(--app-border); font-weight: 600; }
.eat.ghost:active { background: var(--app-accent-soft); }
.eat:focus-visible { outline: 3px solid var(--ion-color-primary-tint); outline-offset: 2px; }

.notify { display: flex; align-items: center; gap: 8px; min-height: 44px; margin: 0 4px; color: var(--ion-color-primary); font-size: 15px; font-weight: 600; }
.notify.on { color: var(--app-muted); font-weight: 400; }
.notify ion-icon { font-size: 20px; }
.fold { display: flex; align-items: center; gap: 6px; min-height: 48px; margin: 12px 4px 0; color: var(--app-muted); font-size: 15px; font-weight: 700; }

.bar { display: flex; padding: 10px 92px 10px 16px; background: var(--ion-background-color); border-top: 1px solid var(--app-border); }
.bar ion-button { flex: 1; margin: 0; min-height: 48px; }

ion-modal.auto-height { --height: auto; }
/* 키보드가 올라와 화면이 좁아져도 시트가 화면을 넘지 않게 하고, 넘치는 만큼은 시트 안에서 스크롤한다. */
.sheet { display: grid; gap: 12px; padding-bottom: calc(16px + env(safe-area-inset-bottom)); max-height: calc(100dvh - 24px); overflow-y: auto; overscroll-behavior: contain; }
.place-input { scroll-margin-top: 12px; }
.sheet form { display: grid; gap: 12px; }
.sheet h2 { font-size: 21px; font-weight: 700; margin: 6px 0 0; }
.sheet ion-button { margin: 0; }
.input { min-height: 52px; width: 100%; border: 1px solid var(--app-border); border-radius: 12px; padding: 0 14px; background: var(--app-card); color: inherit; font: inherit; font-size: 18px; }
.input:focus { outline: 2px solid var(--ion-color-primary); outline-offset: -1px; }
.spot { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 15px; font-weight: 600; color: var(--ion-color-primary); }
.spot .grow { flex: 1; }
.spot-btn { min-height: 44px; color: var(--ion-color-primary); font-size: 15px; font-weight: 700; justify-self: start; }
/* 찾은 곳은 세 곳쯤만 보이고 나머지는 목록 안에서 넘겨 본다(목록이 길어 입력 칸과 저장 버튼을 밀어내지 않게). */
.spots { max-height: 172px; overflow-y: auto; overscroll-behavior: contain; margin: 0; gap: 0; border: 1px solid var(--app-border); border-radius: 12px; background: var(--app-card); }
.spots li + li { border-top: 1px solid var(--app-border); }
.spot-row { display: grid; gap: 2px; width: 100%; min-height: 52px; padding: 8px 14px; }
.spot-row strong { font-size: 16px; }
.spot-row .muted { font-size: 13px; }
.field { display: grid; gap: 8px; }
.label { font-size: 14px; font-weight: 700; color: var(--app-muted); }
.months { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
.month { padding: 0; justify-content: center; text-align: center; }
.more { min-height: 44px; color: var(--ion-color-primary); font-size: 15px; font-weight: 600; }
.row { display: flex; justify-content: space-between; flex-direction: row-reverse; }
</style>
