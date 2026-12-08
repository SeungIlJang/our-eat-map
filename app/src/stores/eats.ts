// 먹은 기록 저장소.
//
// 저장·수정·삭제는 기기에 먼저 반영하고(화면이 바로 바뀐다) 서버로는 뒤에서 보낸다.
// 보낼 것은 outbox 에 쌓아 두므로 오프라인에서 기록해도 온라인이 되면 올라간다.
// 기기에는 services/deviceStore 로 남긴다(안드로이드 앱은 SQLite 파일).
// 기록 id 는 기기에서 만든 UUID 라 같은 것을 여러 번 보내도 한 건으로 남는다.
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { api, type EatPayload, type PlacePayload } from '@/api'
import { ApiRequestError } from '@/api/client'
import type { Eat, Place } from '@/types'
import { useGroupsStore } from '@/stores/groups'
import { deviceStore } from '@/services/deviceStore'

type Op = { seq: number; id: string } & ({ kind: 'put'; payload: EatPayload } | { kind: 'delete' })

export const useEatsStore = defineStore('eats', () => {
  const eats = ref<Eat[]>([])
  const outbox = ref<Op[]>([])
  const lastSyncedAt = ref<number | null>(null)
  const syncing = ref(false)
  const syncError = ref<string | null>(null) // 마지막 동기화 실패 사유(성공하면 비운다)
  const rejected = ref<string | null>(null) // 서버가 받아 주지 않아 버린 기록의 사유(화면에서 한 번 알린다)
  let userId: number | null = null
  let nextSeq = 1
  let again = false
  let ready: Promise<void> = Promise.resolve() // 기기 저장분을 다 읽었는지

  /** 서버에서 한 번도 받아 오지 못했고 기기에도 기록이 없을 때(첫 실행)만 로딩 화면을 보여 준다. */
  const firstLoading = computed(() => syncing.value && lastSyncedAt.value === null && eats.value.length === 0)
  const pendingIds = computed(() => new Set(outbox.value.map((op) => op.id)))

  function persist() {
    if (userId === null) return
    void deviceStore.saveEats(userId, { eats: eats.value, outbox: outbox.value, lastSyncedAt: lastSyncedAt.value })
  }

  /** 로그인한 사용자의 기기 저장분을 불러온다. 사용자가 바뀌면 이전 사용자의 것은 화면에서 내린다. */
  function load(forUserId: number): Promise<void> {
    if (userId === forUserId) return ready
    userId = forUserId
    eats.value = []
    outbox.value = []
    lastSyncedAt.value = null
    syncError.value = null
    ready = deviceStore.loadEats<Op>(forUserId).then((saved) => {
      if (userId !== forUserId) return // 읽는 사이에 다른 계정으로 바뀌었다
      // 읽는 사이(아주 짧다)에 남긴 기록이 있으면 그것을 앞에 두고 합친다.
      const fresh = new Set(eats.value.map((e) => e.id))
      eats.value = [...eats.value, ...saved.eats.filter((e) => !fresh.has(e.id))]
      const top = saved.outbox.reduce((max, op) => Math.max(max, op.seq), 0)
      outbox.value = [...saved.outbox, ...outbox.value.map((op) => ({ ...op, seq: op.seq + top }))]
      lastSyncedAt.value = saved.lastSyncedAt
      nextSeq = outbox.value.reduce((max, op) => Math.max(max, op.seq), 0) + 1
    })
    return ready
  }

  function reset() {
    userId = null
    eats.value = []
    outbox.value = []
    lastSyncedAt.value = null
    syncError.value = null
  }

  // 같은 기록에 대한 이전 요청은 최신 것 하나로 줄인다. 지금 보내는 중인 것(맨 앞)은 건드리지 않는다.
  function enqueue(op: Omit<Extract<Op, { kind: 'put' }>, 'seq'> | Omit<Extract<Op, { kind: 'delete' }>, 'seq'>) {
    const inFlight = syncing.value ? outbox.value[0] : undefined
    outbox.value = [...outbox.value.filter((o) => o.id !== op.id || o === inFlight), { ...op, seq: nextSeq++ } as Op]
    persist()
    void sync()
  }

  /** 기록 저장(새로 만들기·수정·삭제 취소). place 는 서버가 같은 가게를 찾는 데 쓰는 값이다. */
  function save(eat: Eat, place: PlacePayload) {
    eats.value = [eat, ...eats.value.filter((e) => e.id !== eat.id)]
    enqueue({ id: eat.id, kind: 'put', payload: { groupId: eat.groupId, eatenAt: eat.eatenAt, rating: eat.rating, memo: eat.memo, menus: eat.menus, source: eat.source, place } })
  }

  /** 지운 기록을 돌려준다(실행 취소에 쓴다). */
  function remove(id: string): Eat | undefined {
    const removed = eats.value.find((e) => e.id === id)
    eats.value = eats.value.filter((e) => e.id !== id)
    enqueue({ id, kind: 'delete' })
    return removed
  }

  /** 이미 있는 장소에 대한 기록을 다시 저장할 때 보내는 장소 값. */
  const placeRef = (eat: Eat): PlacePayload => ({ id: eat.place.id, name: eat.place.name, type: eat.place.type })

  /** 장소 정보가 바뀌었을 때(지도에서 위치 지정) 그 장소의 모든 기록에 반영한다. */
  function updatePlace(place: Place) {
    eats.value = eats.value.map((e) => (e.place.id === place.id ? { ...e, place } : e))
    persist()
  }

  async function sync() {
    if (userId === null) return
    await ready // 기기에 남아 있던 보낼 것부터 읽고 나서 시작한다
    if (syncing.value) { again = true; return }
    syncing.value = true
    try {
      while (outbox.value.length) {
        const op = outbox.value[0]
        try {
          const saved = op.kind === 'put' ? await api.putEat(op.id, op.payload) : (await api.deleteEat(op.id), null)
          // 보내는 사이에 같은 기록을 또 고쳤으면 그쪽이 최신이므로 서버 응답으로 덮지 않는다.
          const newer = outbox.value.some((o) => o.id === op.id && o.seq !== op.seq)
          if (saved && !newer) eats.value = eats.value.map((e) => (e.id === saved.id ? saved : e))
        } catch (error) {
          if (!(error instanceof ApiRequestError) || error.retryable || error.status === 401) throw error
          // 서버가 내용을 거절했다(검증 실패 등). 다시 보내도 같으므로 버리고 알린다. 화면은 아래에서 서버 값으로 맞춘다.
          rejected.value = error.message
        }
        outbox.value = outbox.value.filter((o) => o.seq !== op.seq)
        persist()
      }
      // 그룹 목록도 같이 맞춘다(초대받아 들어온 사람, 바뀐 이름). 실패해도 기록 동기화는 계속한다.
      await useGroupsStore().refresh().catch(() => undefined)
      const server = await api.eats()
      // 받아 오는 사이에 생긴 변경은 기기 쪽이 최신이다.
      const pendingPut = new Set(outbox.value.filter((o) => o.kind === 'put').map((o) => o.id))
      const pending = pendingIds.value
      eats.value = [...eats.value.filter((e) => pendingPut.has(e.id)), ...server.filter((e) => !pending.has(e.id))]
      lastSyncedAt.value = Date.now()
      syncError.value = null
    } catch (error) {
      syncError.value = error instanceof Error ? error.message : '동기화에 실패했습니다.'
    } finally {
      syncing.value = false
      persist()
      if (again) { again = false; void sync() }
    }
  }

  return { eats, outbox, lastSyncedAt, syncing, syncError, rejected, firstLoading, pendingIds, load, reset, save, remove, placeRef, updatePlace, sync }
})
