<script setup lang="ts">
// 카드 기록 올리기. 그룹 탭의 그룹마다 있는 버튼으로 연다.
//  1) 안내: 기준 동네가 필요한 까닭, 개인정보, 암호 걸린 파일은 못 읽는다는 것 등.
//  2) 준비: 기준 동네 · 내역 파일 · 항목 정하기.
//     카드사마다 파일 모양이 달라, 파일을 올리면 어느 열이 날짜·가맹점·금액인지 그 자리에서 정한다(앱이 미리 짐작해 둔다).
//     한 번 정한 모양은 이 기기에 기억해 두고, 같은 모양의 파일을 올리면 그대로 쓴다.
//  3) 가게 찾기 → 4) 확인: 바로 넣을 것은 미리 체크, 애매한 것은 직접 고른다 → 고른 것만 그 그룹에 기록으로 넣는다.
// 올리자마자 넣지 않는 까닭: 같은 이름의 가게가 여러 곳이고, 식당이 아닌 결제가 섞여 있기 때문이다.
import { computed, ref, watch } from 'vue'
import { IonButton, IonContent, IonFooter, IonIcon, IonModal, IonSpinner } from '@ionic/vue'
import { checkbox, chevronDown, chevronUp, closeOutline, locateOutline, lockClosedOutline, radioButtonOff, radioButtonOn, squareOutline } from 'ionicons/icons'
import { sheetFile } from '@/lib/icons'
import { api } from '@/api'
import {
  cellText, findHeaderRow, guessColumns, matchFormat, planImport, readRows, uuidV5,
  type FormatColumns, type ImportItem, type StatementRow, type Table,
} from '@/lib/cardImport'
import { findVisited, placeFromCandidate, visitedPlaces } from '@/lib/places'
import { ImportLimitError, StatementError, beginUpload, readStatement, searchShops } from '@/services/cardImport'
import { currentPosition } from '@/services/location'
import { notifyInfo } from '@/services/recordSheet'
import { useAuthStore } from '@/stores/auth'
import { useEatsStore } from '@/stores/eats'
import { useFiltersStore } from '@/stores/filters'
import { useGroupsStore } from '@/stores/groups'
import { PLACE_TYPE_LABEL, type Candidate, type Eat, type Group, type Place } from '@/types'
import type { PlacePayload } from '@/api'

const props = defineProps<{ group: Group | null }>()
const emit = defineEmits<{ close: [] }>()

const auth = useAuthStore()
const store = useEatsStore()
const filters = useFiltersStore()
const groups = useGroupsStore()

type Step = 'guide' | 'setup' | 'working' | 'review'
const step = ref<Step>('guide')
const failure = ref<string | null>(null)
const busy = ref(false)

// ── 기준 동네 ──
const HOME_KEY = 'oem_import_home'
interface Home { name: string; lat: number; lng: number }
const readHome = (): Home | null => { try { return JSON.parse(localStorage.getItem(HOME_KEY) || 'null') } catch { return null } }
const home = ref<Home | null>(readHome())
const regionQuery = ref('')
const regions = ref<Home[]>([])
const regionBusy = ref(false)
function setHome(value: Home) {
  home.value = value
  regions.value = []
  regionQuery.value = ''
  localStorage.setItem(HOME_KEY, JSON.stringify(value))
}
async function useHere() {
  regionBusy.value = true
  failure.value = null
  const pos = await currentPosition()
  regionBusy.value = false
  if (pos) setHome({ name: '지금 있는 곳', ...pos })
  else failure.value = '지금 위치를 알 수 없어요. 동네 이름으로 찾아 주세요.'
}
async function findRegion() {
  const q = regionQuery.value.trim()
  if (!q) return
  regionBusy.value = true
  failure.value = null
  try {
    regions.value = (await api.importRegions(q)).regions
    if (!regions.value.length) failure.value = `“${q}”(으)로 찾은 동네가 없어요. 동 이름이나 역 이름으로 찾아 보세요.`
  } catch { failure.value = '동네를 찾지 못했어요. 인터넷 연결을 확인해 주세요.' }
  regionBusy.value = false
}

// ── 내역 파일과 항목(열) ──
const fileInput = ref<HTMLInputElement | null>(null)
const fileName = ref('')
const table = ref<Table | null>(null)
const headerRow = ref(-1)
const headers = computed(() => (table.value && headerRow.value >= 0 ? (table.value[headerRow.value] ?? []).map(cellText).filter(Boolean) : []))
const columns = ref<FormatColumns>({ dateHeader: '', timeHeader: '', merchantHeader: '', amountHeader: '' })
const columnsOk = computed(() => !!columns.value.dateHeader && !!columns.value.merchantHeader && columns.value.dateHeader !== columns.value.merchantHeader)
const rows = computed<StatementRow[]>(() => (table.value && headerRow.value >= 0 && columnsOk.value ? readRows(table.value, headerRow.value, columns.value) : []))
const dayText = (d: Date) => `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`
const timeText = (r: StatementRow) => (r.hasTime ? ` ${String(r.at.getHours()).padStart(2, '0')}:${String(r.at.getMinutes()).padStart(2, '0')}` : '')
const period = computed(() => {
  if (!rows.value.length) return ''
  const times = rows.value.map((r) => r.at.getTime())
  return `${dayText(new Date(Math.min(...times)))} ~ ${dayText(new Date(Math.max(...times)))}`
})

// 정한 항목은 이 기기에 기억한다(최근 10가지 모양). 같은 열 제목이 있는 파일을 올리면 그대로 쓴다.
const COLUMNS_KEY = 'oem_import_columns'
const savedColumns = (): FormatColumns[] => { try { const v = JSON.parse(localStorage.getItem(COLUMNS_KEY) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
function rememberColumns() {
  const mine = { ...columns.value }
  const same = (f: FormatColumns) => f.dateHeader === mine.dateHeader && f.timeHeader === mine.timeHeader && f.merchantHeader === mine.merchantHeader && f.amountHeader === mine.amountHeader
  localStorage.setItem(COLUMNS_KEY, JSON.stringify([mine, ...savedColumns().filter((f) => !same(f))].slice(0, 10)))
}

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // 같은 파일을 다시 골라도 반응하게
  if (!file) return
  failure.value = null
  busy.value = true
  try {
    const read = await readStatement(file)
    const at = findHeaderRow(read)
    if (at < 0) {
      table.value = null
      fileName.value = ''
      failure.value = '이 파일에서 내역의 제목 줄(이용일자, 가맹점명 같은 줄)을 찾지 못했어요. 카드사에서 받은 이용내역 파일인지 확인해 주세요.'
    } else {
      table.value = read
      headerRow.value = at
      fileName.value = file.name
      // 전에 정한 모양이 이 파일에 맞으면 그대로, 아니면 열 제목을 보고 짐작한다.
      const known = matchFormat([read[at]], savedColumns())
      columns.value = known ? { ...known.format } : guessColumns(headers.value)
    }
  } catch (error) {
    table.value = null
    fileName.value = ''
    const reason = error instanceof StatementError ? error.reason : 'unreadable'
    failure.value = reason === 'password'
      ? '암호가 걸린 파일이라 읽을 수 없어요. 엑셀에서 열어 암호 없이 “다른 이름으로 저장”한 파일을 올려 주세요.'
      : reason === 'empty' ? '파일에 내용이 없어요.' : '읽을 수 없는 파일이에요. 엑셀(.xlsx, .xls)이나 CSV 파일을 올려 주세요.'
  }
  busy.value = false
}

// ── 가게 찾기와 확인 ──
interface Entry {
  key: string
  name: string // 내역에 찍힌 이름
  rows: { item: ImportItem; id: string }[]
  verdict: 'ready' | 'check'
  why: string
  place: Candidate
  candidates: Candidate[]
  checked: boolean
  open: boolean
}
const progress = ref({ done: 0, total: 0 })
const entries = ref<Entry[]>([])
const skipped = ref<{ why: string; count: number; names: string[] }[]>([])
const already = ref(0)
const showSkipped = ref(false)
const canStart = computed(() => !!home.value && rows.value.length > 0 && !busy.value)

async function start() {
  if (!canStart.value || !home.value) return
  rememberColumns()
  beginUpload()
  step.value = 'working'
  failure.value = null
  progress.value = { done: 0, total: 0 }
  try {
    const items = await planImport(rows.value, home.value, searchShops, (done, total) => { progress.value = { done, total } })
    const ids = await Promise.all(items.map((it) => uuidV5(it.key)))
    const have = new Set(store.eats.map((e) => e.id))
    const byKey = new Map<string, Entry>()
    const skips = new Map<string, { why: string; count: number; names: Set<string> }>()
    already.value = 0
    items.forEach((item, i) => {
      const d = item.decision
      if (d.verdict === 'skip' || !d.place) {
        const s = skips.get(d.why) ?? { why: d.why, count: 0, names: new Set<string>() }
        s.count += 1
        s.names.add(item.row.name)
        skips.set(d.why, s)
        return
      }
      if (have.has(ids[i])) { already.value += 1; return }
      const key = `${item.row.name}|${d.place.kakaoPlaceId}|${d.verdict}`
      const entry = byKey.get(key) ?? { key, name: item.row.name, rows: [], verdict: d.verdict, why: d.why, place: d.place, candidates: d.candidates, checked: d.verdict === 'ready', open: false }
      entry.rows.push({ item, id: ids[i] })
      byKey.set(key, entry)
    })
    entries.value = [...byKey.values()].sort((a, b) => b.rows.length - a.rows.length)
    skipped.value = [...skips.values()].map((s) => ({ why: s.why, count: s.count, names: [...s.names] })).sort((a, b) => b.count - a.count)
    showSkipped.value = false
    step.value = 'review'
  } catch (error) {
    console.warn('[import] plan', error)
    failure.value = error instanceof ImportLimitError ? error.message : '가게를 찾는 중에 문제가 생겼어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'
    step.value = 'setup'
  }
}

const ready = computed(() => entries.value.filter((e) => e.verdict === 'ready'))
const toCheck = computed(() => entries.value.filter((e) => e.verdict === 'check'))
const skippedCount = computed(() => skipped.value.reduce((n, s) => n + s.count, 0))
const chosenCount = computed(() => entries.value.filter((e) => e.checked).reduce((n, e) => n + e.rows.length, 0))
const datesText = (e: Entry) => {
  const times = e.rows.map((r) => r.item.row.at.getTime())
  const first = new Date(Math.min(...times)), last = new Date(Math.max(...times))
  return e.rows.length === 1 ? dayText(first) : `${e.rows.length}번 · ${dayText(first)} ~ ${dayText(last)}`
}
const sameName = (a: string, b: string) => a.replace(/\s/g, '') === b.replace(/\s/g, '')
function choose(entry: Entry, candidate: Candidate) {
  entry.place = candidate
  entry.checked = true
}

function register() {
  const group = props.group
  if (!group || !chosenCount.value) return
  const visited = visitedPlaces(store.eats)
  const made = new Map<string, { place: Place; payload: PlacePayload }>()
  let count = 0
  for (const entry of entries.value.filter((e) => e.checked)) {
    const id = entry.place.kakaoPlaceId ?? entry.place.name
    if (!made.has(id)) {
      const known = findVisited(entry.place, visited)
      // 이미 가 본 곳이면 그 장소를 그대로 쓰고, 처음인 곳은 가게의 위치로 장소를 만든다(같은 가게는 한 번만).
      made.set(id, known ? { place: known, payload: { id: known.id, name: known.name, type: known.type } } : placeFromCandidate(entry.place, entry.place.name, null))
    }
    const { place, payload } = made.get(id)!
    for (const { item, id: eatId } of entry.rows) {
      const eat: Eat = {
        id: eatId, groupId: group.id, userId: auth.user?.id ?? 0, userName: auth.user?.name ?? null, place,
        eatenAt: item.row.at.toISOString(), rating: null, memo: null, menus: [], source: 'manual',
      }
      store.save(eat, payload)
      count += 1
    }
  }
  groups.use(group.id)
  filters.scope = group.id
  void notifyInfo(`${count}건을 “${group.name}”에 넣었어요. 메뉴와 별점은 기록 탭에서 채울 수 있어요.`)
  emit('close')
}

// 열 때마다 처음부터. 고른 동네는 다음에도 남는다.
watch(() => props.group, (group) => {
  if (!group) return
  step.value = 'guide'
  failure.value = null
  busy.value = false
  table.value = null
  fileName.value = ''
  entries.value = []
  regions.value = []
})
</script>

<template>
  <ion-modal :is-open="!!group" class="card-import" @did-dismiss="emit('close')">
    <div class="import-head">
      <div class="grow">
        <h2>카드 기록 올리기</h2>
        <p class="muted">{{ group?.name }} 그룹에 넣어요</p>
      </div>
      <button class="plain-button icon-button" aria-label="닫기" @click="emit('close')"><ion-icon :icon="closeOutline" /></button>
    </div>

    <ion-content>
      <div class="import-body">
        <p v-if="failure" class="failure" role="alert">{{ failure }}</p>

        <!-- 1) 안내 -->
        <template v-if="step === 'guide'">
          <p class="lead">카드사에서 내려받은 이용내역 파일에서 식당·카페·편의점을 찾아 기록으로 넣어요.</p>
          <p class="formats"><img class="sheet-icon" :src="sheetFile" alt="" /><span><strong>엑셀 파일만 올릴 수 있어요</strong>엑셀(.xlsx, .xls)과 CSV 파일을 읽어요. PDF·사진·한글(HWP) 파일은 읽지 못해요. 카드사 앱이나 홈페이지의 이용내역에서 “엑셀로 내려받기”를 골라 주세요.</span></p>
          <ul class="guide">
            <li><strong>기준 동네가 필요해요</strong>같은 이름의 가게가 전국에 여러 곳이라, 주로 다니는 동네 근처에서 먼저 찾아요. 여행 가서 쓴 날은 그날의 다른 결제를 보고 여행지 근처에서 찾아요.</li>
            <li><strong>파일은 이 폰 안에서만 읽어요</strong>서버에는 가게 이름과 기준 동네 위치만 보내 가게를 찾아요. 금액·카드번호·승인번호는 보내지도, 저장하지도 않아요.</li>
            <li><strong>암호가 걸린 파일은 읽지 못해요</strong>카드사 파일에 암호가 있으면 엑셀에서 열어 암호 없이 “다른 이름으로 저장”한 파일을 올려 주세요.</li>
            <li><strong>올린다고 바로 들어가지 않아요</strong>찾은 가게를 보여 드리고, 고른 것만 넣어요. 같은 이름이 여러 곳이면 어느 곳인지 직접 골라요.</li>
            <li><strong>카드사마다 파일 모양이 달라요</strong>파일을 올리면 어느 열이 날짜·가게 이름·금액인지 그 자리에서 정해요. 앱이 미리 골라 두니 맞는지만 보면 돼요. 한 번 정하면 같은 모양의 파일은 다음부터 그대로 읽어요.</li>
            <li><strong>넣지 않는 것</strong>배달 앱 결제, 취소·입금, 주차·쇼핑처럼 식당이 아닌 결제, 가게를 찾지 못한 내역.</li>
            <li><strong>메뉴와 별점은 비어 있어요</strong>날짜와 가게만 들어가요. 나중에 기록 탭에서 채울 수 있어요. 시각이 없는 파일은 낮 12시로 넣어요.</li>
            <li><strong>같은 파일을 다시 올려도 돼요</strong>이미 넣은 내역은 두 번 들어가지 않아요.</li>
            <li><strong>하루에 5번까지 올릴 수 있어요</strong>가게 찾기는 하루에 1,500곳까지예요. 넘으면 다음 날 다시 올려 주세요.</li>
          </ul>
        </template>

        <!-- 2) 준비 -->
        <template v-else-if="step === 'setup'">
          <section class="field">
            <h3>① 기준 동네</h3>
            <p v-if="home" class="picked"><ion-icon :icon="locateOutline" aria-hidden="true" />{{ home.name }}</p>
            <p v-else class="muted">주로 다니는 동네를 정해 주세요. 그 근처 20km 안에서 먼저 찾아요.</p>
            <div class="row">
              <input v-model="regionQuery" class="input" maxlength="40" placeholder="예: 성산동, 망원역" enterkeyhint="search" aria-label="동네 이름" @keydown.enter.prevent="findRegion" />
              <ion-button fill="outline" :disabled="!regionQuery.trim() || regionBusy" @click="findRegion">찾기</ion-button>
            </div>
            <button class="plain-button link" :disabled="regionBusy" @click="useHere">지금 있는 곳으로 정하기</button>
            <ul v-if="regions.length" class="regions">
              <li v-for="r in regions" :key="`${r.lat},${r.lng}`"><button class="plain-button region" @click="setHome(r)">{{ r.name }}</button></li>
            </ul>
          </section>

          <section class="field">
            <h3>② 내역 파일</h3>
            <ion-button expand="block" fill="outline" :disabled="busy" @click="fileInput?.click()">
              <ion-spinner v-if="busy" slot="start" name="crescent" /><img v-else slot="start" class="sheet-icon" :src="sheetFile" alt="" />
              {{ fileName ? '다른 엑셀 파일 고르기' : '엑셀 파일 고르기' }}
            </ion-button>
            <p class="muted">엑셀(.xlsx, .xls)·CSV 파일만 돼요. 암호가 걸린 파일은 읽지 못해요.</p>
            <p v-if="fileName" class="picked file">{{ fileName }}</p>
          </section>

          <!-- 파일을 올리면 그 자리에서 어느 열이 무엇인지 정한다. 앱이 미리 골라 둔다. -->
          <section v-if="table" class="field">
            <h3>③ 항목 정하기</h3>
            <p class="muted">파일의 어느 열이 무엇인지 골라 주세요. 미리 골라 둔 것이 맞으면 그대로 두면 돼요.</p>
            <label class="pick">
              <span>날짜</span>
              <select v-model="columns.dateHeader" class="input" aria-label="날짜가 있는 열"><option value="">고르기</option><option v-for="h in headers" :key="h" :value="h">{{ h }}</option></select>
            </label>
            <label class="pick">
              <span>시각</span>
              <select v-model="columns.timeHeader" class="input" aria-label="시각이 있는 열"><option value="">없음 · 날짜 열에 함께 있음</option><option v-for="h in headers" :key="h" :value="h">{{ h }}</option></select>
            </label>
            <label class="pick">
              <span>가게 이름</span>
              <select v-model="columns.merchantHeader" class="input" aria-label="가게 이름(가맹점)이 있는 열"><option value="">고르기</option><option v-for="h in headers" :key="h" :value="h">{{ h }}</option></select>
            </label>
            <label class="pick">
              <span>금액</span>
              <select v-model="columns.amountHeader" class="input" aria-label="금액이 있는 열"><option value="">없음</option><option v-for="h in headers" :key="h" :value="h">{{ h }}</option></select>
            </label>
            <p class="safe"><ion-icon :icon="lockClosedOutline" aria-hidden="true" /><span><strong>금액은 저장하지 않아요</strong>이 폰 안에서 취소·입금을 가려내고 같은 내역이 두 번 들어가지 않게 하는 데만 써요. 서버로 보내지 않아요.</span></p>
            <p v-if="!rows.length" class="muted">{{ columnsOk ? '고른 열에서 내역을 한 줄도 읽지 못했어요. 열을 다시 골라 주세요.' : '날짜와 가게 이름 열을 골라 주세요.' }}</p>
            <template v-else>
              <h3 class="sub">이렇게 읽혀요 <span class="muted">모두 {{ rows.length }}건 · {{ period }}</span></h3>
              <ul class="preview">
                <li v-for="(r, i) in rows.slice(0, 4)" :key="i">{{ dayText(r.at) }}{{ timeText(r) }} · {{ r.name }}</li>
              </ul>
            </template>
          </section>
        </template>

        <!-- 3) 찾는 중 -->
        <div v-else-if="step === 'working'" class="working" aria-live="polite">
          <ion-spinner name="crescent" />
          <p>가게를 찾는 중이에요</p>
          <p class="muted">{{ progress.total ? `${progress.done} / ${progress.total}곳` : '준비 중…' }}</p>
          <p class="muted">내역이 많으면 1~2분 걸릴 수 있어요. 화면을 닫지 말아 주세요.</p>
        </div>

        <!-- 4) 확인 -->
        <template v-else>
          <p class="lead">넣을 것을 골라 주세요. 체크한 것만 넣어요.</p>
          <p class="muted">읽은 내역 {{ rows.length }}건 · 바로 넣을 수 있음 {{ ready.reduce((n, e) => n + e.rows.length, 0) }}건 · 확인 필요 {{ toCheck.reduce((n, e) => n + e.rows.length, 0) }}건 · 넣지 않음 {{ skippedCount }}건<template v-if="already"> · 이미 넣음 {{ already }}건</template></p>

          <template v-for="section in [{ title: '바로 넣을 수 있어요', note: '가게가 한 곳으로 정해졌어요. 아닌 것은 체크를 풀어 주세요.', list: ready }, { title: '확인이 필요해요', note: '맞는 가게인지 보고 체크해 주세요.', list: toCheck }]" :key="section.title">
            <template v-if="section.list.length">
              <h3 class="group-title">{{ section.title }} <span class="muted">{{ section.list.length }}곳</span></h3>
              <p class="muted">{{ section.note }}</p>
              <ul class="entries">
                <li v-for="entry in section.list" :key="entry.key" class="card entry">
                  <button class="plain-button entry-main" :aria-pressed="entry.checked" @click="entry.checked = !entry.checked">
                    <ion-icon :icon="entry.checked ? checkbox : squareOutline" class="check" :class="{ on: entry.checked }" aria-hidden="true" />
                    <span class="grow">
                      <strong class="entry-name">{{ entry.place.name }}</strong>
                      <span v-if="!sameName(entry.name, entry.place.name)" class="muted">내역에는 “{{ entry.name }}”</span>
                      <span class="muted">{{ PLACE_TYPE_LABEL[entry.place.type] }} · {{ datesText(entry) }}</span>
                      <span v-if="entry.place.address" class="muted">{{ entry.place.address }}</span>
                      <span v-if="entry.verdict === 'check'" class="why">{{ entry.why }}</span>
                    </span>
                  </button>
                  <template v-if="entry.candidates.length > 1">
                    <button class="plain-button link more" :aria-expanded="entry.open" @click="entry.open = !entry.open">
                      다른 후보 {{ entry.candidates.length - 1 }}곳 <ion-icon :icon="entry.open ? chevronUp : chevronDown" aria-hidden="true" />
                    </button>
                    <ul v-if="entry.open" class="candidates">
                      <li v-for="c in entry.candidates" :key="c.kakaoPlaceId">
                        <button class="plain-button candidate" :aria-pressed="c.kakaoPlaceId === entry.place.kakaoPlaceId" @click="choose(entry, c)">
                          <ion-icon :icon="c.kakaoPlaceId === entry.place.kakaoPlaceId ? radioButtonOn : radioButtonOff" class="check" :class="{ on: c.kakaoPlaceId === entry.place.kakaoPlaceId }" aria-hidden="true" />
                          <span class="grow"><strong>{{ c.name }}</strong><span class="muted">{{ c.address }}</span></span>
                        </button>
                      </li>
                    </ul>
                  </template>
                  <a v-if="entry.place.placeUrl" class="link map" :href="entry.place.placeUrl" target="_blank" rel="noopener">카카오맵에서 확인</a>
                </li>
              </ul>
            </template>
          </template>

          <p v-if="!entries.length" class="empty card">넣을 수 있는 내역이 없어요.<template v-if="already"> 이미 넣은 내역 {{ already }}건은 뺐어요.</template></p>

          <template v-if="skipped.length">
            <button class="plain-button link group-title" :aria-expanded="showSkipped" @click="showSkipped = !showSkipped">
              넣지 않는 내역 {{ skippedCount }}건 <ion-icon :icon="showSkipped ? chevronUp : chevronDown" aria-hidden="true" />
            </button>
            <ul v-if="showSkipped" class="skipped">
              <li v-for="s in skipped" :key="s.why"><strong>{{ s.why }}</strong> {{ s.count }}건<span class="muted">{{ s.names.slice(0, 12).join(', ') }}{{ s.names.length > 12 ? ' …' : '' }}</span></li>
            </ul>
          </template>
        </template>
      </div>
      <input ref="fileInput" type="file" hidden accept=".xlsx,.xls,.csv,.txt,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" @change="onFile" />
    </ion-content>

    <ion-footer v-if="step !== 'working'" class="import-foot" data-toast-anchor>
      <ion-button v-if="step === 'guide'" expand="block" size="large" @click="step = 'setup'">확인했어요</ion-button>
      <template v-else-if="step === 'setup'">
        <ion-button expand="block" size="large" :disabled="!canStart" @click="start">가게 찾기</ion-button>
        <p v-if="!canStart" class="muted hint">{{ !home ? '기준 동네를 정해 주세요.' : !table ? '엑셀 파일을 골라 주세요.' : '날짜와 가게 이름 열을 골라 주세요.' }}</p>
      </template>
      <div v-else class="two">
        <ion-button fill="outline" size="large" @click="step = 'setup'">뒤로</ion-button>
        <ion-button size="large" :disabled="!chosenCount" @click="register">{{ chosenCount }}건 넣기</ion-button>
      </div>
    </ion-footer>
  </ion-modal>
</template>

<style scoped>
.import-head { display: flex; align-items: flex-start; gap: 8px; padding: calc(14px + env(safe-area-inset-top)) 12px 8px 16px; }
.import-head h2 { font-size: 20px; font-weight: 800; margin: 0; }
.import-head p { margin: 2px 0 0; }
.grow { flex: 1; min-width: 0; display: grid; gap: 2px; }
.icon-button { flex: none; width: 44px; height: 44px; display: grid; place-items: center; font-size: 26px; border-radius: 22px; }
.import-body { max-width: 640px; margin: 0 auto; padding: 4px 16px 24px; display: grid; gap: 12px; }
.lead { font-size: 16px; line-height: 1.5; margin: 0; }
.failure { margin: 0; padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, var(--ion-color-danger) 12%, transparent); color: var(--ion-color-danger); font-size: 15px; line-height: 1.45; }
.guide { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
.guide li { padding: 12px 14px; border-radius: 12px; background: var(--app-card); border: 1px solid var(--app-border); font-size: 15px; line-height: 1.5; }
.guide strong { display: block; margin-bottom: 2px; }
.field { display: grid; gap: 8px; }
.field h3, .group-title { font-size: 16px; font-weight: 700; margin: 6px 0 0; }
.field h3 .muted { font-weight: 400; margin-left: 4px; }
.input { width: 100%; min-height: 48px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--app-border); background: var(--app-card); color: inherit; font: inherit; font-size: 16px; }
.row { display: flex; gap: 8px; align-items: center; }
.row .input { flex: 1; min-width: 0; }
.formats { display: flex; gap: 10px; align-items: flex-start; margin: 0; padding: 12px 14px; border-radius: 12px; background: rgba(29, 112, 68, 0.1); border: 1px solid rgba(29, 112, 68, 0.35); font-size: 14px; line-height: 1.5; }
.formats .sheet-icon { flex: none; margin-top: 2px; width: 26px; height: 26px; }
ion-button .sheet-icon { width: 22px; height: 22px; margin-inline-end: 6px; }
.formats strong { display: block; font-size: 15px; }
.safe { display: flex; gap: 10px; align-items: flex-start; margin: 0; padding: 12px 14px; border-radius: 12px; background: rgba(var(--ion-color-primary-rgb), 0.1); border: 1px solid rgba(var(--ion-color-primary-rgb), 0.35); font-size: 14px; line-height: 1.5; }
.safe ion-icon { flex: none; margin-top: 2px; font-size: 20px; color: var(--ion-color-primary); }
.safe strong { display: block; font-size: 15px; color: var(--ion-color-primary); }
.pick { display: grid; grid-template-columns: 76px minmax(0, 1fr); align-items: center; gap: 8px; font-size: 15px; font-weight: 700; }
.field h3.sub { margin-top: 10px; }
.link { min-height: 44px; display: inline-flex; align-items: center; gap: 4px; color: var(--ion-color-primary); font-size: 15px; font-weight: 700; text-decoration: none; justify-self: start; }
.picked { display: flex; align-items: center; gap: 6px; margin: 0; font-size: 16px; font-weight: 700; }
.picked.file { font-weight: 500; word-break: break-all; }
.regions, .preview, .entries, .candidates, .skipped { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
.region { width: 100%; min-height: 48px; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--app-border); background: var(--app-card); font-size: 15px; }
.preview li { font-size: 15px; }
.working { display: grid; justify-items: center; gap: 8px; padding: 80px 0; text-align: center; }
.working ion-spinner { width: 40px; height: 40px; }
.working p { margin: 0; }
.entries { grid-template-columns: minmax(0, 1fr); gap: 8px; }
.entry { padding: 4px 12px 8px; display: grid; gap: 2px; }
.entry-main, .candidate { display: flex; align-items: flex-start; gap: 10px; width: 100%; min-height: 52px; padding: 8px 0; }
.entry-name { font-size: 16px; }
.check { flex: none; font-size: 26px; color: var(--app-muted); margin-top: 1px; }
.check.on { color: var(--ion-color-primary); }
.why { font-size: 14px; color: var(--app-accent-text); }
.more, .map { margin-left: 36px; font-size: 14px; min-height: 40px; }
.candidates { margin-left: 26px; }
.candidate { min-height: 48px; }
.skipped li { font-size: 15px; line-height: 1.5; }
.skipped .muted { display: block; }
.empty { text-align: center; padding: 28px 16px; margin: 0; }
.import-foot { padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); background: var(--ion-background-color); border-top: 1px solid var(--app-border); }
.two { display: grid; grid-template-columns: 1fr 2fr; gap: 8px; }
.hint { text-align: center; margin: 4px 0 0; }
</style>
