<script setup lang="ts">
// 카드 기록 올리기. 그룹 탭의 그룹마다 있는 버튼으로 연다.
//  1) 안내: 기준 동네가 필요한 까닭, 개인정보, 암호 걸린 파일은 못 읽는다는 것 등.
//  2) 준비: 카드사(등록된 포맷) · 기준 동네 · 내역 파일.
//     카드사가 목록에 없으면 내 파일로 포맷(어느 열이 날짜·가맹점·금액인지)을 등록한다. 등록하면 모든 사용자의 목록에 나온다.
//  3) 가게 찾기 → 4) 확인: 바로 넣을 것은 미리 체크, 애매한 것은 직접 고른다 → 고른 것만 그 그룹에 기록으로 넣는다.
// 올리자마자 넣지 않는 까닭: 같은 이름의 가게가 여러 곳이고, 식당이 아닌 결제가 섞여 있기 때문이다.
import { computed, ref, watch } from 'vue'
import { IonButton, IonContent, IonFooter, IonIcon, IonModal, IonSpinner } from '@ionic/vue'
import { checkbox, chevronDown, chevronUp, closeOutline, documentTextOutline, locateOutline, radioButtonOff, radioButtonOn, squareOutline } from 'ionicons/icons'
import { api } from '@/api'
import {
  cellText, findHeaderRow, guessColumns, matchFormat, planImport, readRows, uuidV5,
  type CardFormat, type FormatColumns, type ImportItem, type StatementRow, type Table,
} from '@/lib/cardImport'
import { findVisited, placeFromCandidate, visitedPlaces } from '@/lib/places'
import { StatementError, readStatement, searchShops } from '@/services/cardImport'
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

type Step = 'guide' | 'setup' | 'format' | 'working' | 'review'
const step = ref<Step>('guide')
const failure = ref<string | null>(null)
const busy = ref(false)

// ── 카드사(포맷) ──
const formats = ref<CardFormat[]>([])
const formatsLoaded = ref(false)
const company = ref('')
const companies = computed(() => [...new Set(formats.value.map((f) => f.name))])
const myFormat = computed(() => formats.value.find((f) => f.name === company.value && f.mine) ?? null)

async function loadFormats() {
  try { formats.value = (await api.importFormats()).formats } catch { failure.value = '카드사 목록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.' }
  formatsLoaded.value = true
}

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

// ── 내역 파일 ──
const fileInput = ref<HTMLInputElement | null>(null)
const fileName = ref('')
const table = ref<Table | null>(null)
const rows = ref<StatementRow[]>([])
const fileNote = ref('')
const dayText = (d: Date) => `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`
const period = computed(() => {
  if (!rows.value.length) return ''
  const times = rows.value.map((r) => r.at.getTime())
  return `${dayText(new Date(Math.min(...times)))} ~ ${dayText(new Date(Math.max(...times)))}`
})

/** 고른 카드사의 포맷을 먼저 맞춰 보고, 안 맞으면 등록된 다른 카드사의 포맷도 맞춰 본다. */
function applyFormats() {
  rows.value = []
  fileNote.value = ''
  if (!table.value) return false
  const own = formats.value.filter((f) => f.name === company.value)
  const hit = matchFormat(table.value, own) ?? matchFormat(table.value, formats.value)
  if (!hit) return false
  if (hit.format.name !== company.value) {
    fileNote.value = company.value ? `이 파일은 “${hit.format.name}” 모양이라 카드사를 바꿨어요.` : ''
    company.value = hit.format.name
  }
  rows.value = readRows(table.value, hit.headerRow, hit.format)
  return true
}

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // 같은 파일을 다시 골라도 반응하게
  if (!file) return
  failure.value = null
  busy.value = true
  try {
    table.value = await readStatement(file)
    fileName.value = file.name
    if (applyFormats()) {
      if (!rows.value.length) failure.value = '이 파일에서 내역을 한 줄도 읽지 못했어요. 다른 파일인지 확인해 주세요.'
    } else {
      startFormat() // 등록된 포맷과 맞지 않는다 → 이 파일로 새 포맷을 등록한다
    }
  } catch (error) {
    table.value = null
    rows.value = []
    fileName.value = ''
    const reason = error instanceof StatementError ? error.reason : 'unreadable'
    failure.value = reason === 'password'
      ? '암호가 걸린 파일이라 읽을 수 없어요. 엑셀에서 열어 암호 없이 “다른 이름으로 저장”한 파일을 올려 주세요.'
      : reason === 'empty' ? '파일에 내용이 없어요.' : '읽을 수 없는 파일이에요. 엑셀(.xlsx, .xls)이나 CSV 파일을 올려 주세요.'
  }
  busy.value = false
}

// ── 포맷 등록 ──
const headerRow = ref(-1)
const headers = computed(() => (table.value && headerRow.value >= 0 ? (table.value[headerRow.value] ?? []).map(cellText).filter(Boolean) : []))
const draft = ref<FormatColumns & { name: string }>({ name: '', dateHeader: '', timeHeader: '', merchantHeader: '', amountHeader: '' })
const draftRows = computed(() => (table.value && headerRow.value >= 0 && draft.value.dateHeader && draft.value.merchantHeader ? readRows(table.value, headerRow.value, draft.value) : []))
const timeText = (r: StatementRow) => (r.hasTime ? ` ${String(r.at.getHours()).padStart(2, '0')}:${String(r.at.getMinutes()).padStart(2, '0')}` : '')

function startFormat() {
  failure.value = null
  if (!table.value) { fileInput.value?.click(); return }
  headerRow.value = findHeaderRow(table.value)
  if (headerRow.value < 0) {
    failure.value = '이 파일에서 내역의 제목 줄(이용일자, 가맹점명 같은 줄)을 찾지 못했어요. 카드사에서 받은 이용내역 파일인지 확인해 주세요.'
    return
  }
  draft.value = { name: companies.value.includes(company.value) ? '' : company.value, ...guessColumns(headers.value) }
  step.value = 'format'
}
const canSaveFormat = computed(() => !!draft.value.name.trim() && !!draft.value.dateHeader && !!draft.value.merchantHeader && draft.value.dateHeader !== draft.value.merchantHeader && draftRows.value.length > 0)
async function saveFormat() {
  if (!canSaveFormat.value) return
  busy.value = true
  failure.value = null
  try {
    const saved = await api.addImportFormat({ ...draft.value, name: draft.value.name.trim() })
    formats.value = saved.formats
    company.value = saved.format.name
    applyFormats()
    step.value = 'setup'
    void notifyInfo(`“${saved.format.name}” 포맷을 등록했어요. 이제 다른 사람의 목록에도 나와요.`)
  } catch (error) { failure.value = error instanceof Error ? error.message : '포맷을 등록하지 못했어요.' }
  busy.value = false
}
async function removeFormat() {
  if (!myFormat.value) return
  busy.value = true
  try {
    formats.value = (await api.removeImportFormat(myFormat.value.id)).formats
    if (!companies.value.includes(company.value)) company.value = ''
    applyFormats()
  } catch { failure.value = '포맷을 지우지 못했어요.' }
  busy.value = false
}
function pickCompany(name: string) {
  company.value = name
  failure.value = null
  if (table.value && !applyFormats()) failure.value = `고른 파일이 “${name}” 모양과 달라요. 파일을 다시 고르거나 이 파일로 포맷을 등록해 주세요.`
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
    failure.value = '가게를 찾는 중에 문제가 생겼어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'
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
  rows.value = []
  fileName.value = ''
  fileNote.value = ''
  entries.value = []
  regions.value = []
  void loadFormats()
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
          <ul class="guide">
            <li><strong>기준 동네가 필요해요</strong>같은 이름의 가게가 전국에 여러 곳이라, 주로 다니는 동네 근처에서 먼저 찾아요. 여행 가서 쓴 날은 그날의 다른 결제를 보고 여행지 근처에서 찾아요.</li>
            <li><strong>파일은 이 폰 안에서만 읽어요</strong>서버에는 가게 이름과 기준 동네 위치만 보내 가게를 찾아요. 금액·카드번호·승인번호는 보내지도, 저장하지도 않아요.</li>
            <li><strong>암호가 걸린 파일은 읽지 못해요</strong>카드사 파일에 암호가 있으면 엑셀에서 열어 암호 없이 “다른 이름으로 저장”한 파일을 올려 주세요. 엑셀(.xlsx, .xls)과 CSV 를 읽어요.</li>
            <li><strong>올린다고 바로 들어가지 않아요</strong>찾은 가게를 보여 드리고, 고른 것만 넣어요. 같은 이름이 여러 곳이면 어느 곳인지 직접 골라요.</li>
            <li><strong>카드사마다 파일 모양이 달라요</strong>내 카드사가 목록에 없으면 내 파일로 모양을 한 번 등록해요. 등록하면 다른 사람의 목록에도 그 카드사가 나와요. 이때 서버에 남는 것은 카드사 이름과 열 제목(예: 이용일자, 가맹점명)뿐이에요.</li>
            <li><strong>넣지 않는 것</strong>배달 앱 결제, 취소·입금, 주차·쇼핑처럼 식당이 아닌 결제, 가게를 찾지 못한 내역.</li>
            <li><strong>메뉴와 별점은 비어 있어요</strong>날짜와 가게만 들어가요. 나중에 기록 탭에서 채울 수 있어요. 시각이 없는 파일은 낮 12시로 넣어요.</li>
            <li><strong>같은 파일을 다시 올려도 돼요</strong>이미 넣은 내역은 두 번 들어가지 않아요.</li>
          </ul>
        </template>

        <!-- 2) 준비 -->
        <template v-else-if="step === 'setup'">
          <section class="field">
            <h3>① 카드사</h3>
            <div v-if="!formatsLoaded" class="muted"><ion-spinner name="crescent" /> 불러오는 중…</div>
            <template v-else>
              <p v-if="!companies.length" class="muted">아직 등록된 카드사가 없어요. 아래에서 내역 파일을 고르면 그 파일로 카드사를 등록할 수 있어요.</p>
              <div class="chips wrap">
                <button v-for="name in companies" :key="name" class="chip" :class="{ on: company === name }" :aria-pressed="company === name" @click="pickCompany(name)">{{ name }}</button>
                <button class="chip add" @click="startFormat">＋ 카드사 추가</button>
              </div>
              <p v-if="companies.length" class="muted">내 카드사가 없으면 “카드사 추가”로 내 파일의 모양을 등록해 주세요.</p>
              <button v-if="myFormat" class="plain-button link" :disabled="busy" @click="removeFormat">내가 등록한 “{{ company }}” 포맷 지우기</button>
            </template>
          </section>

          <section class="field">
            <h3>② 기준 동네</h3>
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
            <h3>③ 내역 파일</h3>
            <ion-button expand="block" fill="outline" :disabled="busy" @click="fileInput?.click()">
              <ion-spinner v-if="busy" slot="start" name="crescent" /><ion-icon v-else slot="start" :icon="documentTextOutline" />
              {{ fileName ? '다른 파일 고르기' : '내역 파일 고르기' }}
            </ion-button>
            <p v-if="fileName" class="picked file">{{ fileName }}</p>
            <p v-if="rows.length" class="muted"><strong>{{ company }}</strong> 모양으로 {{ rows.length }}건을 읽었어요 · {{ period }}</p>
            <p v-if="fileNote" class="muted">{{ fileNote }}</p>
          </section>
        </template>

        <!-- 2-1) 포맷 등록 -->
        <template v-else-if="step === 'format'">
          <p class="lead">이 파일의 모양을 등록해요. 한 번 등록하면 같은 카드사 파일은 누구나 바로 올릴 수 있어요.</p>
          <p class="muted">서버에 저장되는 것은 카드사 이름과 아래에서 고른 열 제목뿐이에요. 내역은 저장되지 않아요.</p>
          <label class="field">
            <h3>카드사 이름</h3>
            <input v-model="draft.name" class="input" maxlength="20" placeholder="예: 신한카드, 카카오뱅크" />
          </label>
          <label class="field">
            <h3>날짜가 있는 열</h3>
            <select v-model="draft.dateHeader" class="input"><option value="">고르기</option><option v-for="h in headers" :key="h" :value="h">{{ h }}</option></select>
          </label>
          <label class="field">
            <h3>시각이 있는 열 <span class="muted">날짜 열에 시각이 함께 있거나 없으면 “없음”</span></h3>
            <select v-model="draft.timeHeader" class="input"><option value="">없음</option><option v-for="h in headers" :key="h" :value="h">{{ h }}</option></select>
          </label>
          <label class="field">
            <h3>가게 이름(가맹점)이 있는 열</h3>
            <select v-model="draft.merchantHeader" class="input"><option value="">고르기</option><option v-for="h in headers" :key="h" :value="h">{{ h }}</option></select>
          </label>
          <label class="field">
            <h3>금액이 있는 열 <span class="muted">취소·입금을 가려내는 데만 써요</span></h3>
            <select v-model="draft.amountHeader" class="input"><option value="">없음</option><option v-for="h in headers" :key="h" :value="h">{{ h }}</option></select>
          </label>
          <section class="field">
            <h3>이렇게 읽혀요</h3>
            <p v-if="!draftRows.length" class="muted">날짜 열과 가게 이름 열을 고르면 처음 몇 줄을 보여 드려요. 아무 줄도 안 나오면 열을 다시 골라 주세요.</p>
            <ul v-else class="preview">
              <li v-for="(r, i) in draftRows.slice(0, 4)" :key="i">{{ dayText(r.at) }}{{ timeText(r) }} · {{ r.name }}</li>
              <li class="muted">모두 {{ draftRows.length }}건</li>
            </ul>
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
        <p v-if="!canStart" class="muted hint">{{ !rows.length ? '내역 파일을 골라 주세요.' : '기준 동네를 정해 주세요.' }}</p>
      </template>
      <div v-else-if="step === 'format'" class="two">
        <ion-button fill="outline" size="large" @click="step = 'setup'">뒤로</ion-button>
        <ion-button size="large" :disabled="!canSaveFormat || busy" @click="saveFormat"><ion-spinner v-if="busy" slot="start" name="crescent" />포맷 등록</ion-button>
      </div>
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
.chip.add { border-style: dashed; color: var(--ion-color-primary); }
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
