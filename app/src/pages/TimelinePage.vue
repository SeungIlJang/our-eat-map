<script setup lang="ts">
import CoachTip from '@/components/CoachTip.vue'
import { computed, ref, watch } from 'vue'
import { IonButton, IonContent, IonHeader, IonIcon, IonPage, IonSkeletonText, IonTitle, IonToolbar, onIonViewDidLeave } from '@ionic/vue'
import { closeOutline, cloudOfflineOutline, star, trashOutline } from 'ionicons/icons'
import { dayHeading, dayKey, timeOfDay } from '@/lib/datetime'
import { editRecord, openRecord, removeWithUndo, timelinePlace } from '@/services/recordSheet'
import { useEatsStore } from '@/stores/eats'
import { useGroupsStore } from '@/stores/groups'
import ScopeChips from '@/components/ScopeChips.vue'
import { useScope } from '@/services/scope'
import { monthKey, monthsOf } from '@/lib/stats'
import { PLACE_TYPE_LABEL, type Eat } from '@/types'

const store = useEatsStore()
const groups = useGroupsStore()
const { group, scopedEats } = useScope()

/** 누가 어느 그룹에 남긴 기록인지. 혼자 쓰는 그룹만 있으면 보여 줄 것이 없다. */
const owner = (eat: Eat) => {
  const g = groups.byId.get(eat.groupId)
  const who = g && g.members.length > 1 ? eat.userName : null
  return [!group.value && groups.multiple ? g?.name : null, who].filter(Boolean).join(' · ')
}

/** 홈 순위에서 가게를 눌러 들어오면 그 가게의 기록만 보여 준다. 다른 탭으로 나가면 다시 전부 보인다. */
const ofPlace = computed(() => timelinePlace.value ? scopedEats.value.filter((eat) => eat.place.id === timelinePlace.value!.id) : scopedEats.value)

/** 달 고르기: 기록이 있는 달만 최신순으로 보여 준다. null 이면 전체. */
const month = ref<string | null>(null)
const months = computed(() => monthsOf(ofPlace.value, new Date()))
// 그룹이나 가게를 바꿔서 고른 달에 기록이 없어지면 전체로 돌아간다.
watch(months, (list) => { if (month.value && !list.some((m) => m.key === month.value)) month.value = null })
const shown = computed(() => month.value ? ofPlace.value.filter((eat) => monthKey(eat.eatenAt) === month.value) : ofPlace.value)
onIonViewDidLeave(() => { timelinePlace.value = null })

/** 날짜별 묶음(최신순). */
const days = computed(() => {
  const groups: { key: string; heading: string; eats: Eat[] }[] = []
  for (const eat of [...shown.value].sort((a, b) => Date.parse(b.eatenAt) - Date.parse(a.eatenAt))) {
    const key = dayKey(eat.eatenAt)
    const last = groups[groups.length - 1]
    if (last?.key === key) last.eats.push(eat)
    else groups.push({ key, heading: dayHeading(eat.eatenAt), eats: [eat] })
  }
  return groups
})
</script>

<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar><ion-title>기록</ion-title></ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="page">
        <ScopeChips />
        <CoachTip v-if="scopedEats.length" id="timeline-edit"><strong>기록을 누르면</strong> 메뉴·별점·메모를 고칠 수 있어요.</CoachTip>
        <div v-if="timelinePlace" class="only card">
          <strong class="only-name">{{ timelinePlace.name }}</strong>
          <span class="only-count">{{ ofPlace.length }}건</span>
          <button class="plain-button only-clear" @click="timelinePlace = null"><ion-icon :icon="closeOutline" aria-hidden="true" />전체 보기</button>
        </div>
        <div v-if="months.length > 1" class="chips months" role="group" aria-label="달 고르기">
          <button class="chip" :class="{ on: month === null }" :aria-pressed="month === null" @click="month = null">전체</button>
          <button v-for="m in months" :key="m.key" class="chip" :class="{ on: month === m.key }" :aria-pressed="month === m.key" @click="month = m.key">{{ m.label }}<span class="month-count">{{ m.count }}</span></button>
        </div>
        <template v-if="store.firstLoading">
          <div v-for="i in 5" :key="i" class="card item" aria-busy="true"><ion-skeleton-text animated style="width: 50%; height: 20px" /><ion-skeleton-text animated style="width: 75%; height: 16px" /></div>
        </template>

        <div v-else-if="timelinePlace && ofPlace.length === 0" class="empty card">
          <h2>이 범위에는 {{ timelinePlace.name }} 기록이 없어요</h2>
          <ion-button fill="outline" @click="timelinePlace = null">전체 보기</ion-button>
        </div>

        <div v-else-if="scopedEats.length === 0" class="empty card">
          <div class="emoji" aria-hidden="true">📝</div>
          <h2>아직 기록이 없어요</h2>
          <p>먹은 것을 기록하면 날짜별로 여기에 쌓여요.</p>
          <ion-button size="large" @click="openRecord">먹은 것 기록하기</ion-button>
        </div>

        <section v-for="day in days" :key="day.key">
          <h2 class="section-title">{{ day.heading }}</h2>
          <ul>
            <li v-for="eat in day.eats" :key="eat.id" class="card item">
              <!-- 항목을 누르면 고치기(메뉴·별점을 나중에 채울 때도 여기서). -->
              <button class="plain-button body" :aria-label="`${eat.place.name} 기록 고치기`" @click="editRecord(eat)">
                <span v-hold-copy="eat.place.name" class="name">
                  {{ eat.place.name }}
                  <ion-icon v-if="store.pendingIds.has(eat.id)" :icon="cloudOfflineOutline" class="pending" aria-label="아직 서버에 올라가지 않음" />
                </span>
                <span class="meta">
                  <span>{{ timeOfDay(eat.eatenAt) }}</span>
                  <span>{{ PLACE_TYPE_LABEL[eat.place.type] }}</span>
                  <span v-if="eat.rating !== null" class="stars"><ion-icon :icon="star" aria-hidden="true" />{{ eat.rating.toFixed(1) }}</span>
                </span>
                <span v-if="eat.menus.length" class="menus">{{ eat.menus.join(' · ') }}</span>
                <span v-else class="menus todo">메뉴·별점 추가하기</span>
                <span v-if="eat.memo" class="memo">{{ eat.memo }}</span>
                <span v-if="owner(eat)" class="owner">{{ owner(eat) }}</span>
              </button>
              <button class="plain-button delete" :aria-label="`${eat.place.name} 기록 지우기`" @click="void removeWithUndo(eat)"><ion-icon :icon="trashOutline" /></button>
            </li>
          </ul>
        </section>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.months { margin-top: 10px; }
.months .chip { flex: none; white-space: nowrap; }
.month-count { margin-left: 4px; font-size: 13px; opacity: 0.7; }
.only { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 4px 6px 4px 14px; background: var(--app-accent-soft); border-color: transparent; }
.only-name { flex: 0 1 auto; min-width: 0; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.only-count { flex: none; margin-right: auto; font-size: 15px; color: var(--app-muted); }
.only-clear { flex: none; min-height: 44px; padding: 0 8px; display: inline-flex; align-items: center; gap: 2px; font-size: 15px; font-weight: 700; color: var(--ion-color-primary); }
.page { max-width: 640px; margin: 0 auto; padding: 0 16px 110px; }
ion-title { font-weight: 800; font-size: 20px; }
ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
.item { display: flex; align-items: stretch; padding: 0; margin-top: 8px; overflow: hidden; }
.body { flex: 1; min-width: 0; display: grid; gap: 2px; padding: 12px 4px 12px 16px; }
.name { font-size: 17px; font-weight: 700; display: flex; align-items: center; gap: 6px; }
.pending { color: var(--app-muted); font-size: 16px; }
.meta { display: flex; flex-wrap: wrap; column-gap: 10px; font-size: 14px; color: var(--app-muted); }
.stars { display: inline-flex; align-items: center; gap: 2px; }
.stars ion-icon { color: var(--app-star); }
.menus { font-size: 15px; }
.menus.todo { color: var(--ion-color-primary); font-size: 14px; }
.memo { font-size: 14px; color: var(--app-muted); }
.owner { font-size: 13px; color: var(--app-accent-text); font-weight: 600; }
.delete { flex: none; width: 52px; display: grid; place-items: center; font-size: 22px; color: var(--app-muted); }
.delete:active { color: var(--ion-color-danger); }
</style>
