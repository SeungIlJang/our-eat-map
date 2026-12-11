<script setup lang="ts">
// 기능 안내 말풍선. 그 기능 바로 옆에 한 번만 보이고, "알겠어요"를 누르면 다시 나오지 않는다.
import { bulbOutline } from 'ionicons/icons'
import { IonIcon } from '@ionic/vue'
import { coachSeen, dismissCoach } from '@/services/coach'

defineProps<{ id: string }>()
</script>

<template>
  <p v-if="!coachSeen(id)" class="coach" role="note">
    <ion-icon :icon="bulbOutline" aria-hidden="true" />
    <span class="grow"><slot /></span>
    <button type="button" @click.stop="dismissCoach(id)">알겠어요</button>
  </p>
</template>

<style scoped>
.coach { display: flex; align-items: center; gap: 8px; margin: 8px 0; padding: 4px 4px 4px 12px; border-radius: 12px; background: #1f1208; color: #fff; font-size: 14px; line-height: 1.45; text-align: left; }
.coach ion-icon { flex: none; font-size: 18px; color: #ffd43b; }
.grow { flex: 1; min-width: 0; padding: 6px 0; }
button { flex: none; min-width: 64px; min-height: 44px; padding: 0 10px; border: 0; border-radius: 10px; background: none; color: #ffd43b; font: inherit; font-size: 14px; font-weight: 700; }
button:active { background: rgba(255, 255, 255, 0.12); }
</style>
