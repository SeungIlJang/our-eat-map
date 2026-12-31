<script setup lang="ts">
import { BUILD_ID } from '@/services/liveUpdate'
import { buildLabel } from '@/lib/liveUpdate'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSkeletonText, IonTitle, IonToolbar, onIonViewWillEnter,
} from '@ionic/vue'
import { nearNow, refreshHere } from '@/services/near'
import { chevronForward, notificationsOffOutline, notificationsOutline, settingsOutline, star } from 'ionicons/icons'
import { api } from '@/api'
import { relativeDay } from '@/lib/datetime'
import { findVisited, formatDistance, visitedPlaces } from '@/lib/places'
import { recommendByGroup, type Suggestion } from '@/lib/recommend'
import { tipActive } from '@/lib/tipPrefs'
import { tipPrefOf } from '@/services/tipPrefs'
import { useGroupsStore } from '@/stores/groups'
import { addLater } from '@/services/wishActions'
import { eatWeatherKey } from '@/lib/weather'
import { loadWeather, todayWeather, weatherOn } from '@/services/weather'
import { PERIOD_LABEL, concentration, filterEats, menuCountText, rankMenus, rankPlaces, stalePlaces, type Period, type RankSort } from '@/lib/stats'
import { currentPosition, locationChoice } from '@/services/location'
import { locationIntro, openRecord, openRecordWith, recordAgain, showPlaceRecords } from '@/services/recordSheet'
import { useEatsStore } from '@/stores/eats'
import ScopeChips from '@/components/ScopeChips.vue'
import WishHome from '@/components/WishHome.vue'
import InstantPick from '@/components/InstantPick.vue'
import TodayPick from '@/components/TodayPick.vue'
import SecondPick from '@/components/SecondPick.vue'
import { decideToday } from '@/services/todayPick'
import CoachTip from '@/components/CoachTip.vue'
import AlertsSheet from '@/components/AlertsSheet.vue'
import { mealNotifyOn } from '@/services/mealNotify'
import { tipNotifyOn } from '@/services/tipNotify'
import { seasonNotifyChoice } from '@/services/seasonNotify'
import { useWishesStore } from '@/stores/wishes'
import { useScope } from '@/services/scope'
import { useFiltersStore } from '@/stores/filters'
import { PLACE_TYPES, PLACE_TYPE_LABEL, type Candidate } from '@/types'

const store = useEatsStore()
const filters = useFiltersStore()
const { group, scopedEats } = useScope()

// 종 아이콘: 켜 둔 알림이 앞으로 언제 울리는지 본다. 하나도 켜지 않았으면 꺼진 종으로 보인다.
const alertsOpen = ref(false)
const anyAlertOn = computed(() => tipNotifyOn.value || mealNotifyOn.value || seasonNotifyChoice.value === 'on')

const PERIODS: Period[] = ['month', '3months', 'all']
const SORTS: { value: RankSort; label: string }[] = [{ value: 'count', label: '횟수' }, { value: 'rating', label: '별점' }, { value: 'recent', label: '최근' }]

const filtered = computed(() => filterEats(scopedEats.value, { period: filters.period, types: filters.types, now: new Date() }))
const ranking = computed(() => rankPlaces(filtered.value, filters.sort))
const insight = computed(() => concentration(ranking.value))
const menuRanks = computed(() => rankMenus(filtered.value, filters.sort))
const visibleMenus = computed(() => (showAll.value ? menuRanks.value : menuRanks.value.slice(0, SHORT)))
// 오늘의 추천: 그룹마다 그 그룹의 기록으로 따로 추천한다(기간·유형 필터와는 상관없다).
// 전체 보기에서는 지금 추천을 받기로 한 그룹(그룹 탭의 추천 설정: 받기 · 요일 · 시간)을 돌아가며, 그룹을 고르면 그 그룹만.
const groupsStore = useGroupsStore()
// 먼 곳의 기록으로는 추천하지 않는다: 지금 있는 곳(모르면 요즘 주로 먹는 동네)에서 30km 안.
const tipNear = computed(() => nearNow(store.eats))
const tips = computed(() => {
  const now = new Date()
  const list = group.value ? [group.value] : groupsStore.visible
  return recommendByGroup(list, store.eats, now, { today: todayWeather(), of: (eat) => weatherOn(eatWeatherKey(eat)) }, (id) => tipActive(tipPrefOf(id), now), 12, tipNear.value.near)
    .filter((t) => !answered.value.includes(tipKey(t))).slice(0, 3)
})

// 추천에 답하면(이걸로 정했어요 · 담에먹자) 그 추천은 오늘 다시 보이지 않는다. 날짜가 바뀌면 다시 나온다.
const ANSWERED_KEY = 'oem_tips_answered'
const todayKey = () => new Date().toDateString()
const tipKey = (t: Suggestion) => `${t.groupId ?? ''}|${t.kind}|${t.menu ?? ''}|${t.place?.id ?? ''}`
const readAnswered = (): string[] => { try { const v = JSON.parse(localStorage.getItem(ANSWERED_KEY) || 'null'); return v?.day === todayKey() && Array.isArray(v.keys) ? v.keys : [] } catch { return [] } }
const answered = ref<string[]>(readAnswered())
function answer(t: Suggestion) {
  answered.value = [...answered.value, tipKey(t)]
  localStorage.setItem(ANSWERED_KEY, JSON.stringify({ day: todayKey(), keys: answered.value }))
}
/** 이걸로 정했어요: 추천은 먹기 전에 보는 것이라 바로 기록하지 않고, 홈 맨 위에 "오늘 먹기로 한 곳"으로 올려 둔다. */
function pickTip(t: Suggestion) {
  const title = t.place?.name ?? t.menu
  if (!title) return
  decideToday({ title, groupId: t.groupId ?? groupsStore.defaultGroupId, place: t.place ?? null, menu: t.menu ?? null, wishId: null })
  answer(t)
}
/** 담에먹자: 오늘은 아니고 다음에. */
function laterTip(t: Suggestion) {
  if (!t.menu) return
  addLater(t.menu, t.place?.name ?? null, t.groupId)
  answer(t)
}
// 기록에 그날의 날씨를 붙여 둔다(뭉갠 가게 좌표와 날짜만 서버로 간다). 기록이 바뀌면 모자란 것만 더 받는다.
watch(() => store.eats.length, () => { void loadWeather(store.eats) }, { immediate: true })
// 목록은 처음에 3개만 보이고, "더 보기"로 펼친다(홈이 길어지지 않게).
const SHORT = 3
const stale = computed(() => stalePlaces(rankPlaces(scopedEats.value), new Date(), 30, 30))
const staleAll = ref(false)
const visibleStale = computed(() => (staleAll.value ? stale.value : stale.value.slice(0, SHORT)))

const showAll = ref(false)
const visibleRanking = computed(() => (showAll.value ? ranking.value : ranking.value.slice(0, SHORT)))
watch(() => [filters.period, filters.types, filters.sort, filters.rankBy], () => { showAll.value = false })

const insightText = computed(() => {
  const c = insight.value
  if (!c) return null
  const period = filters.period === 'all' ? '지금까지' : filters.period === 'month' ? '이번 달' : '최근 3개월'
  if (c.places <= 3) return { main: `${period} ${c.total}번, ${c.places}곳에서 먹었어요`, sub: c.total >= 3 ? '새로운 곳을 한 번 가 보는 건 어때요?' : '기록이 쌓이면 어디에 몰려 있는지 알려드려요.' }
  return {
    main: `${period} ${c.total}번 중 상위 3곳이 ${c.topCount}번 (${c.percent}%)`,
    sub: c.percent >= 60 ? '같은 곳에 꽤 몰려 있어요.' : c.percent >= 40 ? '자주 가는 곳이 뚜렷한 편이에요.' : '여러 곳을 골고루 다니고 있어요.',
  }
})

// 근처의 아직 안 가본 곳. 위치를 쓰기로 한 경우에만 찾는다.
const unvisited = ref<Candidate[]>([])
const unvisitedState = ref<'idle' | 'loading' | 'ok' | 'error'>('idle')
async function loadUnvisited() {
  if (locationChoice.value !== 'allowed') return
  unvisitedState.value = 'loading'
  const pos = await currentPosition()
  if (!pos) { unvisitedState.value = 'idle'; return }
  try {
    const { candidates } = await api.nearby(pos, 500)
    const mine = visitedPlaces(store.eats)
    // 음식점만 보여 준다(카페·편의점은 뺀다).
    unvisited.value = candidates.filter((c) => c.type === 'restaurant' && !findVisited(c, mine)).slice(0, 5)
    unvisitedState.value = 'ok'
  } catch {
    unvisitedState.value = 'error'
  }
}
onMounted(loadUnvisited)
onIonViewWillEnter(refreshHere)
const onShown = () => { if (document.visibilityState === 'visible') refreshHere() }
onMounted(() => document.addEventListener('visibilitychange', onShown))
onUnmounted(() => document.removeEventListener('visibilitychange', onShown))
watch(locationChoice, loadUnvisited)

async function refresh(event: CustomEvent) {
  await Promise.all([store.sync(), useWishesStore().sync(), loadUnvisited()])
  ;(event.target as HTMLIonRefresherElement).complete()
}

const rating = (value: number | null) => (value === null ? null : value.toFixed(1))
</script>

<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <!-- 제목 옆 버전: 지금 폰에 적용된 화면이 어느 것인지(OTA 가 들어왔는지) 바로 보이게 한다.
             아이콘이 둘이라 좁은 폰에서 잘리지 않게 만든 날짜·시각만 적는다(버전 번호까지는 설정에 있다). -->
        <ion-title>모두의 먹지도 <span class="version">{{ buildLabel(BUILD_ID) }}</span></ion-title>
        <ion-buttons slot="end">
          <ion-button class="tour-bell" aria-label="알림 확인" @click="alertsOpen = true"><ion-icon slot="icon-only" :icon="anyAlertOn ? notificationsOutline : notificationsOffOutline" /></ion-button>
          <ion-button class="tour-settings" router-link="/settings" aria-label="설정"><ion-icon slot="icon-only" :icon="settingsOutline" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <AlertsSheet :open="alertsOpen" @close="alertsOpen = false" />

    <ion-content>
      <ion-refresher slot="fixed" @ion-refresh="refresh"><ion-refresher-content /></ion-refresher>
      <div class="page">
        <!-- 1. 전체/그룹 · 기간 · 유형 -->
        <ScopeChips />
        <div class="chips" aria-label="기간">
          <button v-for="p in PERIODS" :key="p" class="chip" :class="{ on: filters.period === p }" :aria-pressed="filters.period === p" @click="filters.period = p">{{ PERIOD_LABEL[p] }}</button>
          <span class="divider" aria-hidden="true" />
          <button v-for="t in PLACE_TYPES" :key="t" class="chip" :class="{ on: filters.types.includes(t) }" :aria-pressed="filters.types.includes(t)" @click="filters.toggleType(t)">{{ PLACE_TYPE_LABEL[t] }}</button>
        </div>

        <div v-if="store.syncError" class="banner" role="alert">
          <span class="grow">{{ store.syncError }}<template v-if="store.outbox.length"> 기록 {{ store.outbox.length }}건은 기기에 저장돼 있고, 연결되면 올라갑니다.</template></span>
          <ion-button size="small" fill="outline" :disabled="store.syncing" @click="store.sync()">다시 시도</ion-button>
        </div>

        <!-- 오늘 먹기로 한 곳: 추천에서 정해 둔 것. 먹은 뒤 여기서 기록한다. -->
        <TodayPick />
        <!-- 2차 추천: 방금 식사를 기록했을 때만 나온다. -->
        <SecondPick />

        <!-- 2. 먹자: 지금 먹을 철 · 담에먹자 -->
        <WishHome />

        <!-- 첫 로딩: 스켈레톤 -->
        <template v-if="store.firstLoading">
          <div class="card" aria-busy="true"><ion-skeleton-text animated style="width: 70%; height: 22px" /><ion-skeleton-text animated style="width: 45%; height: 16px" /></div>
          <div v-for="i in 4" :key="i" class="card rank skeleton"><ion-skeleton-text animated style="width: 55%; height: 20px" /><ion-skeleton-text animated style="width: 80%; height: 16px" /></div>
        </template>

        <!-- 기록이 하나도 없음 -->
        <div v-else-if="scopedEats.length === 0" class="empty card">
          <div class="emoji" aria-hidden="true">🍽️</div>
          <h2>{{ group ? `${group.name}의 첫 기록을 남겨 보세요` : '첫 기록을 남겨 보세요' }}</h2>
          <p>밖에서 먹을 때마다 기록하면<br />어디를 몇 번 갔는지 순위로 보여드려요.</p>
          <CoachTip id="home-add">오른쪽 아래 <strong>＋ 버튼</strong>으로도 언제든 기록할 수 있어요. 장소만 골라 저장해도 돼요.</CoachTip>
          <ion-button size="large" @click="openRecord">먹은 것 기록하기</ion-button>
        </div>

        <template v-else>
          <!-- 바로 추천: 누르면 즉시 하나 골라 준다(오늘의 추천과 달리 조건을 기다리지 않는다). -->
          <InstantPick />

          <!-- 오늘의 추천: 음식 관련 날 · 요일 습관 · 너무 자주 먹은 메뉴. 건넬 말이 없으면 보이지 않는다. -->
          <section v-if="tips.length" class="card tips" aria-label="오늘의 추천">
            <h2>오늘의 추천</h2>
            <div v-for="tip in tips" :key="tipKey(tip)" class="tip-item">
              <span v-if="groupsStore.multiple && tip.groupName" class="tip-group">{{ tip.groupName }}</span>
              <component :is="tip.place ? 'button' : 'div'" class="tip" :class="{ 'plain-button': tip.place }" :aria-label="tip.place ? `${tip.text} ${tip.place.name} 기록 보기` : undefined" @click="tip.place && showPlaceRecords(tip.place)">
                <span class="grow"><strong>{{ tip.text }}</strong><span v-if="tip.sub" class="muted">{{ tip.sub }}</span></span>
                <ion-icon v-if="tip.place" :icon="chevronForward" aria-hidden="true" />
              </component>
              <!-- 답하기: 오늘 먹을 거면 정해 두고(먹은 뒤 홈 맨 위에서 기록), 오늘이 아니면 담에먹자에 올린다. -->
              <div v-if="tip.place || tip.menu" class="tip-actions">
                <button class="tip-btn main" @click="pickTip(tip)">{{ tip.place ? '여기로 정했어요' : '이걸로 정했어요' }}</button>
                <button v-if="tip.menu" class="tip-btn" @click="laterTip(tip)">담에먹자</button>
              </div>
            </div>
            <p v-if="tips.some((t) => t.kind === 'weather')" class="credit">날씨 자료: Open-Meteo.com</p>
          </section>

          <!-- 3. 인사이트 -->
          <div v-if="insightText" class="card insight">
            <strong>{{ insightText.main }}</strong>
            <span>{{ insightText.sub }}</span>
          </div>

          <CoachTip id="home-rank"><strong>가게를 누르면</strong> 그 가게의 기록만 볼 수 있어요. “또 갔어요”는 한 번 눌러 바로 기록돼요.</CoachTip>

          <!-- 4. 많이 간 순 -->
          <div class="section-head">
            <div class="rank-by" role="group" aria-label="순위 기준">
              <button :class="{ on: filters.rankBy === 'place' }" :aria-pressed="filters.rankBy === 'place'" @click="filters.rankBy = 'place'">많이 간 곳</button>
              <button :class="{ on: filters.rankBy === 'menu' }" :aria-pressed="filters.rankBy === 'menu'" @click="filters.rankBy = 'menu'">많이 먹은 메뉴</button>
            </div>
            <div class="sort" role="group" aria-label="정렬">
              <button v-for="s in SORTS" :key="s.value" :class="{ on: filters.sort === s.value }" :aria-pressed="filters.sort === s.value" @click="filters.sort = s.value">{{ s.label }}</button>
            </div>
          </div>

          <div v-if="ranking.length === 0" class="empty card">
            <h2>이 조건에 맞는 기록이 없어요</h2>
            <p>기간이나 유형을 바꿔 보세요.</p>
            <ion-button fill="outline" @click="filters.period = 'all'; filters.types = []">전체 보기</ion-button>
          </div>

          <!-- 메뉴 순위: 같은 곳이라도 메뉴마다 따로 센다(시장, 메뉴가 여러 가지인 식당). -->
          <template v-if="filters.rankBy === 'menu' && ranking.length">
            <div v-if="menuRanks.length === 0" class="empty card">
              <h2>메뉴를 적은 기록이 아직 없어요</h2>
              <p>기록할 때 메뉴를 적으면 무엇을 몇 번 먹었는지 세어 드려요.</p>
            </div>
            <ol class="ranking">
              <li v-for="(item, index) in visibleMenus" :key="item.key" class="card rank">
                <span class="no" :class="{ top: index < 3 }">{{ index + 1 }}</span>
                <div class="body">
                  <div class="name">{{ item.menu }}</div>
                  <div class="meta">
                    <span v-hold-copy="item.place.name">{{ item.place.name }}</span>
                    <span><strong>{{ item.count }}번</strong></span>
                    <span v-if="item.avgRating !== null" class="stars"><ion-icon :icon="star" aria-hidden="true" />{{ rating(item.avgRating) }}</span>
                    <span>{{ relativeDay(item.lastEatenAt) }}</span>
                  </div>
                </div>
                <button class="again wide" :aria-label="`${item.place.name} ${item.menu} 또 먹었어요`" @click="recordAgain(item.place, [item.menu])">또<br />먹었어요</button>
              </li>
            </ol>
            <ion-button v-if="menuRanks.length > SHORT" expand="block" fill="clear" @click="showAll = !showAll">{{ showAll ? '접기' : `${menuRanks.length - SHORT}개 더 보기` }}</ion-button>
          </template>

          <ol v-else class="ranking">
            <li v-for="(item, index) in visibleRanking" :key="item.place.id" class="card rank">
              <span class="no" :class="{ top: index < 3 }">{{ index + 1 }}</span>
              <!-- 가게를 누르면 기록 탭으로 가서 이 가게의 기록만 본다. -->
              <button class="plain-button body" :aria-label="`${item.place.name} 기록 보기`" @click="showPlaceRecords(item.place)">
                <div v-hold-copy="item.place.name" class="name">{{ item.place.name }}</div>
                <div class="meta">
                  <span>{{ PLACE_TYPE_LABEL[item.place.type] }}</span>
                  <span><strong>{{ item.count }}번</strong></span>
                  <span v-if="item.avgRating !== null" class="stars"><ion-icon :icon="star" aria-hidden="true" />{{ rating(item.avgRating) }}</span>
                  <span>{{ relativeDay(item.lastEatenAt) }}</span>
                </div>
                <div v-if="item.menus.length" class="menus">{{ menuCountText(item.menus) }}</div>
              </button>
              <button class="again" :aria-label="`${item.place.name} 또 갔어요`" @click="recordAgain(item.place)">또<br />갔어요</button>
            </li>
          </ol>
          <ion-button v-if="filters.rankBy === 'place' && ranking.length > SHORT" expand="block" fill="clear" @click="showAll = !showAll">{{ showAll ? '접기' : `${ranking.length - SHORT}곳 더 보기` }}</ion-button>

          <!-- 5. 안 간 지 오래된 곳 -->
          <template v-if="stale.length">
            <h2 class="section-title">안 간 지 오래된 곳</h2>
            <ul class="simple">
              <li v-for="item in visibleStale" :key="item.place.id" class="card rank">
                <div class="body">
                  <div v-hold-copy="item.place.name" class="name">{{ item.place.name }}</div>
                  <div class="meta"><span>{{ item.count }}번 갔던 곳</span><span>마지막 {{ relativeDay(item.lastEatenAt) }}</span></div>
                </div>
                <button class="again" :aria-label="`${item.place.name} 또 갔어요`" @click="recordAgain(item.place)">또<br />갔어요</button>
              </li>
            </ul>
            <ion-button v-if="stale.length > SHORT" expand="block" fill="clear" @click="staleAll = !staleAll">{{ staleAll ? '접기' : `${stale.length - SHORT}곳 더 보기` }}</ion-button>
          </template>
        </template>

        <!-- 5. 근처의 아직 안 가본 곳 -->
        <div>
          <template v-if="locationChoice !== 'allowed'">
            <h2 class="section-title">근처의 아직 안 가본 음식점</h2>
            <div class="card hint">
              <span class="grow">위치를 켜면 주변에서 아직 안 가본 곳을 알려드려요.</span>
              <ion-button fill="outline" @click="locationIntro.open = true">위치 켜기</ion-button>
            </div>
          </template>
          <template v-else-if="unvisitedState === 'loading' || unvisited.length || unvisitedState === 'error'">
            <h2 class="section-title">근처의 아직 안 가본 음식점</h2>
            <div v-if="unvisitedState === 'loading'" class="card" aria-busy="true"><ion-skeleton-text animated style="width: 60%; height: 18px" /><ion-skeleton-text animated style="width: 40%; height: 16px" /></div>
            <div v-else-if="unvisitedState === 'error'" class="banner" role="alert">
              <span class="grow">주변 장소를 불러오지 못했습니다.</span>
              <ion-button size="small" fill="outline" @click="loadUnvisited">다시 시도</ion-button>
            </div>
            <ul v-else class="simple">
              <li v-for="c in unvisited" :key="c.publicId ?? c.kakaoPlaceId ?? c.name" class="card rank">
                <div class="body">
                  <div v-hold-copy="c.displayName ?? c.name" class="name">{{ c.displayName ?? c.name }}</div>
                  <div class="meta"><span>{{ PLACE_TYPE_LABEL[c.type] }}</span><span>{{ formatDistance(c.distance) }}</span></div>
                </div>
                <button class="again" :aria-label="`${c.name} 기록하기`" @click="openRecordWith(c)">가<br />봤어요</button>
              </li>
            </ul>
          </template>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.version { margin-left: 4px; font-size: 12px; font-weight: 500; color: var(--app-muted); }
/* 아래 여백: 떠 있는 + 버튼이 마지막 항목을 가리지 않게 한다. */
.page { max-width: 640px; margin: 0 auto; padding: 4px 16px 110px; }
ion-title { font-weight: 800; font-size: 20px; }

.divider { flex: none; width: 1px; background: var(--app-border); margin: 8px 2px; }

.tips { display: grid; gap: 2px; margin-top: 14px; padding: 12px 14px; }
.tips h2 { font-size: 15px; font-weight: 700; margin: 0; color: var(--app-accent-text); }
.tip { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 6px 0; text-align: left; }
.tip-item + .tip-item { border-top: 1px solid var(--app-border); margin-top: 4px; padding-top: 4px; }
.tip-group { display: inline-block; margin-top: 6px; padding: 1px 8px; border-radius: 10px; background: var(--app-accent-soft); color: var(--app-accent-text); font-size: 12px; font-weight: 700; }
.tip-actions { display: flex; gap: 8px; padding: 2px 0 6px; }
.tip-btn { min-height: 44px; padding: 0 16px; border-radius: 22px; border: 1px solid var(--ion-color-primary); background: none; color: var(--ion-color-primary); font: inherit; font-size: 15px; font-weight: 700; }
.tip-btn.main { background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); }
.tip-btn:active { opacity: 0.8; }
.tip .grow { display: grid; gap: 2px; min-width: 0; }
.tip strong { font-size: 16px; line-height: 1.4; }
.tip .muted { font-size: 14px; }
.tips .credit { margin: 2px 0 0; font-size: 12px; color: var(--app-muted); }
.tip ion-icon { flex: none; color: var(--app-muted); }

.insight { display: grid; gap: 4px; background: var(--app-accent-soft); border-color: transparent; margin-top: 14px; }
.insight strong { font-size: 18px; color: var(--app-accent-text); }
.insight span { font-size: 15px; }

.section-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; margin-top: 16px; }
.section-head .sort { margin-left: auto; }
.rank-by { display: flex; gap: 2px; }
.rank-by button { white-space: nowrap; min-height: 44px; padding: 0 8px 0 4px; border: 0; background: none; color: var(--app-muted); font: inherit; font-size: 17px; font-weight: 700; }
.rank-by button.on { color: inherit; text-decoration: underline; text-decoration-color: var(--ion-color-primary); text-decoration-thickness: 3px; text-underline-offset: 6px; }
.rank-by button:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
.sort { display: flex; margin-bottom: 6px; }
.sort button { min-height: 44px; padding: 0 12px; border: 0; background: none; color: var(--app-muted); font: inherit; font-size: 15px; }
.sort button.on { color: var(--ion-color-primary); font-weight: 700; }

/* 칸 너비를 화면에 묶는다. 그냥 두면 줄바꿈 없는 긴 메뉴 줄만큼 카드가 넓어져 오른쪽 버튼이 화면 밖으로 밀린다. */
.ranking, .simple { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.rank { display: flex; align-items: center; gap: 12px; padding: 12px 12px 12px 14px; }
.rank.skeleton { display: block; margin-top: 8px; }
.no { flex: none; width: 28px; text-align: center; font-size: 18px; font-weight: 800; color: var(--app-muted); }
.no.top { color: var(--ion-color-primary); }
.body { flex: 1; min-width: 0; }
button.body { display: block; min-height: 52px; }
.name { font-size: 17px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta { display: flex; flex-wrap: wrap; column-gap: 10px; font-size: 14px; color: var(--app-muted); margin-top: 2px; }
.meta strong { color: var(--ion-text-color, inherit); }
.stars { display: inline-flex; align-items: center; gap: 2px; }
.stars ion-icon { color: var(--app-star); }
.menus { font-size: 14px; margin-top: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.again {
  flex: none; width: 60px; min-height: 52px; border-radius: 12px; border: 1px solid var(--ion-color-primary);
  background: none; color: var(--ion-color-primary); font: inherit; font-size: 14px; font-weight: 700; line-height: 1.2;
}
.again.wide { width: 68px; font-size: 13px; white-space: nowrap; }
.again:active { background: var(--app-accent-soft); }
.hint { display: flex; align-items: center; gap: 12px; font-size: 15px; }
.grow { flex: 1; }
</style>
