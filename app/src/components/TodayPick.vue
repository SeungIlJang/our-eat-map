<script setup lang="ts">
// 홈 맨 위의 "오늘 먹기로 한 곳" 카드. 추천에서 "여기로 정했어요"를 누르면 생기고,
// 먹은 뒤 여기서 "먹었어요"를 눌러 기록한다. 날이 바뀌면 사라진다(기록은 생기지 않는다).
import { computed } from 'vue'
import { onIonViewWillEnter } from '@ionic/vue'
import { notifyInfo, openRecordFor, openRecordWith, recordAgain, showOnMap } from '@/services/recordSheet'
import { clearTodayPick, refreshTodayPick, todayPick } from '@/services/todayPick'
import { markEaten } from '@/services/wishActions'
import { useGroupsStore } from '@/stores/groups'
import { useWishesStore } from '@/stores/wishes'

const groups = useGroupsStore()
const pick = todayPick
onIonViewWillEnter(refreshTodayPick)

const sub = computed(() => {
  const p = pick.value
  if (!p) return ''
  return [p.place && p.menu ? p.menu : null, groups.multiple ? groups.nameOf(p.groupId) : null].filter(Boolean).join(' · ')
})

/**
 * 먹었어요 = 저장. 가게를 정했으면 지금 시각으로 바로 기록한다(알림에서 내용 추가·취소).
 * 먹자 목록에서 고른 것은 먹음으로 표시하고, 장소를 적어 둔 것이면 그 가게에 기록까지 한다.
 * 가게를 모르는 음식만 정한 경우에만(기록에는 가게가 있어야 하므로) 메뉴를 넣어 둔 채 가게 고르기를 연다.
 */
function ate() {
  const p = pick.value
  if (!p) return
  const wish = p.wishId ? useWishesStore().wishes.find((w) => w.id === p.wishId) : undefined
  clearTodayPick()
  if (p.place) {
    recordAgain(p.place, p.menu ? [p.menu] : [], p.groupId)
    if (wish && !wish.doneAt) useWishesStore().save({ ...wish, doneAt: new Date().toISOString() })
  } else if (p.candidate) openRecordWith(p.candidate) // 처음 가는 가게: 그 가게가 골라진 채로 기록 화면을 연다
  else if (wish) markEaten(wish)
  else {
    openRecordFor(p.menu ? [p.menu] : [p.title])
    void notifyInfo(`${p.title}, 어디서 드셨는지만 골라 주세요. 메뉴는 넣어 두었어요.`)
  }
}
function toMap() {
  if (pick.value?.place) showOnMap(pick.value.place.id)
}
</script>

<template>
  <section v-if="pick" class="card today" aria-label="오늘 먹기로 한 곳">
    <h2>{{ pick.place || pick.candidate ? '오늘 먹기로 한 곳' : '오늘 먹기로 한 것' }}</h2>
    <strong class="title">{{ pick.title }}</strong>
    <span v-if="sub" class="muted">{{ sub }}</span>
    <div class="actions">
      <button class="btn main" @click="ate">먹었어요</button>
      <button v-if="pick.place && pick.place.lat !== null" class="btn" @click="toMap">지도에서 보기</button>
      <button class="btn quiet" @click="clearTodayPick">취소</button>
    </div>
  </section>
</template>

<style scoped>
.today { display: grid; gap: 2px; margin: 14px 0; padding: 12px 14px; border-color: var(--ion-color-primary); background: var(--app-accent-soft); }
h2 { font-size: 15px; font-weight: 700; margin: 0; color: var(--app-accent-text); }
.title { font-size: 22px; font-weight: 800; line-height: 1.3; overflow-wrap: anywhere; }
.muted { font-size: 14px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.btn { min-height: 44px; padding: 0 16px; border-radius: 22px; border: 1px solid var(--ion-color-primary); background: var(--app-card); color: var(--ion-color-primary); font: inherit; font-size: 15px; font-weight: 700; }
.btn.main { flex: 1; background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); }
.btn.quiet { border-color: var(--app-border); color: var(--app-muted); }
.btn:active { opacity: 0.8; }
</style>
