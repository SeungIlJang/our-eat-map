<script setup lang="ts">
// 그룹 탭. 그룹은 이름만 적으면 만들어지고, 초대 링크(또는 8자 코드)를 보내면 상대가 바로 들어온다.
// 모든 기록은 그룹에 속한다. 혼자 쓰는 그룹도 초대만 하면 그대로 함께 쓰는 그룹이 된다.
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { IonButton, IonContent, IonFooter, IonHeader, IonIcon, IonModal, IonPage, IonRefresher, IonRefresherContent, IonReorder, IonReorderGroup, IonSkeletonText, IonSpinner, IonTitle, IonToggle, IonToolbar, actionSheetController, alertController } from '@ionic/vue'
import { copyOutline, ellipsisHorizontal, personAddOutline, reorderThreeOutline, shareSocialOutline } from 'ionicons/icons'
import { sheetFile } from '@/lib/icons'
import { ApiRequestError } from '@/api/client'
import { inviteLink, inviteText, shareInvite } from '@/services/invite'
import { notifyError, notifyInfo } from '@/services/recordSheet'
import { useAuthStore } from '@/stores/auth'
import { useEatsStore } from '@/stores/eats'
import { useWishesStore } from '@/stores/wishes'
import { useFiltersStore } from '@/stores/filters'
import { useGroupsStore } from '@/stores/groups'
import CardImportSheet from '@/components/CardImportSheet.vue'
import TipPrefsSheet from '@/components/TipPrefsSheet.vue'
import { tipPrefLabel } from '@/lib/tipPrefs'
import { tipPrefOf } from '@/services/tipPrefs'
import { bulbOutline, eyeOutline } from 'ionicons/icons'
import { setTimeScopeOn, timeScopeOn } from '@/services/timeScope'
import CoachTip from '@/components/CoachTip.vue'

// 처음 만들어 주는 그룹 세 개의 쓰임새. 이름을 바꾸지 않은 동안만 보여 준다.
const STARTER_HINT: Record<string, string> = { 우리끼리: '커플이 함께 쓰는 그룹 · 초대하면 같이 기록해요', 끼리끼리: '모임·직장 사람들과 쓰는 그룹 · 초대하면 같이 기록해요', 안끼리: '나 혼자 쓰는 그룹' }
import type { Group } from '@/types'

const router = useRouter()
const auth = useAuthStore()
const eats = useEatsStore()
const filters = useFiltersStore()
const groups = useGroupsStore()

/** 카드 기록을 올릴 그룹. null 이면 닫혀 있다. */
const importGroup = ref<Group | null>(null)
const tipGroup = ref<Group | null>(null)

/** 그룹별 기록 수·간 곳 수. */
const summary = computed(() => {
  const map = new Map<string, { count: number; places: Set<string> }>()
  for (const eat of eats.eats) {
    const item = map.get(eat.groupId) ?? { count: 0, places: new Set<string>() }
    item.count += 1
    item.places.add(eat.place.id)
    map.set(eat.groupId, item)
  }
  return map
})
const summaryText = (g: Group) => {
  const s = summary.value.get(g.id)
  return s ? `기록 ${s.count}번 · ${s.places.size}곳` : '아직 기록이 없어요'
}
const memberNames = (g: Group) => g.members.map((m) => (m.id === auth.user?.id ? '나' : m.name)).join(', ')

// ── 아래 시트: 만들기 / 코드로 참여 / 이름 바꾸기 / 초대하기 ──────────────
type Mode = 'create' | 'join' | 'rename' | 'invite'
const sheet = ref<{ open: boolean; mode: Mode; group: Group | null }>({ open: false, mode: 'create', group: null })
const input = ref('')
const inputEl = ref<HTMLInputElement | null>(null)
const busy = ref(false)
const failure = ref<string | null>(null)

const TITLES: Record<Mode, string> = { create: '새 그룹 만들기', join: '초대 코드로 참여', rename: '그룹 이름 바꾸기', invite: '초대하기' }
const invited = computed(() => (sheet.value.group ? groups.byId.get(sheet.value.group.id) ?? sheet.value.group : null))

function openSheet(mode: Mode, group: Group | null = null) {
  sheet.value = { open: true, mode, group }
  input.value = mode === 'rename' ? group?.name ?? '' : ''
  failure.value = null
  busy.value = false
}
// 시트가 다 올라온 뒤에 입력란에 커서를 둔다(바로 이름을 칠 수 있게).
const focusInput = () => nextTick(() => inputEl.value?.focus())

const canSubmit = computed(() => (sheet.value.mode === 'join' ? input.value.replace(/[\s-]/g, '').length >= 6 : input.value.trim().length > 0))

async function submit() {
  if (!canSubmit.value || busy.value) return
  busy.value = true
  failure.value = null
  try {
    const { mode, group } = sheet.value
    if (mode === 'create') {
      const created = await groups.create(input.value.trim())
      groups.use(created.id)
      // 만들자마자 초대 화면으로 이어진다: 그룹을 만드는 이유가 같이 쓰기 위해서이므로.
      openSheet('invite', created)
      return
    }
    if (mode === 'join') {
      const joined = await groups.join(input.value)
      filters.scope = joined.id
      groups.use(joined.id)
      void eats.sync(); void useWishesStore().sync()
      sheet.value.open = false
      void notifyInfo(`${joined.name} 그룹에 참여했어요`)
      return
    }
    if (mode === 'rename' && group) {
      await groups.rename(group.id, input.value.trim())
      sheet.value.open = false
    }
  } catch (error) {
    failure.value = error instanceof ApiRequestError ? error.message : '처리하지 못했습니다. 다시 시도해 주세요.'
  } finally {
    busy.value = false
  }
}

async function share() {
  if (!invited.value) return
  const result = await shareInvite(invited.value)
  if (result === 'copied') void notifyInfo('초대 문구를 복사했어요. 메신저에 붙여 넣어 보내세요.')
  if (result === 'failed') failure.value = '공유하지 못했습니다. 아래 코드를 직접 알려 주세요.'
}
async function copyCode() {
  if (!invited.value) return
  try {
    await navigator.clipboard.writeText(invited.value.inviteCode)
    void notifyInfo('초대 코드를 복사했어요')
  } catch {
    failure.value = '복사하지 못했습니다. 코드를 직접 알려 주세요.'
  }
}

// 손잡이를 누른 채 위아래로 끌어 순서를 바꾼다. complete() 가 옮긴 뒤의 배열을 돌려준다.
async function reorder(event: CustomEvent<{ from: number; to: number; complete: (data?: boolean | unknown[]) => unknown }>) {
  const next = event.detail.complete([...groups.groups]) as Group[]
  try {
    await groups.setOrder(next)
  } catch {
    void notifyError('순서를 저장하지 못했어요. 이 기기에서는 바뀐 순서로 보이고, 연결되면 다시 옮겨 주세요.')
  }
}

function view(g: Group) {
  filters.scope = g.id
  router.push('/tabs/home')
}

async function more(g: Group) {
  const actions = await actionSheetController.create({
    header: g.name,
    buttons: [
      { text: '이름 바꾸기', handler: () => openSheet('rename', g) },
      { text: '초대 코드 새로 만들기', handler: () => void renew(g) },
      g.hidden ? { text: '다시 보이기', handler: () => void setHidden(g, false) } : { text: '숨기기', handler: () => void setHidden(g, true) },
      // 나 혼자인 그룹은 나가면 지워지므로 "그룹 삭제", 여럿이면 "그룹 나가기".
      { text: g.members.length <= 1 ? '그룹 삭제' : '그룹 나가기', role: 'destructive', handler: () => void confirmLeave(g) },
      { text: '닫기', role: 'cancel' },
    ],
  })
  await actions.present()
}

/** 그룹을 내 화면에서 숨기거나 다시 보이게 한다. 나에게만 적용되고 그룹과 기록은 그대로다. */
async function setHidden(g: Group, hidden: boolean) {
  if (hidden && groups.visible.length <= 1) return void notifyError('보이는 그룹이 하나는 있어야 해요.')
  try {
    await groups.setHidden(g.id, hidden)
    void notifyInfo(hidden ? `${g.name} 그룹을 숨겼어요. 그룹 탭에서 다시 보이게 할 수 있어요.` : `${g.name} 그룹이 다시 보여요`)
  } catch (error) {
    void notifyError(error instanceof Error ? error.message : '저장하지 못했습니다. 연결을 확인하고 다시 해 주세요.')
  }
}

async function renew(g: Group) {
  const alert = await alertController.create({
    header: '초대 코드를 새로 만들까요?',
    message: '지금까지 보낸 초대 링크와 코드로는 더 들어올 수 없게 됩니다. 이미 들어온 사람은 그대로입니다.',
    buttons: [{ text: '취소', role: 'cancel' }, { text: '새로 만들기', role: 'confirm' }],
  })
  await alert.present()
  if ((await alert.onDidDismiss()).role !== 'confirm') return
  try {
    openSheet('invite', await groups.renewInvite(g.id))
  } catch (error) {
    void notifyError(error instanceof Error ? error.message : '초대 코드를 바꾸지 못했습니다.')
  }
}

async function confirmLeave(g: Group) {
  const last = g.members.length <= 1
  const alert = await alertController.create({
    header: last ? `${g.name} 그룹을 삭제할까요?` : `${g.name}에서 나갈까요?`,
    message: last
      ? '이 그룹과 그 기록, 먹자 목록이 모두 지워집니다. 되돌릴 수 없습니다.'
      : '나가면 이 그룹의 기록이 내 화면에서 사라집니다. 기록은 그룹에 남고, 다시 초대받으면 볼 수 있습니다.',
    buttons: [{ text: '취소', role: 'cancel' }, { text: last ? '삭제' : '나가기', role: 'destructive' }],
  })
  await alert.present()
  if ((await alert.onDidDismiss()).role !== 'destructive') return
  try {
    await groups.leave(g.id)
    if (filters.scope === g.id) filters.scope = 'all'
    void eats.sync(); void useWishesStore().sync()
    void notifyInfo(last ? `${g.name} 그룹을 삭제했어요` : `${g.name}에서 나왔어요`)
  } catch (error) {
    void notifyError(error instanceof Error ? error.message : last ? '삭제하지 못했습니다.' : '나가지 못했습니다.')
  }
}

async function refresh(event: CustomEvent) {
  await eats.sync()
  ;(event.target as HTMLIonRefresherElement).complete()
}
</script>

<template>
  <ion-page>
    <ion-header class="ion-no-border"><ion-toolbar><ion-title>그룹</ion-title></ion-toolbar></ion-header>

    <ion-content>
      <ion-refresher slot="fixed" @ion-refresh="refresh"><ion-refresher-content /></ion-refresher>
      <div class="page">
        <p class="lead muted">기록은 그룹에 쌓여요. 초대 링크를 보내면 같이 기록하고 같이 볼 수 있어요.</p>

        <template v-if="groups.groups.length === 0">
          <div v-if="eats.syncError" class="banner" role="alert">
            <span class="grow">그룹을 불러오지 못했습니다. {{ eats.syncError }}</span>
            <ion-button size="small" fill="outline" :disabled="eats.syncing" @click="eats.sync()">다시 시도</ion-button>
          </div>
          <template v-else>
            <div v-for="i in 2" :key="i" class="card group" aria-busy="true"><ion-skeleton-text animated style="width: 45%; height: 22px" /><ion-skeleton-text animated style="width: 70%; height: 16px" /></div>
          </template>
        </template>

        <CoachTip id="groups-invite"><strong>초대하기</strong>로 링크를 보내면 그 그룹에 같이 기록하고 같이 볼 수 있어요.</CoachTip>
        <p v-if="groups.groups.length > 1" class="muted tip">왼쪽 손잡이(≡)를 누른 채 위아래로 끌면 순서가 바뀝니다.</p>
        <!-- 이 순서가 홈·지도·기록의 그룹 칩과 기록할 때의 그룹 선택에도 쓰인다. -->
        <ion-reorder-group :disabled="groups.groups.length < 2" @ion-item-reorder="reorder">
          <div v-for="g in groups.groups" :key="g.id" class="card group" :class="{ off: g.hidden }">
            <div class="head">
              <ion-reorder v-if="groups.groups.length > 1" class="handle" :aria-label="`${g.name} 순서 옮기기`"><ion-icon :icon="reorderThreeOutline" /></ion-reorder>
              <div class="grow">
                <h2>{{ g.name }}<span v-if="g.hidden" class="off-badge">숨김</span></h2>
                <p class="muted">{{ g.members.length > 1 ? `${g.members.length}명 · ${memberNames(g)}` : STARTER_HINT[g.name] ?? '나 혼자 쓰는 그룹' }}</p>
                <p class="muted">{{ summaryText(g) }}</p>
              </div>
              <button class="plain-button icon-button" :aria-label="`${g.name} 더 보기`" @click="more(g)"><ion-icon :icon="ellipsisHorizontal" /></button>
            </div>
            <!-- 숨긴 그룹: 홈·지도·기록·먹자·추천과 기록할 때의 그룹 선택에 나오지 않는다. 여기서 다시 보이게 한다. -->
            <template v-if="g.hidden">
              <p class="muted off-note">홈·지도·기록·먹자에 나오지 않아요. 기록은 그대로 있어요.</p>
              <ion-button expand="block" fill="outline" class="show-again" @click="setHidden(g, false)"><ion-icon slot="start" :icon="eyeOutline" />다시 보이기</ion-button>
            </template>
            <template v-else>
            <div class="actions">
              <ion-button @click="openSheet('invite', g)"><ion-icon slot="start" :icon="personAddOutline" />초대하기</ion-button>
              <ion-button fill="outline" @click="view(g)">기록 보기</ion-button>
            </div>
            <!-- 카드사 이용내역 파일에서 식당을 찾아 이 그룹의 기록으로 넣는다. -->
            <ion-button class="upload" expand="block" fill="clear" @click="importGroup = g"><img slot="start" class="sheet-icon" :src="sheetFile" alt="" />카드기록업로드</ion-button>
            <!-- 이 그룹의 추천을 받을지, 언제 받을지(예: 직장 그룹은 평일 점심에만). -->
            <ion-button class="upload tip-pref" expand="block" fill="clear" @click="tipGroup = g"><ion-icon slot="start" :icon="bulbOutline" />추천 설정 · {{ tipPrefLabel(tipPrefOf(g.id)) }}</ion-button>
            </template>
          </div>
        </ion-reorder-group>

        <!-- 앱을 열 때 지금 시간에 추천을 받는 그룹이 하나면 그 그룹을 보여 준다(services/timeScope.ts). -->
        <div v-if="groups.multiple" class="card time-scope">
          <ion-toggle :checked="timeScopeOn" justify="space-between" @ion-change="setTimeScopeOn($event.detail.checked)">시간에 맞춰 그룹 자동 선택</ion-toggle>
          <p class="muted">앱을 열 때 지금 시간에 추천을 받는 그룹이 하나면 그 그룹을 보여 줘요. 예) 평일 점심 → 직장 그룹. 그룹을 직접 바꾸면 그 시간대 동안은 그대로 둬요. 시간은 각 그룹의 “추천 설정”에서 정해요.</p>
        </div>
      </div>
    </ion-content>

    <!-- 만들기·참여 버튼은 엄지가 닿는 아래에. 오른쪽 + 버튼 자리는 비워 둔다. -->
    <ion-footer class="bar" data-toast-anchor>
      <ion-button @click="openSheet('create')">새 그룹 만들기</ion-button>
      <ion-button fill="outline" @click="openSheet('join')">코드로 참여</ion-button>
    </ion-footer>

    <ion-modal :is-open="sheet.open" :initial-breakpoint="1" :breakpoints="[0, 1]" class="auto-height" @did-present="focusInput" @did-dismiss="sheet.open = false">
      <div class="ion-padding sheet">
        <h2>{{ TITLES[sheet.mode] }}</h2>

        <!-- 초대하기 -->
        <template v-if="sheet.mode === 'invite' && invited">
          <p class="muted"><strong>{{ invited.name }}</strong> 그룹에 초대할 사람에게 링크를 보내세요. 받은 사람은 링크에서 앱을 설치한 뒤 “그룹에 참여하기”를 누르면 들어옵니다.</p>
          <ion-button expand="block" size="large" @click="share"><ion-icon slot="start" :icon="shareSocialOutline" />초대 링크 보내기</ion-button>
          <div class="code-box">
            <div class="grow">
              <span class="muted">초대 코드</span>
              <strong class="code" aria-label="초대 코드">{{ invited.inviteCode.slice(0, 4) }}-{{ invited.inviteCode.slice(4) }}</strong>
            </div>
            <ion-button fill="outline" @click="copyCode"><ion-icon slot="start" :icon="copyOutline" />복사</ion-button>
          </div>
          <p class="muted small">링크가 안 열리면: 앱의 그룹 탭 → “코드로 참여”에 이 코드를 넣으면 됩니다.</p>
          <p v-if="failure" class="failure" role="alert">{{ failure }}</p>
          <ion-button expand="block" fill="clear" color="medium" @click="sheet.open = false">닫기</ion-button>
        </template>

        <!-- 만들기 / 참여 / 이름 바꾸기 -->
        <form v-else @submit.prevent="submit">
          <p v-if="sheet.mode === 'create'" class="muted">이름만 정하면 됩니다. 예: 우리 집, 점심 모임</p>
          <p v-else-if="sheet.mode === 'join'" class="muted">받은 초대 코드 8자를 넣어 주세요. 링크를 통째로 붙여 넣어도 됩니다.</p>
          <input
            ref="inputEl" v-model="input" class="input" :class="{ code: sheet.mode === 'join' }"
            :maxlength="sheet.mode === 'join' ? 200 : 30" :placeholder="sheet.mode === 'join' ? 'ABCD-2345' : '그룹 이름'"
            :aria-label="sheet.mode === 'join' ? '초대 코드' : '그룹 이름'" :autocapitalize="sheet.mode === 'join' ? 'characters' : 'off'" autocomplete="off" enterkeyhint="done"
          />
          <p v-if="failure" class="failure" role="alert">{{ failure }}</p>
          <ion-button expand="block" size="large" type="submit" :disabled="!canSubmit || busy">
            <ion-spinner v-if="busy" slot="start" name="crescent" />
            {{ sheet.mode === 'create' ? '만들기' : sheet.mode === 'join' ? '참여하기' : '저장' }}
          </ion-button>
          <ion-button expand="block" fill="clear" color="medium" :disabled="busy" @click="sheet.open = false">취소</ion-button>
        </form>
      </div>
    </ion-modal>
    <TipPrefsSheet :group="tipGroup" @close="tipGroup = null" />
    <CardImportSheet :group="importGroup" @close="importGroup = null" />
  </ion-page>
</template>

<style scoped>
.upload { margin: 2px 0 -6px; min-height: 44px; }
.upload .sheet-icon { width: 22px; height: 22px; margin-inline-end: 6px; }
ion-title { font-weight: 800; font-size: 20px; }
.page { max-width: 640px; margin: 0 auto; padding: 0 16px 24px; }
.lead { margin: 4px 4px 12px; }
ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
.group { display: grid; gap: 12px; }
.group + .group { margin-top: 10px; }
/* 숨긴 그룹은 흐리게, 이름 옆에 "숨김" 표시. */
.group.off { background: transparent; border: 1px dashed var(--app-border); box-shadow: none; }
.group.off h2 { color: var(--app-muted); }
.off-badge { margin-left: 8px; padding: 2px 8px; border-radius: 10px; background: var(--app-border); color: var(--app-muted); font-size: 13px; font-weight: 600; vertical-align: 2px; }
.off-note { margin: 0; }
.time-scope ion-toggle { min-height: 44px; font-weight: 600; }
.time-scope p { margin: 4px 0 0; }
.show-again { margin: 0; min-height: 48px; }
.head { display: flex; align-items: flex-start; gap: 8px; }
.head h2 { font-size: 19px; font-weight: 700; margin: 0 0 2px; }
.head p { margin: 0; }
.grow { flex: 1; min-width: 0; }
.icon-button { flex: none; width: 44px; height: 44px; margin: -8px -8px 0 0; display: grid; place-items: center; font-size: 22px; border-radius: 22px; color: var(--app-muted); }
/* 끌어 옮기는 손잡이. 손가락으로 잡기 쉽게 48px, 카드 왼쪽에 둔다. */
.handle { flex: none; width: 48px; height: 48px; margin: -6px 0 0 -10px; display: grid; place-items: center; font-size: 28px; color: var(--app-muted); border-radius: 12px; cursor: grab; touch-action: none; }
.handle:active { background: var(--app-accent-soft); color: var(--ion-color-primary); cursor: grabbing; }
.tip { margin: 0 4px 10px; }
/* 끌려가는 카드는 떠 보이게. */
.group.reorder-selected { box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22); opacity: 0.96; }
.actions { display: flex; gap: 8px; }
.actions ion-button { flex: 1; margin: 0; min-height: 48px; }

.bar { display: flex; gap: 8px; padding: 10px 92px 10px 16px; background: var(--ion-background-color); border-top: 1px solid var(--app-border); }
.bar ion-button { flex: 1; margin: 0; min-height: 48px; }

ion-modal.auto-height { --height: auto; }
.sheet { display: grid; gap: 12px; padding-bottom: calc(16px + env(safe-area-inset-bottom)); }
.sheet form { display: grid; gap: 12px; }
.sheet h2 { font-size: 21px; font-weight: 700; margin: 6px 0 0; }
.sheet p { margin: 0; }
.sheet ion-button { margin: 0; }
.small { font-size: 13px; }
.input { min-height: 52px; width: 100%; border: 1px solid var(--app-border); border-radius: 12px; padding: 0 14px; background: var(--app-card); color: inherit; font: inherit; font-size: 18px; }
.input.code { letter-spacing: 2px; text-transform: uppercase; }
.input:focus { outline: 2px solid var(--ion-color-primary); outline-offset: -1px; }
.code-box { display: flex; align-items: center; gap: 12px; border: 1px dashed var(--app-border); border-radius: 12px; padding: 10px 14px; }
.code-box .grow { display: grid; }
.code { font-size: 24px; letter-spacing: 3px; font-variant-numeric: tabular-nums; }
.failure { color: var(--ion-color-danger); font-size: 15px; }
</style>
