<script setup lang="ts">
// 지도 탭: 먹은 곳을 핀으로(많이 갈수록 크게) 보여 준다. 화면에서 겹치는 핀은 하나의 원으로 묶고 숫자를 더한다.
// 핀을 누르면 아래에 요약이 뜨고,
// 지도를 길게 누르면 그 자리에 새 장소를 직접 등록할 수 있다(노점처럼 검색에 없는 곳).
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { IonButton, IonContent, IonHeader, IonIcon, IonPage, IonSpinner, IonTitle, IonToolbar, onIonViewDidEnter } from '@ionic/vue'
import { closeOutline, locate, openOutline, star, chevronForward } from 'ionicons/icons'
import { relativeDay } from '@/lib/datetime'
import { installMapLongPress, pinSize } from '@/lib/mapLongPress'
import { clusterPins } from '@/lib/pinCluster'
import { PERIOD_LABEL, filterEats, menuCountText, rankPlaces, type Period, type PlaceStat } from '@/lib/stats'
import { currentPosition, lastPosition, locationChoice } from '@/services/location'
import { MapLoadError, loadNaverMaps, type NaverMaps } from '@/services/naverMap'
import { locationIntro, mapFocus, openRecordAt, openRecordWith, recordAgain, recordSheet, showPlaceRecords } from '@/services/recordSheet'
import { useEatsStore } from '@/stores/eats'
import ScopeChips from '@/components/ScopeChips.vue'
import CoachTip from '@/components/CoachTip.vue'
import { useScope } from '@/services/scope'
import { useFiltersStore } from '@/stores/filters'
import { api } from '@/api'
import { notifyError, notifyInfo } from '@/services/recordSheet'
import { PLACE_TYPES, PLACE_TYPE_LABEL, type LatLng, type Place, type Wish } from '@/types'
import { WISH_COLORS, groupColors, placeGroups } from '@/lib/groupColors'
import { isDone, seasonLabel } from '@/lib/wishes'
import { markEaten, useScopedWishes } from '@/services/wishActions'
import { useGroupsStore } from '@/stores/groups'

const store = useEatsStore()
const filters = useFiltersStore()
const { scopedEats } = useScope()
const PERIODS: Period[] = ['month', '3months', 'all']
const DEFAULT_CENTER: LatLng = { lat: 37.5665, lng: 126.978 } // 위치도 기록도 없을 때: 서울시청

const shownEats = computed(() => filterEats(scopedEats.value, { period: filters.period, types: filters.types, now: new Date() }))
const stats = computed(() => rankPlaces(shownEats.value))

// 그룹별 핀 색: 그 장소를 가장 최근에 기록한 그룹의 색으로 칠한다.
const groups = useGroupsStore()
const colorOf = computed(() => groupColors(groups.groups.map((g) => g.id)))
const groupOfPlace = computed(() => placeGroups(shownEats.value))
const pinColor = (placeId: string) => colorOf.value(groupOfPlace.value.get(placeId) ?? '')
/** 색 설명: 지도에 핀이 있는 그룹만. 그룹이 하나뿐이면 설명할 것이 없다. */
const legend = computed(() => {
  const used = new Set(pinned.value.map((s) => groupOfPlace.value.get(s.place.id)))
  return groups.groups.filter((g) => used.has(g.id)).map((g) => ({ id: g.id, name: g.name, color: colorOf.value(g.id) }))
})

// 먹자 목록 핀: 지도 위치를 고른 담에먹자·시즌먹자(아직 안 먹은 것)를 다른 색·다른 모양으로 보여 준다.
const scopedWishes = useScopedWishes()
const wishPins = computed(() => scopedWishes.value.filter((w) => typeof w.lat === 'number' && typeof w.lng === 'number' && !isDone(w, new Date())))
const selectedWishId = ref<string | null>(null)
const selectedWish = computed<Wish | null>(() => wishPins.value.find((w) => w.id === selectedWishId.value) ?? null)
const wishMeta = (w: Wish) => [w.kind === 'later' ? '담에먹자' : `시즌먹자 · ${seasonLabel(w.months)}`, w.placeName, groups.multiple ? groups.nameOf(w.groupId) : null].filter(Boolean).join(' · ')
function ateWish(w: Wish) {
  selectedWishId.value = null
  markEaten(w)
}
const pinned = computed(() => stats.value.filter((s) => s.place.lat !== null && s.place.lng !== null))
/** 좌표가 없는 곳(카카오에서만 찾았고, 그 자리에서 기록하지 않은 곳). 지도에 못 올리므로 목록으로 보여 준다. */
const unpinned = computed(() => stats.value.filter((s) => s.place.lat === null || s.place.lng === null))

// ── 지도 ────────────────────────────────────────────────────────
const mapEl = ref<HTMLElement | null>(null)
const state = ref<'loading' | 'ready' | 'error'>('loading')
const errorMessage = ref('')
const maps = shallowRef<NaverMaps | null>(null)
let map: NaverMaps = null
let markers: NaverMaps[] = []
let wishMarkers: NaverMaps[] = []
let meMarker: NaverMaps = null
let draftMarker: NaverMaps = null
let removeLongPress: (() => void) | null = null
let lastHoldAt = 0
let fitted = false

const selectedId = ref<string | null>(null)
const selected = computed<PlaceStat | null>(() => stats.value.find((s) => s.place.id === selectedId.value) ?? null)
/** 묶인 핀을 눌렀는데 더 확대해도 풀리지 않을 때(같은 건물 등) 보여 주는 그 묶음의 가게 목록. */
const bundle = ref<PlaceStat[] | null>(null)
const draft = ref<LatLng | null>(null) // 길게 눌러 찍은 자리
const listOpen = ref(false) // 좌표 없는 곳 목록
// 위치 없는 곳에 핀 달기(또는 어긋난 핀 고치기): 이 장소의 자리를 지도에서 길게 눌러 정하는 중.
const placing = ref<Place | null>(null)
const placingBusy = ref(false)
const locating = ref(false)

async function init() {
  state.value = 'loading'
  try {
    const N = await loadNaverMaps()
    if (!mapEl.value) return
    const start = lastPosition.value ?? DEFAULT_CENTER
    map = new N.Map(mapEl.value, {
      center: new N.LatLng(start.lat, start.lng), zoom: 15, minZoom: 6,
      scaleControl: false, mapDataControl: false,
    })
    N.Event.addListener(map, 'click', () => {
      if (Date.now() - lastHoldAt < 600 || placing.value) return // 길게 누른 손을 뗄 때 오는 클릭, 위치 지정 중
      selectedId.value = null
      selectedWishId.value = null
      draft.value = null
      listOpen.value = false
      bundle.value = null
    })
    // 겹침은 화면 거리로 따지므로 확대·축소하면 다시 묶는다.
    N.Event.addListener(map, 'zoom_changed', () => requestAnimationFrame(drawMarkers))
    removeLongPress = installMapLongPress(mapEl.value, (point) => {
      const coord = map.getProjection().fromOffsetToCoord(new N.Point(point.x, point.y))
      lastHoldAt = Date.now()
      navigator.vibrate?.(15)
      if (placing.value) { void placeAt({ lat: coord.lat(), lng: coord.lng() }); return }
      selectedId.value = null
      selectedWishId.value = null
      listOpen.value = false
      bundle.value = null
      draft.value = { lat: coord.lat(), lng: coord.lng() }
    })
    maps.value = N
    state.value = 'ready'
    drawMarkers()
    drawWishes()
    drawMe()
    fit()
  } catch (error) {
    errorMessage.value = error instanceof MapLoadError ? error.message : '지도를 불러오지 못했습니다.'
    state.value = 'error'
  }
}

const pinHtml = (s: PlaceStat, on: boolean) => {
  const size = pinSize(s.count)
  return `<div class="eat-pin${on ? ' on' : ''}" role="button" aria-label="${s.count}번 간 곳" style="--pin:${size}px;--pin-color:${pinColor(s.place.id)}"><span>${s.count}</span></div>`
}
const pinIcon = (N: NaverMaps, s: PlaceStat, on: boolean) => {
  const box = Math.max(pinSize(s.count), 44) // 터치 영역은 최소 44px
  return { content: pinHtml(s, on), size: new N.Size(box, box), anchor: new N.Point(box / 2, box / 2) }
}

/** 묶음 핀의 색: 묶인 가게가 모두 같은 그룹 색이면 그 색, 섞였으면 짙은 갈색. */
const MIXED_COLOR = '#4a3426'
const bundleHtml = (members: PlaceStat[], total: number) => {
  const colors = new Set(members.map((s) => pinColor(s.place.id)))
  const color = colors.size === 1 ? [...colors][0] : MIXED_COLOR
  return `<div class="eat-pin bundle" role="button" aria-label="${members.length}곳, 모두 ${total}번" style="--pin:${pinSize(total)}px;--pin-color:${color}"><span>${total}</span></div>`
}

/** 묶인 핀을 누르면: 풀릴 때까지 확대한다. 끝까지 확대해도 겹치는 곳(같은 건물 등)은 목록으로 보여 준다. */
function openBundle(members: PlaceStat[]) {
  const N = maps.value
  if (!N || !map) return
  draft.value = null
  listOpen.value = false
  selectedWishId.value = null
  selectedId.value = null
  const bounds = new N.LatLngBounds()
  for (const s of members) bounds.extend(new N.LatLng(s.place.lat, s.place.lng))
  const before = map.getZoom()
  if (before < 19) {
    bundle.value = null
    map.fitBounds(bounds, { top: 80, right: 60, bottom: 80, left: 60, maxZoom: 19 })
    if (map.getZoom() <= before) { map.setCenter(bounds.getCenter()); map.setZoom(Math.min(before + 2, 19)) }
    return
  }
  bundle.value = [...members].sort((a, b) => b.count - a.count)
}

function drawMarkers() {
  const N = maps.value
  if (!N || !map) return
  for (const m of markers) m.setMap(null)
  const projection = map.getProjection()
  const byId = new Map(pinned.value.map((s) => [s.place.id, s]))
  const points = pinned.value.map((s) => {
    const p = projection.fromCoordToOffset(new N.LatLng(s.place.lat, s.place.lng))
    return { id: s.place.id, x: p.x, y: p.y, count: s.count }
  })
  // 겹치는 핀은 하나의 원으로 묶고 숫자를 더한다. 지금 고른 핀은 묶지 않고 따로 보여 준다.
  const clusters = clusterPins(points, pinSize, new Set(selectedId.value ? [selectedId.value] : []))
  // 작은 핀이 큰 핀에 가려 눌리지 않는 일이 없게, 적게 간 곳을 위에 그린다.
  markers = clusters.map((c) => {
    if (c.ids.length === 1) {
      const s = byId.get(c.ids[0])!
      const on = s.place.id === selectedId.value
      const marker = new N.Marker({
        map, position: new N.LatLng(s.place.lat, s.place.lng), title: s.place.name,
        icon: pinIcon(N, s, on), zIndex: on ? 1200 : 1000 - Math.min(s.count, 900),
      })
      N.Event.addListener(marker, 'click', () => {
        draft.value = null
        listOpen.value = false
        bundle.value = null
        selectedWishId.value = null
        selectedId.value = s.place.id
      })
      return marker
    }
    const members = c.ids.map((id) => byId.get(id)!)
    const box = Math.max(pinSize(c.total), 44)
    const marker = new N.Marker({
      map, position: projection.fromOffsetToCoord(new N.Point(c.x, c.y)), title: `${members.length}곳`,
      icon: { content: bundleHtml(members, c.total), size: new N.Size(box, box), anchor: new N.Point(box / 2, box / 2) },
      zIndex: 1000 - Math.min(c.total, 900),
    })
    N.Event.addListener(marker, 'click', () => openBundle(members))
    return marker
  })
}

/** 먹자 핀: 네모난 깃발 모양에 '담' 또는 '철'. 기록 핀보다 위에 그린다. */
function drawWishes() {
  const N = maps.value
  if (!N || !map) return
  for (const m of wishMarkers) m.setMap(null)
  wishMarkers = wishPins.value.map((w) => {
    const on = w.id === selectedWishId.value
    const label = w.kind === 'later' ? '담' : '철'
    const marker = new N.Marker({
      map, position: new N.LatLng(w.lat, w.lng), title: w.title, zIndex: 1500,
      icon: { content: `<div class="wish-pin${on ? ' on' : ''}" role="button" aria-label="${w.kind === 'later' ? '담에먹자' : '시즌먹자'}" style="--pin-color:${WISH_COLORS[w.kind]}"><span>${label}</span></div>`, size: new N.Size(44, 44), anchor: new N.Point(22, 22) },
    })
    N.Event.addListener(marker, 'click', () => {
      draft.value = null
      listOpen.value = false
      selectedId.value = null
      selectedWishId.value = w.id
    })
    return marker
  })
}

function drawMe() {
  const N = maps.value
  const pos = lastPosition.value
  if (!N || !map || !pos) return
  const position = new N.LatLng(pos.lat, pos.lng)
  if (meMarker) meMarker.setPosition(position)
  else meMarker = new N.Marker({ map, position, clickable: false, zIndex: 10, icon: { content: '<div class="me-dot" aria-hidden="true"></div>', size: new N.Size(20, 20), anchor: new N.Point(10, 10) } })
}

/** 처음 한 번: 핀이 모두 보이게 맞춘다. 핀이 없으면 현재 위치(없으면 기본 위치) 그대로. */
function fit() {
  const N = maps.value
  if (!N || !map || fitted || pinned.value.length === 0) return
  fitted = true
  if (pinned.value.length === 1) {
    const p = pinned.value[0].place
    map.setCenter(new N.LatLng(p.lat, p.lng))
    map.setZoom(16)
    return
  }
  const bounds = new N.LatLngBounds()
  for (const s of pinned.value) bounds.extend(new N.LatLng(s.place.lat, s.place.lng))
  map.fitBounds(bounds, { top: 60, right: 40, bottom: 60, left: 40, maxZoom: 16 })
}

watch([pinned, selectedId, colorOf], () => { drawMarkers(); fit() })
watch([wishPins, selectedWishId], drawWishes)
watch(lastPosition, drawMe)

watch(draft, (pos) => {
  const N = maps.value
  if (!N || !map) return
  draftMarker?.setMap(null)
  draftMarker = pos
    ? new N.Marker({ map, position: new N.LatLng(pos.lat, pos.lng), clickable: false, zIndex: 2000, icon: { content: '<div class="draft-pin" aria-hidden="true"></div>', size: new N.Size(28, 28), anchor: new N.Point(14, 28) } })
    : null
})
// 기록 시트가 닫히면(저장했든 취소했든) 찍어 둔 자리는 치운다. 저장했다면 그 자리에 핀이 생긴다.
watch(() => recordSheet.open, (open) => { if (!open) draft.value = null })

async function goToMe() {
  if (locationChoice.value !== 'allowed') { locationIntro.open = true; return }
  locating.value = true
  const pos = await currentPosition()
  locating.value = false
  const N = maps.value
  if (!pos || !N || !map) return
  map.panTo(new N.LatLng(pos.lat, pos.lng))
  if (map.getZoom() < 15) map.setZoom(16)
}

// ── 새로 등록한 곳 보여 주기 ──
// 지도는 처음 한 번만 전체 핀에 맞춰지므로, 그 뒤에 새로 등록한 곳은 화면 밖에 있을 수 있다.
// 그래서 새 장소가 생기면 그 핀으로 옮겨 가 요약을 띄운다. 좌표가 없는 곳은 자리를 정하도록 안내한다.
async function focusPlace(id: string, explicit: boolean) {
  const N = maps.value
  let place = store.eats.find((e) => e.place.id === id)?.place
  if (!N || !map || !place) return
  // 지금 보기 조건(그룹·기간·유형)에 가려져 있으면 조건을 풀어 보이게 한다.
  if (!stats.value.some((s) => s.place.id === id)) { filters.scope = 'all'; filters.period = 'all'; filters.types = [] }
  draft.value = null
  listOpen.value = false
  if (place.lat !== null && place.lng !== null) {
    placing.value = null
    selectedId.value = id
    map.panTo(new N.LatLng(place.lat, place.lng))
    if (map.getZoom() < 16) map.setZoom(16)
    return
  }
  if (!explicit) { placing.value = null; selectedId.value = id; return }
  // 자리 정하기: 방금 만든 곳은 아직 서버에 없을 수 있어 먼저 올린다.
  await store.sync()
  place = store.eats.find((e) => e.place.id === id)?.place ?? place
  startPlacing(place)
  if (lastPosition.value) map.panTo(new N.LatLng(lastPosition.value.lat, lastPosition.value.lng))
}
watch([mapFocus, state], ([id, s]) => {
  if (!id || s !== 'ready') return
  mapFocus.value = null
  void focusPlace(id, true)
}, { flush: 'post' })

// 내가 방금 기록해 새로 생긴 곳(다른 사람이 올린 것을 받아 온 경우는 건드리지 않는다).
let knownPlaces: Set<string> | null = null
watch(() => store.eats, (eats) => {
  const ids = new Set(eats.map((e) => e.place.id))
  if (knownPlaces) {
    const fresh = eats.filter((e) => !knownPlaces!.has(e.place.id) && store.pendingIds.has(e.id))
    if (fresh.length && !mapFocus.value && !placing.value && state.value === 'ready') void focusPlace(fresh[0].place.id, false)
  }
  knownPlaces = ids
}, { immediate: true, flush: 'post' })

function registerDraft() {
  if (!draft.value) return
  openRecordWith({ source: 'custom', name: '', type: 'restaurant', lat: draft.value.lat, lng: draft.value.lng, address: null, distance: null })
}

function startPlacing(place: Place) {
  placing.value = place
  selectedId.value = null
  draft.value = null
  listOpen.value = false
}

async function placeAt(pos: LatLng) {
  const place = placing.value
  if (!place || placingBusy.value) return
  placingBusy.value = true
  try {
    if (store.outbox.length) await store.sync() // 방금 만든 곳이면 서버에 먼저 올라가야 자리를 저장할 수 있다
    store.updatePlace(await api.setPlaceLocation(place.id, pos))
    placing.value = null
    selectedId.value = place.id
    void notifyInfo(`${place.name} 위치를 정했어요`)
  } catch (error) {
    void notifyError(error instanceof Error ? error.message : '위치를 저장하지 못했습니다.')
  } finally {
    placingBusy.value = false
  }
}

function pickBundled(s: PlaceStat) {
  bundle.value = null
  selectedId.value = s.place.id
}

function pickUnpinned(s: PlaceStat) {
  listOpen.value = false
  selectedId.value = s.place.id
}

const statMeta = (s: PlaceStat) => [PLACE_TYPE_LABEL[s.place.type], `${s.count}번`, `마지막 ${relativeDay(s.lastEatenAt)}`].join(' · ')

onMounted(init)
// 탭이 숨겨진 동안 화면 크기가 바뀌었을 수 있다. 다시 보일 때 지도 크기를 맞춘다.
onIonViewDidEnter(() => { if (map && maps.value) { maps.value.Event.trigger(map, 'resize'); fit() } })
onBeforeUnmount(() => { removeLongPress?.(); map?.destroy?.() })
</script>

<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar><ion-title>지도</ion-title></ion-toolbar>
      <ScopeChips class="scope-row" />
      <div class="chips filter-row" role="group" aria-label="기간과 유형">
        <button v-for="p in PERIODS" :key="p" class="chip" :class="{ on: filters.period === p }" :aria-pressed="filters.period === p" @click="filters.period = p">{{ PERIOD_LABEL[p] }}</button>
        <span class="divider" aria-hidden="true"></span>
        <button v-for="t in PLACE_TYPES" :key="t" class="chip" :class="{ on: filters.types.includes(t) }" :aria-pressed="filters.types.includes(t)" @click="filters.toggleType(t)">{{ PLACE_TYPE_LABEL[t] }}</button>
      </div>
      <CoachTip id="map-hold" class="map-coach"><strong>지도를 길게 누르면</strong> 그 자리에 새 장소를 등록해요. 핀 색은 그룹마다 달라요.</CoachTip>
    </ion-header>

    <ion-content :scroll-y="false">
      <div class="map-wrap">
        <div ref="mapEl" class="map"></div>

        <div v-if="state === 'loading'" class="cover" aria-busy="true"><ion-spinner name="crescent" /><p class="muted">지도를 불러오는 중…</p></div>
        <div v-else-if="state === 'error'" class="cover">
          <div class="empty">
            <div class="emoji" aria-hidden="true">🗺️</div>
            <h2>지도를 열지 못했어요</h2>
            <p>{{ errorMessage }}<br />기록은 홈과 기록 탭에서 그대로 볼 수 있어요.</p>
            <ion-button @click="init">다시 시도</ion-button>
          </div>
        </div>

        <template v-if="state === 'ready'">
          <!-- 핀이 하나도 없을 때의 안내 -->
          <p v-if="pinned.length === 0 && !draft && !selected && !listOpen" class="hint card">
            {{ stats.length ? '이 조건에는 지도에 표시할 곳이 없어요.' : store.eats.length ? '이 기간·유형에는 기록이 없어요.' : '기록을 남기면 여기에 핀이 생겨요.' }}
            <br />지도를 길게 누르면 그 자리에 새 장소를 등록할 수 있어요.
          </p>

          <!-- 색 설명: 그룹이 여럿이거나 먹자 핀이 있을 때만. -->
          <ul v-if="legend.length > 1 || wishPins.length" class="legend" aria-label="핀 색 설명">
            <template v-if="legend.length > 1"><li v-for="g in legend" :key="g.id"><i :style="{ background: g.color }" aria-hidden="true"></i>{{ g.name }}</li></template>
            <li v-if="wishPins.some((w) => w.kind === 'later')"><i class="flag" :style="{ background: WISH_COLORS.later }" aria-hidden="true"></i>담에먹자</li>
            <li v-if="wishPins.some((w) => w.kind === 'season')"><i class="flag" :style="{ background: WISH_COLORS.season }" aria-hidden="true"></i>시즌먹자</li>
          </ul>

          <div class="controls" :class="{ lifted: selected || selectedWish || draft || listOpen || placing || bundle }">
            <button v-if="unpinned.length" class="pill" @click="listOpen = !listOpen; selectedId = null; draft = null; bundle = null">위치 없는 곳 {{ unpinned.length }}</button>
            <span class="grow"></span>
            <button class="round" aria-label="내 위치로 이동" :disabled="locating" @click="goToMe">
              <ion-spinner v-if="locating" name="crescent" /><ion-icon v-else :icon="locate" />
            </button>
          </div>
        </template>

        <!-- 아래 패널: 고른 장소 요약 / 길게 눌러 찍은 자리 / 좌표 없는 곳 목록 -->
        <section v-if="placing" class="panel card" data-toast-anchor aria-live="polite">
          <div class="panel-head">
            <div class="grow">
              <h2>{{ placing.name }}</h2>
              <p class="muted">{{ placingBusy ? '저장하는 중…' : '지도를 움직여 가게 자리를 찾은 뒤, 그 자리를 길게 눌러 주세요.' }}</p>
            </div>
          </div>
          <div class="actions"><ion-button fill="outline" :disabled="placingBusy" @click="placing = null">취소</ion-button></div>
        </section>

        <section v-else-if="selected" class="panel card" data-toast-anchor aria-live="polite">
          <div class="panel-head">
            <!-- 가게 이름·요약을 누르면 기록 탭으로 가서 이 가게의 기록만 본다. -->
            <button class="plain-button grow" :aria-label="`${selected.place.name} 기록 보기`" @click="showPlaceRecords(selected.place)">
              <h2 v-hold-copy="selected.place.name">{{ selected.place.name }}<ion-icon :icon="chevronForward" class="go" aria-hidden="true" /></h2>
              <p class="muted">{{ statMeta(selected) }}</p>
            </button>
            <button class="plain-button icon-button" aria-label="닫기" @click="selectedId = null"><ion-icon :icon="closeOutline" /></button>
          </div>
          <p class="detail" @click="showPlaceRecords(selected.place)">
            <span v-if="selected.avgRating !== null" class="rating"><ion-icon :icon="star" aria-hidden="true" />{{ selected.avgRating.toFixed(1) }}</span>
            <span v-if="selected.menus.length">{{ menuCountText(selected.menus, 4) }}</span>
            <span v-if="selected.avgRating === null && !selected.topMenus.length" class="muted">메뉴·별점 기록이 아직 없어요</span>
          </p>
          <p v-if="selected.place.address" class="muted">{{ selected.place.address }}</p>
          <p v-else-if="selected.place.lat === null" class="muted">위치 정보가 없어 지도에는 표시되지 않아요.</p>
          <!-- 공공데이터 좌표가 아닌 곳은 지도에서 직접 자리를 정하거나 고칠 수 있다. -->
          <button v-if="selected.place.source !== 'public'" class="plain-button link" @click="startPlacing(selected.place)">{{ selected.place.lat === null ? '지도에서 위치 지정하기' : '핀 위치 고치기' }}</button>
          <a v-if="selected.place.placeUrl" class="link" :href="selected.place.placeUrl" target="_blank" rel="noopener">카카오맵에서 보기 <ion-icon :icon="openOutline" aria-hidden="true" /></a>
          <div class="actions">
            <ion-button @click="recordAgain(selected.place)">또 갔어요</ion-button>
            <ion-button fill="outline" @click="openRecordAt(selected.place)">자세히 기록</ion-button>
          </div>
        </section>

        <section v-else-if="selectedWish" class="panel card" data-toast-anchor aria-live="polite">
          <div class="panel-head">
            <div class="grow">
              <h2>{{ selectedWish.title }}</h2>
              <p class="muted">{{ wishMeta(selectedWish) }}</p>
            </div>
            <button class="plain-button icon-button" aria-label="닫기" @click="selectedWishId = null"><ion-icon :icon="closeOutline" /></button>
          </div>
          <p v-if="selectedWish.memo">{{ selectedWish.memo }}</p>
          <div class="actions">
            <ion-button @click="ateWish(selectedWish)">먹었어요</ion-button>
            <ion-button fill="outline" router-link="/tabs/wish">먹자에서 보기</ion-button>
          </div>
        </section>

        <section v-else-if="draft" class="panel card" data-toast-anchor aria-live="polite">
          <div class="panel-head">
            <div class="grow">
              <h2>여기에 새 장소 등록</h2>
              <p class="muted">검색에 없는 노점·시장 가게도 이 자리로 기록할 수 있어요.</p>
            </div>
            <button class="plain-button icon-button" aria-label="닫기" @click="draft = null"><ion-icon :icon="closeOutline" /></button>
          </div>
          <div class="actions"><ion-button @click="registerDraft">이 자리로 기록하기</ion-button></div>
        </section>

        <!-- 끝까지 확대해도 겹치는 핀 묶음: 그 자리의 가게 목록 -->
        <section v-else-if="bundle" class="panel card list-panel" data-toast-anchor>
          <div class="panel-head">
            <div class="grow">
              <h2>이 자리에 {{ bundle.length }}곳</h2>
              <p class="muted">가까이 붙어 있어 핀을 하나로 묶었어요. 가게를 골라 주세요.</p>
            </div>
            <button class="plain-button icon-button" aria-label="닫기" @click="bundle = null"><ion-icon :icon="closeOutline" /></button>
          </div>
          <button v-for="s in bundle" :key="s.place.id" class="plain-button row" @click="pickBundled(s)">
            <span v-hold-copy="s.place.name" class="row-name">{{ s.place.name }}</span>
            <span class="muted">{{ statMeta(s) }}</span>
          </button>
        </section>

        <section v-else-if="listOpen" class="panel card list-panel">
          <div class="panel-head">
            <div class="grow">
              <h2>위치 없는 곳</h2>
              <p class="muted">그 자리에서 기록하지 않아 위치가 저장되지 않은 곳이에요.</p>
            </div>
            <button class="plain-button icon-button" aria-label="닫기" @click="listOpen = false"><ion-icon :icon="closeOutline" /></button>
          </div>
          <button v-for="s in unpinned" :key="s.place.id" class="plain-button row" @click="pickUnpinned(s)">
            <span v-hold-copy="s.place.name" class="row-name">{{ s.place.name }}</span>
            <span class="muted">{{ statMeta(s) }}</span>
          </button>
        </section>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
ion-title { font-weight: 800; font-size: 20px; }
.scope-row { padding: 2px 12px 0; margin-bottom: 6px; background: var(--ion-toolbar-background); }
.filter-row { padding: 2px 12px 10px; background: var(--ion-toolbar-background); align-items: center; }
.divider { flex: none; width: 1px; height: 24px; background: var(--app-border); }

.map-coach { margin: 0 12px 8px; }
.map-wrap { position: absolute; inset: 0; }
.map { width: 100%; height: 100%; }
.cover { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 8px; background: var(--ion-background-color); z-index: 5; }
.legend { position: absolute; top: 8px; left: 8px; right: 8px; z-index: 2; display: flex; flex-wrap: wrap; gap: 4px 6px; margin: 0; padding: 0; list-style: none; pointer-events: none; }
.legend li { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 12px; background: var(--app-card); border: 1px solid var(--app-border); font-size: 13px; font-weight: 600; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12); }
.legend i { width: 12px; height: 12px; border-radius: 50%; border: 1px solid #fff; }
.legend i.flag { border-radius: 3px; }
.hint { position: absolute; top: 12px; left: 12px; right: 12px; margin: 0; padding: 12px 14px; font-size: 15px; z-index: 3; }

/* 버튼들은 엄지가 닿는 아래쪽에. 오른쪽 아래 + 버튼(60px)과 겹치지 않게 그 위에 둔다. */
.controls { position: absolute; left: 12px; right: 16px; bottom: 92px; display: flex; align-items: flex-end; gap: 8px; z-index: 3; pointer-events: none; }
.controls > * { pointer-events: auto; }
.controls .grow { flex: 1; pointer-events: none; }
.controls.lifted .round { visibility: hidden; }
.controls.lifted .pill { visibility: hidden; }
.round { width: 48px; height: 48px; margin-right: 6px; border-radius: 24px; border: 1px solid var(--app-border); background: var(--app-card); color: var(--ion-color-primary); display: grid; place-items: center; font-size: 24px; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18); }
.round ion-spinner { width: 22px; height: 22px; }
.pill { min-height: 44px; padding: 0 16px; border-radius: 22px; border: 1px solid var(--app-border); background: var(--app-card); color: inherit; font: inherit; font-size: 15px; font-weight: 600; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18); }

.panel { position: absolute; left: 8px; right: 8px; bottom: 8px; z-index: 4; padding: 14px 16px; box-shadow: 0 -2px 16px rgba(0, 0, 0, 0.16); display: grid; gap: 6px; }
.panel-head { display: flex; align-items: flex-start; gap: 8px; }
.panel h2 { font-size: 19px; font-weight: 700; margin: 0; }
.panel p { margin: 0; }
.panel h2 .go { margin-left: 2px; font-size: 16px; vertical-align: -2px; color: var(--app-muted); }
.grow { flex: 1; min-width: 0; }
.icon-button { flex: none; width: 44px; height: 44px; margin: -8px -10px 0 0; display: grid; place-items: center; font-size: 26px; border-radius: 22px; }
.detail { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; font-size: 15px; }
.rating { display: inline-flex; align-items: center; gap: 3px; font-weight: 700; }
.rating ion-icon { color: var(--app-star); }
.link { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; color: var(--ion-color-primary); font-size: 15px; font-weight: 600; text-decoration: none; width: fit-content; }
/* 오른쪽 아래 + 버튼 자리를 비워 둔다. */
.actions { display: flex; gap: 8px; padding-right: 72px; margin-top: 4px; }
.actions ion-button { margin: 0; min-height: 48px; flex: 1; }
.list-panel { max-height: 60%; overflow-y: auto; }
.row { display: flex; flex-direction: column; justify-content: center; gap: 2px; width: 100%; min-height: 56px; padding: 6px 0; border-top: 1px solid var(--app-border); }
.row-name { font-size: 16px; font-weight: 600; }
</style>

<!-- 지도 위 핀은 네이버 지도가 만든 요소 안에 들어가므로 scoped 스타일이 닿지 않는다. -->
<style>
.eat-pin { width: 100%; height: 100%; display: grid; place-items: center; cursor: pointer; }
.eat-pin span {
  width: var(--pin); height: var(--pin); border-radius: 50%;
  display: grid; place-items: center;
  background: var(--pin-color, var(--ion-color-primary)); color: #fff;
  border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
  font-size: 15px; font-weight: 800; font-family: var(--ion-font-family);
  opacity: 0.92;
}
/* 묶음 핀: 여러 곳을 합친 원. 바깥에 옅은 테를 하나 더 둘러 낱개 핀과 구분한다. */
.eat-pin.bundle span { opacity: 1; box-shadow: 0 0 0 4px color-mix(in srgb, var(--pin-color) 35%, transparent), 0 2px 6px rgba(0, 0, 0, 0.35); }
.eat-pin.on span { opacity: 1; outline: 3px solid var(--pin-color, var(--ion-color-primary)); outline-offset: 2px; }
/* 먹자 핀: 기록 핀(동그라미)과 헷갈리지 않게 둥근 네모. */
.wish-pin { width: 100%; height: 100%; display: grid; place-items: center; cursor: pointer; }
.wish-pin span { width: 30px; height: 30px; border-radius: 8px; display: grid; place-items: center; background: var(--pin-color); color: #fff; border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35); font-size: 14px; font-weight: 800; font-family: var(--ion-font-family); }
.wish-pin.on span { outline: 3px solid var(--pin-color); outline-offset: 2px; }
.me-dot { width: 20px; height: 20px; border-radius: 50%; background: #1c7ed6; border: 3px solid #fff; box-shadow: 0 0 0 6px rgba(28, 126, 214, 0.22); }
.draft-pin { width: 28px; height: 28px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: #1f1208; border: 3px solid #fff; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4); }
</style>
