<script setup lang="ts">
// 켤 때 새 버전(OTA)이 있으면 받는 동안 화면을 덮는다. 지금 버전과 새 버전, 진행률을 보여 준다.
// 다 받으면 앱 화면이 새 버전으로 한 번 다시 뜬다. 실패하면 사라지고 지금 버전으로 계속 쓴다.
import { updating } from '@/services/liveUpdate'
</script>

<template>
  <div v-if="updating" class="update" role="alertdialog" aria-modal="true" aria-labelledby="update-title" aria-describedby="update-versions">
    <div class="box">
      <img src="/favicon.svg" alt="" width="72" height="72" />
      <h2 id="update-title">새 버전으로 업데이트하고 있어요</h2>
      <p id="update-versions" class="versions">
        <span class="from">{{ updating.from }}</span>
        <span class="arrow" aria-hidden="true">→</span>
        <span class="sr">에서</span>
        <strong>{{ updating.to }}</strong>
      </p>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="updating.percent" aria-label="업데이트 진행률">
        <div class="fill" :style="{ width: updating.percent + '%' }" />
      </div>
      <p class="percent">{{ updating.percent }}%</p>
      <p class="hint">잠시만 기다려 주세요. 끝나면 화면이 한 번 다시 뜹니다.</p>
    </div>
  </div>
</template>

<style scoped>
.update {
  position: fixed; inset: 0; z-index: 100000; display: flex; align-items: center; justify-content: center;
  padding: 24px; background: var(--ion-background-color); color: var(--ion-text-color);
}
.box { width: 100%; max-width: 360px; text-align: center; }
img { border-radius: 18px; }
h2 { font-size: 20px; font-weight: 800; margin: 20px 0 10px; }
.versions { margin: 0 0 22px; font-size: 16px; display: flex; flex-wrap: wrap; justify-content: center; align-items: baseline; gap: 4px 8px; }
.from { color: var(--app-muted); }
.arrow { color: var(--app-muted); }
strong { color: var(--ion-color-primary); white-space: nowrap; }
.from { white-space: nowrap; }
.bar { height: 10px; border-radius: 999px; background: var(--app-border); overflow: hidden; }
.fill { height: 100%; border-radius: 999px; background: var(--ion-color-primary); transition: width 0.25s ease; }
.percent { margin: 8px 0 0; font-size: 14px; font-variant-numeric: tabular-nums; color: var(--app-muted); }
.hint { margin: 18px 0 0; font-size: 14px; color: var(--app-muted); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@media (prefers-reduced-motion: reduce) { .fill { transition: none; } }
</style>
