<script setup lang="ts">
// 기록 시트. + 버튼 → 장소 선택 → 저장, 세 번의 탭으로 끝난다.
//  1) 장소 고르기: 현재 위치 주변 후보가 바로 보인다(가본 곳 우선, 가까운 순). 검색은 후보에 없을 때만.
//  2) 내용: 일시·메뉴·별점·메모는 모두 선택 입력. 바로 저장해도 되고 나중에 채워도 된다.
import { computed, ref, watch } from 'vue'
import { IonButton, IonContent, IonFooter, IonIcon, IonModal, IonSearchbar, IonSkeletonText, IonSpinner, actionSheetController, alertController } from '@ionic/vue'
import { addCircleOutline, cameraOutline, imagesOutline, receiptOutline, chevronBack, closeOutline, trashOutline } from 'ionicons/icons'
import { api, type PlacePayload } from '@/api'
import { ApiRequestError } from '@/api/client'
import StarRating from '@/components/StarRating.vue'
import { quickTimes, relativeDay, timeOfDay, toLocalInput } from '@/lib/datetime'
import { distanceMeters, findVisited, formatDistance, likelyHere, placeFromCandidate, sortCandidates, visitedPlaces } from '@/lib/places'
import { menuCounts, menuRanking, rankPlaces, renameMenu } from '@/lib/stats'
import { currentPosition, lastAccuracy, lastPosition, locationChoice } from '@/services/location'
import { cachedMenus, fetchPlaceMenus, idsOfCandidate, idsOfPlace, readMenuBoard, readReceipt, type PlaceIds } from '@/services/placeMenus'
import { closeRecord, locationIntro, notifyEdited, notifyInfo, notifySaved, recordSheet, removeWithUndo, showOnMap } from '@/services/recordSheet'
import { useAuthStore } from '@/stores/auth'
import { useEatsStore } from '@/stores/eats'
import { useFiltersStore } from '@/stores/filters'
import { useGroupsStore } from '@/stores/groups'
import CoachTip from '@/components/CoachTip.vue'
import PlacePicker from '@/components/PlacePicker.vue'
import { secondAnchor } from '@/lib/secondPick'
import { PLACE_TYPES, PLACE_TYPE_LABEL, type Candidate, type Eat, type LatLng, type Place, type PlaceType } from '@/types'

const auth = useAuthStore()
const store = useEatsStore()
const filters = useFiltersStore()
const groups = useGroupsStore()

// ── 1단계: 장소 고르기 ───────────────────────────────────────────

interface Row { key: string; name: string; type: PlaceType; distance: number | null; visited: boolean; count: number; place?: Place; candidate?: Candidate; address: string | null }

const query = ref('')
const nearby = ref<Candidate[]>([])
const nearbyState = ref<'idle' | 'loading' | 'ok' | 'error' | 'nolocation'>('idle')
const nearbyError = ref('')
const sourcesOff = ref(false) // 장소 검색 키가 아직 없어 외부 후보가 나오지 않는 상태
const searchResults = ref<Candidate[]>([])
const searchState = ref<'idle' | 'loading' | 'ok' | 'error'>('idle')
const searchError = ref('')

const myPlaces = computed(() => visitedPlaces(store.eats))
const counts = computed(() => new Map(rankPlaces(store.eats).map((s) => [s.place.id, s.count])))

const placeRow = (place: Place, distance: number | null = null): Row => ({
  key: 'p' + place.id, name: place.name, type: place.type, distance, visited: true, count: counts.value.get(place.id) ?? 0, place, address: place.address,
})
const candidateRow = (candidate: Candidate): Row => {
  const visited = findVisited(candidate, myPlaces.value)
  if (visited) return placeRow(visited, candidate.distance)
  return { key: 'c' + (candidate.publicId ?? candidate.kakaoPlaceId ?? candidate.placeId ?? candidate.name), name: candidate.displayName ?? candidate.name, type: candidate.type, distance: candidate.distance, visited: false, count: 0, candidate, address: candidate.address }
}
const unique = (rows: Row[]) => rows.filter((row, i) => rows.findIndex((r) => r.key === row.key) === i)

const trimmed = computed(() => query.value.trim())

/** 주변 후보(가본 곳 우선, 가까운 순). */
const nearbyRows = computed(() => sortCandidates(unique(nearby.value.map(candidateRow))))
/** 위치가 없거나 주변에 없을 때를 위한 "자주 간 곳". */
const frequentRows = computed(() => {
  const shown = new Set(nearbyRows.value.map((r) => r.key))
  return rankPlaces(store.eats).slice(0, 8).map((s) => placeRow(s.place)).filter((r) => !shown.has(r.key))
})
/** 검색: 내가 가 본 곳은 기기에서 바로 찾고(오프라인에서도), 나머지는 서버 검색 결과를 잇는다. */
const searchRows = computed(() => {
  const q = trimmed.value.toLowerCase()
  const mine = myPlaces.value.filter((p) => p.name.toLowerCase().includes(q)).map((p) => placeRow(p))
  return unique([...mine, ...sortCandidates(searchResults.value.map(candidateRow))])
})

// "여기가 맞나요?": 방금 잡은 위치에서 확실히 가까운 가게가 하나면 먼저 물어본다.
const freshPosition = ref<LatLng | null>(null) // 이번에 시트를 열고 새로 잡은 위치(예전 위치로는 묻지 않는다)
const hereDismissed = ref(false)
const hereRow = computed(() => {
  const pos = freshPosition.value
  if (!pos || hereDismissed.value || trimmed.value || nearbyState.value !== 'ok') return null
  const measured = nearbyRows.value.map((row) => {
    const spot = row.place ?? row.candidate
    const distance = spot && spot.lat !== null && spot.lng !== null ? distanceMeters(pos, { lat: spot.lat, lng: spot.lng }) : null
    return { ...row, distance }
  })
  return likelyHere(measured, lastAccuracy.value)
})

async function loadNearby() {
  // 마지막으로 알던 위치로 먼저 보여 주고, 새 위치가 50m 넘게 다르면 다시 찾는다.
  const known = lastPosition.value
  if (known) void fetchNearby(known)
  else nearbyState.value = locationChoice.value === 'allowed' ? 'loading' : 'nolocation'
  const fresh = await currentPosition()
  if (!fresh) { if (!known) nearbyState.value = 'nolocation'; return }
  if (!known || distanceMeters(known, fresh) > 50) await fetchNearby(fresh)
  freshPosition.value = fresh
}

async function fetchNearby(pos: { lat: number; lng: number }) {
  if (nearbyState.value !== 'ok') nearbyState.value = 'loading'
  try {
    const result = await api.nearby(pos)
    nearby.value = result.candidates
    sourcesOff.value = result.sources.kakao === 'off' && result.sources.public === 'off'
    nearbyState.value = 'ok'
  } catch (error) {
    nearbyError.value = error instanceof ApiRequestError ? error.message : '주변 장소를 불러오지 못했습니다.'
    nearbyState.value = 'error'
  }
}

let searchTimer: ReturnType<typeof setTimeout> | undefined
let searchSeq = 0
watch(trimmed, (q) => {
  clearTimeout(searchTimer)
  searchResults.value = []
  if (!q) { searchState.value = 'idle'; return }
  searchState.value = 'loading'
  searchTimer = setTimeout(() => void runSearch(q), 350)
})
async function runSearch(q: string) {
  const seq = ++searchSeq
  try {
    const result = await api.search(q, lastPosition.value)
    if (seq !== searchSeq) return // 그사이 검색어가 바뀌었다
    searchResults.value = result.candidates
    searchState.value = 'ok'
  } catch (error) {
    if (seq !== searchSeq) return
    searchError.value = error instanceof ApiRequestError ? error.message : '검색하지 못했습니다.'
    searchState.value = 'error'
  }
}

// ── 2단계: 내용 ─────────────────────────────────────────────────

const chosenPlace = ref<Place | null>(null) // 가 본 곳
const chosenCandidate = ref<Candidate | null>(null) // 처음 가는 곳
const name = ref('')
const type = ref<PlaceType>('restaurant')
const eatenAt = ref(new Date())
const timeLabel = ref('지금')
const customTime = ref(false)
const menus = ref<string[]>([])
const menuInput = ref('')
const rating = ref<number | null>(null)
const memo = ref('')
// 어느 그룹의 기록인지. 기본은 보고 있는 그룹, 아니면 마지막에 기록한 그룹이라 대개는 고를 필요가 없다.
const groupId = ref('')
const defaultGroup = () => (filters.scope !== 'all' && groups.shown(filters.scope) ? filters.scope : groups.defaultGroupId)

const step = computed(() => (chosenPlace.value || chosenCandidate.value ? 'detail' : 'pick'))
const editing = computed(() => recordSheet.eat)
const times = computed(() => quickTimes(new Date()))
// 이름을 고칠 수 있는 경우: 직접 등록하는 곳, 카카오에서만 찾은 곳(사용자가 확인한 이름을 저장한다).
const nameEditable = computed(() => !!chosenCandidate.value && !chosenCandidate.value.publicId)
/** 목록에서 고른 장소일 때만 다시 고를 수 있다(고치기, 지도·홈에서 장소를 정해 연 경우는 제외). */
const canRepick = computed(() => !editing.value && !recordSheet.place && !recordSheet.candidate)
/**
 * 장소 이름 칸: 목록에서 고른 곳이면 어떤 곳이든 같은 자리에 보인다(화면을 한 가지로).
 * 고칠 수 있는 것은 카카오에서만 찾은 곳과 직접 등록뿐이다. 공공데이터 가게와 이미 가 본 곳은 이름이 고정이다
 * (장소는 모든 사용자가 함께 쓰므로 정식 상호를 그대로 둔다).
 */
const showName = computed(() => !!chosenCandidate.value || (canRepick.value && !!chosenPlace.value))
/** 제목: 직접 등록할 때만 "새 장소", 검색·목록에서 고른 곳은 그 이름. */
const title = computed(() => (chosenCandidate.value?.source === 'custom' ? '새 장소' : name.value.trim() || '새 장소'))
/** 유형(음식점·카페…)은 처음 등록할 때도, 이미 등록한 곳도 고칠 수 있다(잘못 들어간 유형을 바로잡는다). */
const typeEditable = computed(() => !!chosenCandidate.value || !!chosenPlace.value)

/** 이 장소에서 먹었던 메뉴와 횟수(많이 먹은 순). 한 번 탭으로 고른다. */
const placeMenuCounts = computed(() => (chosenPlace.value ? menuCounts(store.eats.filter((e) => e.place.id === chosenPlace.value!.id && e.id !== recordSheet.eat?.id)) : []))
const menuCountOf = computed(() => new Map(placeMenuCounts.value.map((m) => [m.name, m.count])))
const menuChips = computed(() => [...new Set([...placeMenuCounts.value.map((m) => m.name), ...menus.value])])

// 직접 등록하는 새 장소의 자리: 지금 있는 곳(기본) 또는 지도에서 정하기. 지도에서는 저장하기 전에 고른다.
// 지도에서 길게 눌러 온 경우(자리가 이미 정해짐)에는 묻지 않는다.
const positionMode = ref<'here' | 'map'>('here')
const askPosition = computed(() => !!chosenCandidate.value && chosenCandidate.value.source === 'custom' && chosenCandidate.value.lat === null)
/** 지도에서 고른 자리. 아직 안 골랐으면 null(저장을 누르면 먼저 고르게 한다). */
const pickedSpot = ref<LatLng | null>(null)
const spotPicker = ref(false)
let saveAfterPick = false
const DEFAULT_SPOT: LatLng = { lat: 37.5665, lng: 126.978 } // 위치를 모를 때 지도를 여는 곳: 서울시청
const pickerStart = computed<LatLng>(() => pickedSpot.value ?? freshPosition.value ?? lastPosition.value ?? DEFAULT_SPOT)
function chooseOnMap() {
  positionMode.value = 'map'
  spotPicker.value = true
}
function spotPicked(spot: LatLng) {
  pickedSpot.value = spot
  spotPicker.value = false
  if (saveAfterPick) { saveAfterPick = false; save() }
}
function spotPickerClosed() {
  spotPicker.value = false
  saveAfterPick = false
}
/** 새 메뉴를 적는 동안 보여 주는 자동완성(내가 적었던 모든 메뉴에서). */
// ── 가게 메뉴(메뉴판 사진에서 읽은 것) ──
// 메뉴판을 읽은 가게에는 "메뉴 선택" 버튼이 생기고, 누르면 그 가게의 메뉴를 눌러서 고른다.
const shopMenus = ref<string[]>([])
/** 읽었지만 아직 서버에 등록하지 못한 메뉴(처음 기록하는 가게). 저장할 때 함께 보낸다. */
const pendingBoard = ref<string[]>([])
const pickerOpen = ref(false)
const boardBusy = ref(false)
const boardMessage = ref('')
const boardInput = ref<HTMLInputElement | null>(null)
const chosenIds = computed<PlaceIds | null>(() => (chosenPlace.value ? idsOfPlace(chosenPlace.value) : chosenCandidate.value ? idsOfCandidate(chosenCandidate.value) : null))
const mergeMenus = (a: string[], b: string[]) => [...new Set([...a, ...b])]

// 장소를 고르면 그 가게의 메뉴를 불러온다. 기기에 적어 둔 것을 먼저 보이고, 서버 것이 오면 바꾼다.
watch(chosenIds, async (ids) => {
  shopMenus.value = ids ? cachedMenus(ids) : []
  pendingBoard.value = []
  pickerOpen.value = false
  boardMessage.value = ''
  if (!ids) return
  const menus = await fetchPlaceMenus(ids)
  if (chosenIds.value === ids) shopMenus.value = mergeMenus(menus, pendingBoard.value)
})

async function onBoardPicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // 같은 사진을 다시 골라도 change 가 오게 한다
  const ids = chosenIds.value
  if (!file || !ids || boardBusy.value) return
  boardBusy.value = true
  boardMessage.value = ''
  try {
    const result = await readMenuBoard(file, ids)
    if (chosenIds.value !== ids) return // 읽는 동안 다른 장소로 바꿨다
    if (!result.read.length) { boardMessage.value = '메뉴를 찾지 못했어요. 메뉴판이 크고 또렷하게 나오게 다시 찍어 주세요.'; return }
    const before = shopMenus.value.length
    shopMenus.value = mergeMenus(shopMenus.value, result.menus)
    if (!result.saved) pendingBoard.value = mergeMenus(pendingBoard.value, result.read)
    const added = shopMenus.value.length - before
    boardMessage.value = added ? `메뉴 ${added}개를 이 가게에 등록했어요. 먹은 메뉴를 골라 주세요.` : '이미 등록된 메뉴예요. 먹은 메뉴를 골라 주세요.'
    pickerOpen.value = true
  } catch (error) {
    boardMessage.value = error instanceof ApiRequestError ? error.message : '메뉴판을 읽지 못했습니다.'
  } finally {
    boardBusy.value = false
  }
}

// ── 영수증 사진: 이번에 먹은 것을 읽어 이 기록의 메뉴로 바로 넣는다(가게 메뉴판과 달리 고르는 단계가 없다). ──
const receiptBusy = ref(false)
const receiptInput = ref<HTMLInputElement | null>(null)
async function onReceiptPicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || receiptBusy.value) return
  receiptBusy.value = true
  boardMessage.value = ''
  try {
    const read = await readReceipt(file)
    if (!read.length) { boardMessage.value = '영수증에서 메뉴를 찾지 못했어요. 품목이 또렷하게 나오게 다시 찍어 주세요.'; return }
    const before = menus.value.length
    for (const name of read) addMenu(name)
    const added = menus.value.length - before
    boardMessage.value = added ? `영수증에서 메뉴 ${added}개를 넣었어요. 아닌 것은 눌러서 빼 주세요.` : '영수증의 메뉴가 이미 들어 있어요.'
  } catch (error) {
    boardMessage.value = error instanceof ApiRequestError ? error.message : '영수증을 읽지 못했습니다.'
  } finally {
    receiptBusy.value = false
  }
}

/**
 * 메뉴판·영수증 읽기 버튼: 사진을 새로 찍을지, 있는 사진에서 고를지 묻는다. 고르거나 찍으면 바로 읽기 시작한다.
 * 같은 입력란을 쓰되 "찍기"일 때만 capture 를 붙여 카메라가 바로 열리게 한다.
 */
async function pickPhoto(input: HTMLInputElement | null, title: string) {
  if (!input) return
  const open = (camera: boolean) => {
    if (camera) input.setAttribute('capture', 'environment')
    else input.removeAttribute('capture')
    input.click()
  }
  const sheet = await actionSheetController.create({
    header: title,
    buttons: [
      { text: '사진 찍기', icon: cameraOutline, handler: () => open(true) },
      { text: '사진 선택', icon: imagesOutline, handler: () => open(false) },
      { text: '닫기', role: 'cancel' },
    ],
  })
  await sheet.present()
}

const menuSuggestions = computed(() => {
  const q = menuInput.value.trim()
  if (!q) return []
  return menuRanking(store.eats).filter((m) => m.includes(q) && m !== q && !menuChips.value.includes(m)).slice(0, 6)
})

function resetDetail() {
  eatenAt.value = new Date()
  timeLabel.value = '지금'
  customTime.value = false
  menus.value = [...recordSheet.menus] // 보통은 비어 있다. "먹었어요"에서 넘어온 메뉴가 있으면 미리 넣는다
  menuInput.value = ''
  rating.value = null
  memo.value = ''
  groupId.value = defaultGroup()
  positionMode.value = lastPosition.value ? 'here' : 'map'
  pickedSpot.value = null
}

function choose(row: Row) {
  resetDetail()
  if (row.place) { chosenPlace.value = row.place; name.value = row.place.name; type.value = row.place.type } else if (row.candidate) pickCandidate(row.candidate)
}
function pickCandidate(candidate: Candidate) {
  chosenCandidate.value = candidate
  name.value = candidate.name
  type.value = candidate.type
}
/** 후보에도 검색에도 없는 곳: 적은 이름으로 새 장소를 등록한다(위치는 저장할 때의 기기 위치). */
function chooseNew() {
  resetDetail()
  pickCandidate({ source: 'custom', name: trimmed.value, type: 'restaurant', lat: null, lng: null, address: null, distance: null })
}
function backToPick() {
  chosenPlace.value = null
  chosenCandidate.value = null
}

function toggleMenu(menu: string) {
  menus.value = menus.value.includes(menu) ? menus.value.filter((m) => m !== menu) : [...menus.value, menu]
}
// ── 메뉴 이름 고치기: 메뉴를 길게 누른다 ──
// 잘못 적은 이름이 이 가게의 지난 기록에도 남아 있으면 칩이 그대로 다시 나오므로, 내가 남긴 이 가게 기록도 함께 고친다.
let pressTimer: ReturnType<typeof setTimeout> | undefined
let pressed = false // 길게 누른 뒤 손을 뗄 때 오는 탭(고르기)을 한 번 건너뛴다
function pressStart(menu: string) {
  pressed = false
  clearTimeout(pressTimer)
  pressTimer = setTimeout(() => { pressed = true; void editMenu(menu) }, 500)
}
const pressEnd = () => clearTimeout(pressTimer)
function tapMenu(menu: string) {
  if (pressed) { pressed = false; return }
  toggleMenu(menu)
}
/** 이 가게에서 내가 남긴 다른 기록 가운데 이 메뉴가 들어 있는 것. */
const myEatsWith = (menu: string) => (chosenPlace.value
  ? store.eats.filter((e) => e.place.id === chosenPlace.value!.id && e.id !== recordSheet.eat?.id && e.userId === auth.user?.id && e.menus.includes(menu))
  : [])
async function editMenu(menu: string) {
  clearTimeout(pressTimer)
  const others = myEatsWith(menu)
  const alert = await alertController.create({
    header: '메뉴 이름 고치기',
    message: others.length ? `이 가게의 지난 기록 ${others.length}건도 함께 바뀌어요.` : undefined,
    inputs: [{ name: 'name', type: 'text', value: menu, attributes: { maxlength: 40, enterkeyhint: 'done' } }],
    buttons: [{ text: '취소', role: 'cancel' }, { text: '고치기', role: 'confirm' }],
  })
  await alert.present()
  const { role, data } = await alert.onDidDismiss()
  pressed = false
  const next = String(data?.values?.name ?? '').trim().slice(0, 40)
  if (role !== 'confirm' || !next || next === menu) return
  menus.value = renameMenu(menus.value, menu, next)
  for (const eat of others) store.save({ ...eat, menus: renameMenu(eat.menus, menu, next) }, { id: eat.place.id, name: eat.place.name, type: eat.place.type })
  void notifyInfo(others.length ? `“${next}”(으)로 고쳤어요. 지난 기록 ${others.length}건도 바뀌었어요.` : `“${next}”(으)로 고쳤어요.`)
}
function addMenu(value = menuInput.value) {
  const menu = value.trim().slice(0, 40)
  if (menu && !menus.value.includes(menu)) menus.value = [...menus.value, menu]
  menuInput.value = ''
}
function pickTime(option: { label: string; at: Date }) {
  timeLabel.value = option.label
  eatenAt.value = option.at
  customTime.value = false
}
function setCustomTime(value: string) {
  const parsed = new Date(value)
  if (!Number.isNaN(parsed.getTime())) eatenAt.value = parsed
}
const timeSummary = computed(() => `${relativeDay(eatenAt.value.toISOString())} ${timeOfDay(eatenAt.value.toISOString())}`)

const canSave = computed(() => name.value.trim().length > 0)

function save() {
  if (!canSave.value) return
  addMenu() // 입력란에 적다 만 메뉴도 함께 저장한다.
  const before = editing.value
  let place: Place
  let payload: PlacePayload
  const isNewPlace = !chosenPlace.value
  const placeOnMap = askPosition.value && positionMode.value === 'map'
  // 지도에서 정하기로 했는데 아직 자리를 안 골랐으면, 먼저 지도에서 고르고 이어서 저장한다.
  if (placeOnMap && !pickedSpot.value) { saveAfterPick = true; spotPicker.value = true; return }
  let typeChanged = false
  if (chosenPlace.value) {
    // 이미 등록한 곳의 유형을 바꿨으면 그 장소 자체를 고친다(이 장소의 다른 기록에도 반영된다).
    typeChanged = type.value !== chosenPlace.value.type
    place = typeChanged ? { ...chosenPlace.value, type: type.value } : chosenPlace.value
    payload = { id: place.id, name: place.name, type: place.type, ...(typeChanged ? { setType: true } : {}) }
  } else {
    const built = placeFromCandidate({ ...chosenCandidate.value!, type: type.value, ...(placeOnMap ? pickedSpot.value! : {}) }, name.value.trim(), placeOnMap ? null : lastPosition.value)
    place = built.place
    payload = built.payload
  }
  const eat: Eat = {
    id: before?.id ?? crypto.randomUUID(),
    groupId: groupId.value,
    userId: before?.userId ?? auth.user?.id ?? 0,
    userName: before ? before.userName : auth.user?.name ?? null,
    place,
    // "지금"은 시트를 연 때가 아니라 저장하는 때다.
    eatenAt: (timeLabel.value === '지금' && !customTime.value && !before ? new Date() : eatenAt.value).toISOString(),
    rating: rating.value,
    memo: memo.value.trim() || null,
    menus: menus.value,
    source: before?.source ?? 'manual',
  }
  if (pendingBoard.value.length) payload = { ...payload, menuBoard: pendingBoard.value }
  store.save(eat, payload)
  if (typeChanged) store.updatePlace(place) // 이 장소의 다른 기록에도 바뀐 유형을 바로 보인다
  groups.use(eat.groupId)
  closeRecord()
  if (before) notifyEdited(before)
  else void notifySaved(place, isNewPlace, !!secondAnchor([eat], new Date()))
}

async function remove() {
  if (!editing.value) return
  // 묻는 창에서 취소하면 고치던 시트를 그대로 둔다.
  if (await removeWithUndo(editing.value)) closeRecord()
}

// 시트가 열릴 때마다 상태를 새로 잡는다.
watch(() => recordSheet.open, (open) => {
  if (!open) return
  query.value = ''
  chosenPlace.value = null
  chosenCandidate.value = null
  resetDetail()
  const eat = recordSheet.eat
  if (eat) {
    chosenPlace.value = eat.place
    name.value = eat.place.name
    type.value = eat.place.type
    eatenAt.value = new Date(eat.eatenAt)
    timeLabel.value = ''
    customTime.value = true
    menus.value = [...eat.menus]
    rating.value = eat.rating
    memo.value = eat.memo ?? ''
    groupId.value = eat.groupId
  } else if (recordSheet.place) {
    chosenPlace.value = recordSheet.place
    name.value = recordSheet.place.name
    type.value = recordSheet.place.type
  } else if (recordSheet.candidate) {
    pickCandidate(recordSheet.candidate)
  } else {
    freshPosition.value = null
    hereDismissed.value = false
    void loadNearby()
  }
})

const rowMeta = (row: Row) => [PLACE_TYPE_LABEL[row.type], formatDistance(row.distance), row.visited ? `${row.count}번 감` : ''].filter(Boolean).join(' · ')
</script>

<template>
  <ion-modal :is-open="recordSheet.open" :initial-breakpoint="1" :breakpoints="[0, 1]" handle class="record-sheet" @did-dismiss="closeRecord">
    <!-- 1) 장소 고르기 -->
    <ion-content v-if="step === 'pick'">
      <div class="sheet-head">
        <h2>어디서 드셨나요?</h2>
        <button class="plain-button icon-button" aria-label="닫기" @click="closeRecord"><ion-icon :icon="closeOutline" /></button>
      </div>
      <ion-searchbar v-model="query" placeholder="후보에 없으면 이름으로 검색" :debounce="0" inputmode="search" enterkeyhint="search" />

      <div class="list">
        <!-- 검색 중 -->
        <template v-if="trimmed">
          <button v-for="row in searchRows" :key="row.key" class="plain-button row" @click="choose(row)">
            <span class="row-main"><span class="row-name">{{ row.name }}</span><span v-if="row.visited" class="badge">가본 곳</span></span>
            <span class="muted">{{ rowMeta(row) }}<template v-if="row.address"> · {{ row.address }}</template></span>
          </button>
          <div v-if="searchState === 'loading'" class="row" aria-busy="true"><ion-skeleton-text animated style="width: 55%; height: 18px" /><ion-skeleton-text animated style="width: 35%; height: 14px" /></div>
          <div v-if="searchState === 'error'" class="banner" role="alert">
            <span class="grow">{{ searchError }}</span>
            <ion-button size="small" fill="outline" @click="runSearch(trimmed)">다시 시도</ion-button>
          </div>
          <button class="plain-button row new" @click="chooseNew">
            <span class="row-main"><ion-icon :icon="addCircleOutline" /><span class="row-name">“{{ trimmed }}” 새 장소로 기록</span></span>
            <span class="muted">목록에 없는 곳은 이름만 적어 바로 기록할 수 있어요</span>
          </button>
        </template>

        <!-- 주변 후보 -->
        <template v-else>
          <div v-if="nearbyState === 'nolocation'" class="notice">
            <span class="grow">위치를 켜면 지금 있는 곳 주변 가게가 여기에 바로 보여요.</span>
            <ion-button size="small" fill="outline" @click="locationIntro.open = true">위치 켜기</ion-button>
          </div>
          <div v-if="nearbyState === 'error'" class="banner" role="alert">
            <span class="grow">{{ nearbyError }}</span>
            <ion-button size="small" fill="outline" @click="loadNearby">다시 시도</ion-button>
          </div>
          <template v-if="nearbyState === 'loading'">
            <div v-for="i in 4" :key="i" class="row" aria-busy="true"><ion-skeleton-text animated style="width: 50%; height: 18px" /><ion-skeleton-text animated style="width: 30%; height: 14px" /></div>
          </template>

          <template v-if="nearbyRows.length">
            <p class="group-label">지금 근처</p>
            <button v-for="row in nearbyRows" :key="row.key" class="plain-button row" @click="choose(row)">
              <span class="row-main"><span class="row-name">{{ row.name }}</span><span v-if="row.visited" class="badge">가본 곳</span></span>
              <span class="muted">{{ rowMeta(row) }}</span>
            </button>
          </template>
          <p v-else-if="nearbyState === 'ok'" class="muted pad">
            {{ sourcesOff ? '장소 검색이 아직 연결되지 않아 주변 가게를 불러올 수 없어요. 위 검색창에 이름을 적어 바로 기록할 수 있어요.' : '근처에서 찾은 곳이 없어요. 위 검색창에 이름을 적어 보세요.' }}
          </p>

          <template v-if="frequentRows.length">
            <p class="group-label">자주 간 곳</p>
            <button v-for="row in frequentRows" :key="row.key" class="plain-button row" @click="choose(row)">
              <span class="row-main"><span class="row-name">{{ row.name }}</span></span>
              <span class="muted">{{ rowMeta(row) }}</span>
            </button>
          </template>
        </template>
      </div>

      <!-- 확실히 가까운 곳이 하나면 먼저 물어본다. 목록 아래에 붙여 두어 목록이 밀리지 않는다. -->
      <div v-if="hereRow" class="here" role="group" aria-label="여기가 맞나요?">
        <p class="here-name">{{ hereRow.name }}<span v-if="hereRow.visited" class="badge">가본 곳</span></p>
        <p class="muted">{{ rowMeta(hereRow) }} · 여기가 맞나요?</p>
        <CoachTip id="record-here">지금 위치에서 가장 가까운 가게예요. <strong>맞아요</strong>를 누르면 검색 없이 바로 기록해요.</CoachTip>
        <div class="here-actions">
          <ion-button fill="outline" @click="hereDismissed = true">아니에요</ion-button>
          <ion-button class="grow" @click="choose(hereRow)">맞아요</ion-button>
        </div>
      </div>
    </ion-content>

    <!-- 2) 내용 (모두 선택 입력) -->
    <template v-else>
      <ion-content>
        <div class="sheet-head">
          <button v-if="canRepick" class="plain-button icon-button" aria-label="장소 다시 고르기" @click="backToPick"><ion-icon :icon="chevronBack" /></button>
          <div class="grow">
            <h2 v-hold-copy="title">{{ title }}</h2>
            <p class="muted">{{ editing ? '기록 고치기' : chosenPlace ? `${counts.get(chosenPlace.id) ?? 0}번 간 곳 · ${PLACE_TYPE_LABEL[type]}` : '처음 기록하는 곳' }}</p>
          </div>
          <button class="plain-button icon-button" aria-label="닫기" @click="closeRecord"><ion-icon :icon="closeOutline" /></button>
        </div>

        <div class="form">
          <!-- 그룹이 둘 이상일 때만 묻는다. 기본값이 골라져 있어 그대로 저장하면 된다. -->
          <div v-if="groups.multiple" class="field">
            <span class="label">그룹</span>
            <div class="chips">
              <button v-for="g in groups.visible" :key="g.id" class="chip" :class="{ on: groupId === g.id }" :aria-pressed="groupId === g.id" @click="groupId = g.id">{{ g.name }}</button>
            </div>
          </div>
          <div v-if="showName" class="field">
            <label class="label" for="record-place-name">장소 이름</label>
            <div class="name-row">
              <input id="record-place-name" v-model="name" class="input" maxlength="80" placeholder="예: 시장 입구 떡볶이" :readonly="!nameEditable" :class="{ fixed: !nameEditable }" />
              <!-- 잘못 골랐을 때: 검색하던 목록으로 돌아가 다시 고른다(검색어는 그대로 남아 있다). -->
              <button v-if="canRepick" type="button" class="plain-button repick" @click="backToPick">다시 선택</button>
            </div>
          </div>
          <div v-if="typeEditable" class="field">
            <span class="label">유형</span>
            <div class="chips wrap">
              <button v-for="t in PLACE_TYPES" :key="t" class="chip" :class="{ on: type === t }" :aria-pressed="type === t" @click="type = t">{{ PLACE_TYPE_LABEL[t] }}</button>
            </div>
          </div>

          <div v-if="askPosition" class="field">
            <span class="label">지도에 표시할 자리</span>
            <div class="chips">
              <button v-if="lastPosition" class="chip" :class="{ on: positionMode === 'here' }" :aria-pressed="positionMode === 'here'" @click="positionMode = 'here'">지금 있는 곳</button>
              <button class="chip" :class="{ on: positionMode === 'map' }" :aria-pressed="positionMode === 'map'" @click="chooseOnMap">{{ positionMode === 'map' && pickedSpot ? '지도에서 다시 정하기' : '지도에서 정하기' }}</button>
            </div>
            <span class="muted">{{ positionMode === 'here' ? '지금 내 위치에 핀이 생겨요. 다른 곳에서 기록 중이면 “지도에서 정하기”를 고르세요.' : pickedSpot ? '지도에서 정한 자리에 핀이 생겨요.' : '저장을 누르면 먼저 지도에서 가게 자리를 골라요.' }}</span>
          </div>

          <div class="field">
            <span class="label">언제 <span class="muted">{{ timeSummary }}</span></span>
            <!-- 한 줄. 앞의 네 개는 옆으로 밀고, "직접 선택"은 밀려 숨지 않게 오른쪽 끝에 고정한다. -->
            <div class="time-row">
              <div class="chips">
                <button v-for="option in times" :key="option.label" class="chip" :class="{ on: !customTime && timeLabel === option.label }" @click="pickTime(option)">{{ option.label }}</button>
              </div>
              <button class="chip" :class="{ on: customTime }" @click="customTime = true">직접 선택</button>
            </div>
            <input v-if="customTime" class="input" type="datetime-local" aria-label="먹은 일시" :value="toLocalInput(eatenAt)" :max="toLocalInput(new Date())" @change="setCustomTime(($event.target as HTMLInputElement).value)" />
          </div>

          <div class="field">
            <span class="label">메뉴 <span class="muted">선택</span></span>
            <!-- 탭: 고르기 · 길게 누르기: 이름 고치기 -->
            <CoachTip v-if="menuChips.length" id="record-menu">메뉴를 누르면 고르고, <strong>꾹 누르면 이름을 고칠 수 있어요.</strong></CoachTip>
            <div v-if="menuChips.length" class="chips wrap">
              <button v-for="menu in menuChips" :key="menu" class="chip menu-chip" :class="{ on: menus.includes(menu) }" :aria-pressed="menus.includes(menu)" @click="tapMenu(menu)" @pointerdown="pressStart(menu)" @pointerup="pressEnd" @pointerleave="pressEnd" @pointercancel="pressEnd" @contextmenu.prevent>{{ menu }}<span v-if="menuCountOf.get(menu)" class="menu-count">{{ menuCountOf.get(menu) }}번</span></button>
            </div>
            <!-- 가게 메뉴: 메뉴판을 읽은 가게는 "메뉴 선택"으로 고른다. 아직 없으면 메뉴판 사진으로 등록한다. -->
            <div class="menu-tools">
              <button v-if="shopMenus.length" type="button" class="plain-button tool primary" :aria-expanded="pickerOpen" @click="pickerOpen = !pickerOpen">메뉴 선택 <span class="menu-count">{{ shopMenus.length }}</span></button>
              <button type="button" class="plain-button tool" :disabled="boardBusy" @click="pickPhoto(boardInput, '메뉴판 사진')">
                <ion-spinner v-if="boardBusy" name="crescent" /><ion-icon v-else :icon="cameraOutline" aria-hidden="true" />
                {{ boardBusy ? '메뉴판 읽는 중…' : shopMenus.length ? '메뉴판 더 읽기' : '메뉴판 사진으로 읽기' }}
              </button>
              <input ref="boardInput" class="visually-hidden" type="file" accept="image/*" tabindex="-1" aria-hidden="true" @change="onBoardPicked" />
              <!-- 영수증: 이번에 먹은 것을 읽어 바로 넣는다. 금액은 읽어 오지 않는다. -->
              <button type="button" class="plain-button tool" :disabled="receiptBusy" @click="pickPhoto(receiptInput, '영수증 사진')">
                <ion-spinner v-if="receiptBusy" name="crescent" /><ion-icon v-else :icon="receiptOutline" aria-hidden="true" />
                {{ receiptBusy ? '영수증 읽는 중…' : '영수증으로 읽기' }}
              </button>
              <input ref="receiptInput" class="visually-hidden" type="file" accept="image/*" tabindex="-1" aria-hidden="true" @change="onReceiptPicked" />
            </div>
            <p v-if="boardMessage" class="muted board-message" aria-live="polite">{{ boardMessage }}</p>
            <div v-if="pickerOpen && shopMenus.length" class="menu-picker" role="group" aria-label="이 가게의 메뉴">
              <button v-for="menu in shopMenus" :key="menu" type="button" class="chip" :class="{ on: menus.includes(menu) }" :aria-pressed="menus.includes(menu)" @click="toggleMenu(menu)">{{ menu }}</button>
            </div>
            <div class="menu-add">
              <input v-model="menuInput" class="input" maxlength="40" placeholder="새 메뉴 입력" enterkeyhint="done" @keydown.enter.prevent="addMenu()" />
              <ion-button fill="outline" :disabled="!menuInput.trim()" @click="addMenu()">추가</ion-button>
            </div>
            <div v-if="menuSuggestions.length" class="chips">
              <button v-for="menu in menuSuggestions" :key="menu" class="chip" @click="addMenu(menu)">{{ menu }}</button>
            </div>
          </div>

          <div class="field">
            <span class="label">별점 <span class="muted">선택</span></span>
            <StarRating v-model="rating" />
          </div>

          <label class="field">
            <span class="label">한 줄 메모 <span class="muted">선택</span></span>
            <input v-model="memo" class="input" maxlength="200" placeholder="예: 점심 특선이 괜찮았음" />
          </label>

          <ion-button v-if="editing" fill="clear" color="danger" @click="remove">
            <ion-icon slot="start" :icon="trashOutline" />이 기록 지우기
          </ion-button>
        </div>
      </ion-content>
      <!-- 저장 버튼은 엄지가 닿는 맨 아래에 고정한다. -->
      <ion-footer class="save-bar">
        <CoachTip v-if="!editing" id="record-save">메뉴·별점·메모는 비워도 돼요. <strong>저장만 누르면 기록 끝!</strong> 나중에 기록 탭에서 채울 수 있어요.</CoachTip>
        <ion-button expand="block" size="large" :disabled="!canSave" @click="save">
          {{ editing ? '고친 내용 저장' : '저장' }}
        </ion-button>
      </ion-footer>
    </template>
  </ion-modal>

  <!-- 새 장소의 자리 고르기: 저장하기 전에 지도에서 정한다. -->
  <PlacePicker :open="spotPicker" :start="pickerStart" :name="name.trim()" @pick="spotPicked" @close="spotPickerClosed" />
</template>

<style scoped>
.time-row { display: flex; align-items: center; gap: 8px; }
.time-row .chips { flex: 1; min-width: 0; }
.time-row > .chip { flex: none; }
.menu-count { font-size: 13px; opacity: 0.7; }
/* 길게 누를 때 글자 선택·복사 메뉴가 뜨지 않게 한다. */
.menu-chip { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; }
.record-sheet { --border-radius: 20px 20px 0 0; --height: 92%; }
.sheet-head { display: flex; align-items: center; gap: 8px; padding: 26px 16px 6px; }
.sheet-head h2 { flex: 1; font-size: 20px; font-weight: 700; margin: 0; }
.sheet-head p { margin: 2px 0 0; }
.grow { flex: 1; min-width: 0; }
.icon-button { width: 44px; height: 44px; display: grid; place-items: center; font-size: 26px; border-radius: 22px; }
ion-searchbar { padding: 4px 10px; --border-radius: 12px; }

.list { padding: 0 8px calc(24px + env(safe-area-inset-bottom)); }
.group-label { font-size: 14px; font-weight: 700; color: var(--app-muted); margin: 14px 8px 4px; }
.row { display: flex; flex-direction: column; justify-content: center; gap: 2px; width: 100%; min-height: 60px; padding: 8px; border-radius: 12px; }
.row:active { background: var(--app-accent-soft); }
.row-main { display: flex; align-items: center; gap: 8px; }
.row-name { font-size: 17px; font-weight: 600; }
.row.new .row-name, .row.new ion-icon { color: var(--ion-color-primary); }
.row.new ion-icon { font-size: 22px; }
.badge { font-size: 12px; font-weight: 700; color: var(--app-accent-text); background: var(--app-accent-soft); border-radius: 8px; padding: 2px 8px; }
.here { position: sticky; bottom: 0; z-index: 2; background: var(--ion-background-color, #fff); border-top: 1px solid var(--app-accent-soft); box-shadow: 0 -6px 16px rgba(0, 0, 0, 0.08); padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); }
.here p { margin: 0; }
.here-name { display: flex; align-items: center; gap: 8px; font-size: 18px; font-weight: 700; }
.here-actions { display: flex; gap: 8px; margin-top: 8px; }
.here-actions ion-button { min-height: 44px; margin: 0; }
.here-actions .grow { flex: 1; }
.notice { display: flex; align-items: center; gap: 12px; background: var(--app-accent-soft); border-radius: 12px; padding: 12px; margin: 8px; font-size: 15px; }
.pad { padding: 12px 8px; margin: 0; }

.form { display: grid; gap: 20px; padding: 10px 16px 24px; }
.field { display: grid; gap: 8px; }
.label { font-size: 15px; font-weight: 700; }
.label .muted { font-weight: 400; margin-left: 6px; }
.input { min-height: 48px; width: 100%; border: 1px solid var(--app-border); border-radius: 12px; padding: 0 14px; background: var(--app-card); color: inherit; font: inherit; }
.name-row { display: flex; gap: 8px; }
.name-row .input { flex: 1; min-width: 0; }
.input.fixed { background: transparent; color: var(--app-muted); }
.input.fixed:focus { outline: none; }
.repick { flex: none; min-height: 48px; padding: 0 14px; border: 1px solid var(--app-border); border-radius: 12px; color: var(--ion-color-primary); font-size: 15px; font-weight: 700; white-space: nowrap; }
.input:focus { outline: 2px solid var(--ion-color-primary); outline-offset: -1px; }
.menu-tools { display: flex; flex-wrap: wrap; gap: 8px; }
.tool { display: inline-flex; align-items: center; gap: 6px; min-height: 48px; padding: 0 14px; border: 1px solid var(--app-border); border-radius: 12px; font-size: 15px; font-weight: 700; color: var(--ion-color-primary); white-space: nowrap; }
.tool.primary { background: var(--ion-color-primary); border-color: var(--ion-color-primary); color: var(--ion-color-primary-contrast); }
.tool:disabled { opacity: 0.6; }
.tool ion-icon { font-size: 20px; }
.tool ion-spinner { width: 18px; height: 18px; }
.board-message { margin: 0; font-size: 14px; }
.menu-picker { display: flex; flex-wrap: wrap; gap: 8px; max-height: 240px; overflow-y: auto; padding: 10px; border: 1px solid var(--app-border); border-radius: 12px; }
.visually-hidden { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.menu-add { display: flex; gap: 8px; align-items: center; }
.menu-add .input { flex: 1; min-width: 0; }
.menu-add ion-button { flex: none; min-height: 48px; margin: 0; white-space: nowrap; }
.save-bar { padding: 10px 16px calc(12px + env(safe-area-inset-bottom)); background: var(--ion-background-color); border-top: 1px solid var(--app-border); }
.save-bar ion-button { margin: 0; }
</style>
