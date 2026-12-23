// 기록 시트(하단 시트)를 어디서든 열 수 있게 하는 상태. 시트 자체는 TabsPage 에 하나만 있다.
import { reactive, ref } from 'vue'
import { alertController, toastController } from '@ionic/vue'
import { useAuthStore } from '@/stores/auth'
import { useEatsStore } from '@/stores/eats'
import { useGroupsStore } from '@/stores/groups'
import { groupForPlace } from '@/services/scope'
import { secondRequested } from '@/services/secondPick'
import type { Candidate, Eat, Place } from '@/types'

export const recordSheet = reactive<{ open: boolean; place: Place | null; candidate: Candidate | null; eat: Eat | null; menus: string[] }>(
  { open: false, place: null, candidate: null, eat: null, menus: [] },
)

/** + 버튼: 장소 고르기부터. */
export const openRecord = () => Object.assign(recordSheet, { open: true, place: null, candidate: null, eat: null, menus: [] })
/** 먹은 것은 정해졌고 어디서 먹었는지만 고르면 될 때: 장소 고르기부터, 메뉴는 미리 넣어 둔다. */
export const openRecordFor = (menus: string[]) => Object.assign(recordSheet, { open: true, place: null, candidate: null, eat: null, menus })
/** 가 본 장소로 바로 상세 입력. */
export const openRecordAt = (place: Place) => Object.assign(recordSheet, { open: true, place, candidate: null, eat: null, menus: [] })
/** 아직 안 가 본 후보(근처의 안 가본 곳)로 바로 상세 입력. */
export const openRecordWith = (candidate: Candidate) => Object.assign(recordSheet, { open: true, place: null, candidate, eat: null, menus: [] })
/** 기존 기록 수정. */
export const editRecord = (eat: Eat) => Object.assign(recordSheet, { open: true, place: eat.place, candidate: null, eat, menus: [] })
export const closeRecord = () => { recordSheet.open = false }

/** 위치 안내 화면(왜 필요한지 설명한 뒤에 권한을 묻는다). */
export const locationIntro = reactive({ open: false })

/** 지도 탭이 열리면 보여 줄 장소(방금 새로 등록한 곳). 좌표가 있으면 그 핀으로 가고, 없으면 자리를 정하게 한다. */
export const mapFocus = ref<string | null>(null)
let navigate: (path: string) => void = () => {}
/** 화면 이동은 App.vue 가 맡는다(이 파일이 라우터를 직접 불러오면 서로를 불러오는 고리가 생긴다). */
export const setNavigator = (go: (path: string) => void) => { navigate = go }
export function showOnMap(placeId: string) {
  mapFocus.value = placeId
  navigate('/tabs/map')
}

/** 기록 탭에서 이 가게의 기록만 보여 준다(홈 순위에서 가게를 눌렀을 때). null 이면 전부. */
export const timelinePlace = ref<{ id: string; name: string } | null>(null)
export function showPlaceRecords(place: { id: string; name: string }) {
  timelinePlace.value = { id: place.id, name: place.name }
  navigate('/tabs/timeline')
}

let current: HTMLIonToastElement | null = null

/**
 * 알림을 화면 바닥에서 얼마나 띄울지(px). 보통은 아래 탭 바로 위지만, 지금 화면 아래쪽에 버튼이 있는 패널(지도의 장소 요약,
 * 그룹 탭의 버튼 줄)이 떠 있으면 그 위에 띄워 버튼을 가리지 않는다. 그런 곳에는 data-toast-anchor 를 붙여 둔다.
 *
 * Ionic 의 positionAnchor 는 쓰지 않는다. 띄우는 순간에 한 번만 재는데, 폰에서는 저장할 때 키보드가 떠 있어
 * 탭이 숨겨져 있거나 화면 높이가 달라서 값이 틀어지고, 키보드가 내려간 뒤 알림이 탭을 덮었다.
 * 대신 알림이 놓이는 영역 자체를 바닥에서 띄운다(아래 present). 탭 높이는 보일 때 재 둔 값을 쓴다.
 */
let tabBarHeight = 56
function toastLift(): number {
  const bar = document.getElementById('main-tab-bar')
  if (bar && bar.offsetHeight > 0) tabBarHeight = bar.offsetHeight
  const floor = document.querySelector('ion-app')?.getBoundingClientRect().bottom ?? window.innerHeight
  const anchors = [...document.querySelectorAll<HTMLElement>('.ion-page:not(.ion-page-hidden) [data-toast-anchor]')]
    .filter((el) => el.getClientRects().length > 0 && !el.closest('.ion-page-hidden'))
  // 가장 위에 있는(화면에서 y 가 작은) 것 위에 띄운다. 탭보다 낮게 내려가지는 않는다.
  const top = Math.min(...anchors.map((el) => el.getBoundingClientRect().top))
  return Math.max(tabBarHeight, Number.isFinite(top) ? Math.round(floor - top) : 0)
}
async function present(options: Parameters<typeof toastController.create>[0]) {
  await current?.dismiss().catch(() => undefined)
  current = await toastController.create({ duration: 5000, position: 'bottom', ...options })
  // 알림 영역(화면 전체 크기)의 아래를 잘라, 그 안의 알림이 탭·패널 위에 놓이게 한다.
  current.style.height = `calc(100% - ${toastLift()}px)`
  await current.present()
}

/** 지우기 전에 한 번 묻는다. 지우기로 했으면 true. */
export async function confirmDelete(header: string, message: string): Promise<boolean> {
  const alert = await alertController.create({ header, message, buttons: [{ text: '취소', role: 'cancel' }, { text: '지우기', role: 'destructive' }] })
  await alert.present()
  return (await alert.onDidDismiss()).role === 'destructive'
}

/** 기록 지우기: 먼저 묻고, 지운 뒤에도 알림에서 실행 취소할 수 있다. 지웠으면 true. */
export async function removeWithUndo(eat: Eat): Promise<boolean> {
  if (!(await confirmDelete('기록을 지울까요?', `${eat.place.name} 기록을 지워요. 같은 그룹 사람에게도 보이지 않게 돼요.`))) return false
  const store = useEatsStore()
  store.remove(eat.id)
  void present({
    message: `${eat.place.name} 기록을 지웠어요`,
    buttons: [{ text: '실행 취소', handler: () => store.save(eat, store.placeRef(eat)) }],
  })
  return true
}

/** 수정 알림 + 실행 취소(이전 내용으로 되돌린다). */
export function notifyEdited(before: Eat) {
  const store = useEatsStore()
  void present({
    message: '기록을 고쳤어요',
    buttons: [{ text: '실행 취소', handler: () => store.save(before, store.placeRef(before)) }],
  })
}

/**
 * "또 갔어요": 한 번 눌러 같은 장소에 지금 시각으로 새 기록을 만든다.
 * 메뉴·별점은 알림의 "내용 추가"로 이어서 적거나 나중에 채운다.
 */
export function recordAgain(place: Place, menus: string[] = [], inGroup?: string) {
  const store = useEatsStore()
  const user = useAuthStore().user
  const groupId = inGroup && useGroupsStore().shown(inGroup) ? inGroup : groupForPlace(place.id)
  useGroupsStore().use(groupId)
  const eat: Eat = { id: crypto.randomUUID(), groupId, userId: user?.id ?? 0, userName: user?.name ?? null, place, eatenAt: new Date().toISOString(), rating: null, memo: null, menus, source: 'manual' }
  store.save(eat, store.placeRef(eat))
  void present({
    message: menus.length ? `${place.name} · ${menus.join(', ')} 기록했어요` : `${place.name} 기록했어요`,
    buttons: [
      { text: '내용 추가', handler: () => { editRecord(eat) } },
      { text: '취소', handler: () => { store.remove(eat.id) } },
    ],
  })
}

/**
 * 저장 알림.
 *  - "하나 더": 같은 곳에서 다른 것도 먹었을 때(시장처럼 여러 가지를 먹는 곳) 바로 이어서 기록한다.
 *  - 처음 기록한 곳이면 지도에서 바로 확인하거나(좌표 있음) 자리를 정할 수 있게(좌표 없음) 한다.
 */
export function notifySaved(place: Place, isNewPlace: boolean, offerSecond = false) {
  const buttons = [{ text: '하나 더', handler: () => { openRecordAt(place) } }]
  // 방금 먹은 곳이면 2차를 권한다(처음 기록한 곳은 지도 확인이 먼저라 홈에서 권한다).
  if (offerSecond && !isNewPlace) buttons.push({ text: '2차 추천', handler: () => { secondRequested.value = true; navigate('/tabs/home') } })
  if (isNewPlace) buttons.push({ text: place.lat === null ? '위치 지정' : '지도에서 보기', handler: () => { showOnMap(place.id) } })
  return present({ message: `${place.name} 기록했어요`, buttons })
}
export const notifyInfo = (message: string) => present({ message, duration: 3000 })
export const notifyError = (message: string) => present({ message, color: 'danger' })
/** 버튼이 달린 알림(실행 취소 등). */
export const notifyAction = (message: string, buttons: { text: string; handler: () => void }[]) => present({ message, buttons })
