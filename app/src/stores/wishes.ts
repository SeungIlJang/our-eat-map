// 먹자 목록(담에먹자·시즌먹자) 저장소. 기록 저장소(stores/eats.ts)와 같은 방식이다:
// 기기에 먼저 반영해 화면이 바로 바뀌고, 서버로는 뒤에서 보낸다. 오프라인에서 올려도 연결되면 올라간다.
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { api, type WishPayload } from '@/api'
import { ApiRequestError } from '@/api/client'
import type { Wish } from '@/types'
import { deviceStore } from '@/services/deviceStore'

type Op = { seq: number; id: string } & ({ kind: 'put'; payload: WishPayload } | { kind: 'delete' })

const payloadOf = (w: Wish): WishPayload => ({ groupId: w.groupId, kind: w.kind, title: w.title, placeName: w.placeName, lat: w.lat ?? null, lng: w.lng ?? null, memo: w.memo, months: w.months, doneAt: w.doneAt })

export const useWishesStore = defineStore('wishes', () => {
  const wishes = ref<Wish[]>([])
  const outbox = ref<Op[]>([])
  const syncing = ref(false)
  const synced = ref(false) // 서버에서 한 번이라도 받아 왔는지
  const syncError = ref<string | null>(null)
  const rejected = ref<string | null>(null) // 서버가 받아 주지 않아 버린 것의 사유(화면에서 한 번 알린다)
  let userId: number | null = null
  let nextSeq = 1
  let again = false
  let ready: Promise<void> = Promise.resolve()

  const firstLoading = computed(() => syncing.value && !synced.value && wishes.value.length === 0)
  const pendingIds = computed(() => new Set(outbox.value.map((op) => op.id)))

  function persist() {
    if (userId === null) return
    void deviceStore.saveWishes(userId, { wishes: wishes.value, outbox: outbox.value })
  }

  function load(forUserId: number): Promise<void> {
    if (userId === forUserId) return ready
    userId = forUserId
    wishes.value = []
    outbox.value = []
    synced.value = false
    syncError.value = null
    ready = deviceStore.loadWishes<Op>(forUserId).then((saved) => {
      if (userId !== forUserId) return
      const fresh = new Set(wishes.value.map((w) => w.id))
      wishes.value = [...wishes.value, ...saved.wishes.filter((w) => !fresh.has(w.id))]
      const top = saved.outbox.reduce((max, op) => Math.max(max, op.seq), 0)
      outbox.value = [...saved.outbox, ...outbox.value.map((op) => ({ ...op, seq: op.seq + top }))]
      nextSeq = outbox.value.reduce((max, op) => Math.max(max, op.seq), 0) + 1
    })
    return ready
  }

  function reset() {
    userId = null
    wishes.value = []
    outbox.value = []
    synced.value = false
    syncError.value = null
  }

  // 같은 항목에 대한 이전 요청은 최신 것 하나로 줄인다. 지금 보내는 중인 것(맨 앞)은 건드리지 않는다.
  function enqueue(op: { id: string; kind: 'put'; payload: WishPayload } | { id: string; kind: 'delete' }) {
    const inFlight = syncing.value ? outbox.value[0] : undefined
    outbox.value = [...outbox.value.filter((o) => o.id !== op.id || o === inFlight), { ...op, seq: nextSeq++ } as Op]
    persist()
    void sync()
  }

  /** 올리기·고치기·먹음 표시·삭제 취소. */
  function save(wish: Wish) {
    const exists = wishes.value.some((w) => w.id === wish.id)
    wishes.value = exists ? wishes.value.map((w) => (w.id === wish.id ? wish : w)) : [wish, ...wishes.value]
    enqueue({ id: wish.id, kind: 'put', payload: payloadOf(wish) })
  }

  /** 지운 것을 돌려준다(실행 취소에 쓴다). */
  function remove(id: string): Wish | undefined {
    const removed = wishes.value.find((w) => w.id === id)
    wishes.value = wishes.value.filter((w) => w.id !== id)
    enqueue({ id, kind: 'delete' })
    return removed
  }

  async function sync() {
    if (userId === null) return
    await ready
    if (syncing.value) { again = true; return }
    syncing.value = true
    try {
      while (outbox.value.length) {
        const op = outbox.value[0]
        try {
          const saved = op.kind === 'put' ? await api.putWish(op.id, op.payload) : (await api.deleteWish(op.id), null)
          const newer = outbox.value.some((o) => o.id === op.id && o.seq !== op.seq)
          if (saved && !newer) wishes.value = wishes.value.map((w) => (w.id === saved.id ? saved : w))
        } catch (error) {
          if (!(error instanceof ApiRequestError) || error.retryable || error.status === 401) throw error
          rejected.value = error.message // 다시 보내도 같으므로 버리고 알린다. 화면은 아래에서 서버 값으로 맞춘다.
        }
        outbox.value = outbox.value.filter((o) => o.seq !== op.seq)
        persist()
      }
      const server = await api.wishes()
      // 받아 오는 사이에 생긴 변경은 기기 쪽이 최신이다.
      const pendingPut = new Set(outbox.value.filter((o) => o.kind === 'put').map((o) => o.id))
      const pending = pendingIds.value
      wishes.value = [...wishes.value.filter((w) => pendingPut.has(w.id)), ...server.filter((w) => !pending.has(w.id))]
      synced.value = true
      syncError.value = null
    } catch (error) {
      syncError.value = error instanceof Error ? error.message : '동기화에 실패했습니다.'
    } finally {
      syncing.value = false
      persist()
      if (again) { again = false; void sync() }
    }
  }

  return { wishes, outbox, syncing, syncError, rejected, firstLoading, pendingIds, load, reset, save, remove, sync }
})
