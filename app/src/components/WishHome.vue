<script setup lang="ts">
// 홈에 보여 주는 먹자 요약: 지금 철인데 아직 안 먹은 시즌먹자, 그리고 담에먹자 몇 개.
// 올려 둔 것이 없으면 아무것도 보이지 않는다.
import { computed } from 'vue'
import { laterList, seasonLabel, seasonList } from '@/lib/wishes'
import { markEaten, useScopedWishes } from '@/services/wishActions'

const scoped = useScopedWishes()
const now = new Date()
const inSeason = computed(() => seasonList(scoped.value, now).filter((v) => v.inSeason && !v.done).slice(0, 3))
const later = computed(() => laterList(scoped.value).open)
const showLater = () => localStorage.setItem('oem_wish_tab', 'later')
</script>

<template>
  <section v-if="inSeason.length || later.length" class="card wish" aria-label="먹자">
    <template v-if="inSeason.length">
      <h2>지금 먹을 철</h2>
      <ul>
        <li v-for="v in inSeason" :key="v.wish.id">
          <span class="body"><strong>{{ v.wish.title }}</strong><span class="muted">{{ seasonLabel(v.wish.months) }}<template v-if="v.wish.placeName"> · {{ v.wish.placeName }}</template></span></span>
          <button class="eat" :aria-label="`${v.wish.title} 먹었어요`" @click="markEaten(v.wish)">먹었어요</button>
        </li>
      </ul>
    </template>
    <!-- 먹자 탭은 마지막에 본 쪽(담에먹자/시즌먹자)을 기억하므로, 여기서 갈 때는 담에먹자로 맞춘다. -->
    <router-link v-if="later.length" class="later" to="/tabs/wish" @click="showLater">
      <span class="grow"><strong>담에먹자 {{ later.length }}개</strong><span class="muted names">{{ later.slice(0, 3).map((w) => w.title).join(' · ') }}</span></span>
      <span aria-hidden="true">›</span>
    </router-link>
  </section>
</template>

<style scoped>
.wish { display: grid; gap: 4px; margin: 14px 0; padding: 12px 14px; }
h2 { font-size: 15px; font-weight: 700; margin: 0; color: var(--app-accent-text); }
ul { list-style: none; padding: 0; margin: 0; }
li { display: flex; align-items: center; gap: 12px; min-height: 52px; }
.body, .grow { flex: 1; min-width: 0; display: grid; }
strong { font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.names { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.eat { flex: none; min-height: 44px; padding: 0 14px; border-radius: 22px; border: 0; background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font: inherit; font-size: 15px; font-weight: 700; }
.eat:active { background: var(--ion-color-primary-shade); }
.later { display: flex; align-items: center; gap: 12px; min-height: 52px; color: inherit; text-decoration: none; font-size: 22px; }
ul + .later { border-top: 1px solid var(--app-border); margin-top: 4px; padding-top: 4px; }
.later .muted, .later strong { font-size: revert; }
.later strong { font-size: 17px; }
.later .muted { font-size: 14px; }
</style>
