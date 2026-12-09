// 기록 시트(하단 시트)를 어디서든 열 수 있게 하는 상태. 시트 자체는 TabsPage 에 하나만 있다.
import { reactive } from 'vue'
import { toastController } from '@ionic/vue'
import { useAuthStore } from '@/stores/auth'
import { useEatsStore } from '@/stores/eats'
import { useGroupsStore } from '@/stores/groups'
import { groupForPlace } from '@/services/scope'
import type { Candidate, Eat, Place } from '@/types'

export const recordSheet = reactive<{ open: boolean; place: Place | null; candidate: Candidate | null; eat: Eat | null }>(
  { open: false, place: null, candidate: null, eat: null },
)

/** + 버튼: 장소 고르기부터. */
export const openRecord = () => Object.assign(recordSheet, { open: true, place: null, candidate: null, eat: null })
/** 가 본 장소로 바로 상세 입력. */
export const openRecordAt = (place: Place) => Object.assign(recordSheet, { open: true, place, candidate: null, eat: null })
/** 아직 안 가 본 후보(근처의 안 가본 곳)로 바로 상세 입력. */
export const openRecordWith = (candidate: Candidate) => Object.assign(recordSheet, { open: true, place: null, candidate, eat: null })
/** 기존 기록 수정. */
export const editRecord = (eat: Eat) => Object.assign(recordSheet, { open: true, place: eat.place, candidate: null, eat })
export const closeRecord = () => { recordSheet.open = false }

/** 위치 안내 화면(왜 필요한지 설명한 뒤에 권한을 묻는다). */
export const locationIntro = reactive({ open: false })

let current: HTMLIonToastElement | null = null

/**
 * 알림을 띄울 자리. 보통은 아래 탭 바로 위지만, 지금 화면 아래쪽에 버튼이 있는 패널(지도의 장소 요약,
 * 그룹 탭의 버튼 줄)이 떠 있으면 그 위에 띄워 버튼을 가리지 않는다. 그런 곳에는 data-toast-anchor 를 붙여 둔다.
 */
function toastAnchor(): HTMLElement | string {
  const candidates = [...document.querySelectorAll<HTMLElement>('.ion-page:not(.ion-page-hidden) [data-toast-anchor]')]
  const visible = candidates.filter((el) => el.getClientRects().length > 0 && !el.closest('.ion-page-hidden'))
  // 가장 위에 있는(화면에서 y 가 작은) 것 위에 띄운다.
  return visible.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] ?? 'main-tab-bar'
}
async function present(options: Parameters<typeof toastController.create>[0]) {
  await current?.dismiss().catch(() => undefined)
  current = await toastController.create({ duration: 5000, position: 'bottom', positionAnchor: toastAnchor(), ...options })
  await current.present()
}

/** 삭제 알림 + 실행 취소. */
export function removeWithUndo(eat: Eat) {
  const store = useEatsStore()
  store.remove(eat.id)
  void present({
    message: `${eat.place.name} 기록을 지웠어요`,
    buttons: [{ text: '실행 취소', handler: () => store.save(eat, store.placeRef(eat)) }],
  })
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
export function recordAgain(place: Place) {
  const store = useEatsStore()
  const user = useAuthStore().user
  const groupId = groupForPlace(place.id)
  useGroupsStore().use(groupId)
  const eat: Eat = { id: crypto.randomUUID(), groupId, userId: user?.id ?? 0, userName: user?.name ?? null, place, eatenAt: new Date().toISOString(), rating: null, memo: null, menus: [], source: 'manual' }
  store.save(eat, store.placeRef(eat))
  void present({
    message: `${place.name} 기록했어요`,
    buttons: [
      { text: '내용 추가', handler: () => { editRecord(eat) } },
      { text: '취소', handler: () => { store.remove(eat.id) } },
    ],
  })
}

export const notifySaved = (name: string) => present({ message: `${name} 기록했어요`, duration: 2500 })
export const notifyInfo = (message: string) => present({ message, duration: 3000 })
export const notifyError = (message: string) => present({ message, color: 'danger' })
/** 버튼이 달린 알림(실행 취소 등). */
export const notifyAction = (message: string, buttons: { text: string; handler: () => void }[]) => present({ message, buttons })
