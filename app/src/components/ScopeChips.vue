<script setup lang="ts">
// 전체 / 그룹별 보기 전환. 그룹이 하나뿐이면(혼자 쓰는 경우) 고를 것이 없으므로 보이지 않는다.
import { useFiltersStore } from '@/stores/filters'
import { useGroupsStore } from '@/stores/groups'

const filters = useFiltersStore()
const groups = useGroupsStore()
</script>

<template>
  <div v-if="groups.multiple" class="chips scope-chips" role="group" aria-label="보기 범위">
    <button class="chip" :class="{ on: filters.scope === 'all' || !groups.byId.has(filters.scope) }" :aria-pressed="filters.scope === 'all'" @click="filters.scope = 'all'">전체</button>
    <button v-for="g in groups.groups" :key="g.id" class="chip" :class="{ on: filters.scope === g.id }" :aria-pressed="filters.scope === g.id" @click="filters.scope = g.id">
      {{ g.name }}<span v-if="g.members.length > 1" class="count">{{ g.members.length }}명</span>
    </button>
  </div>
</template>

<style scoped>
.scope-chips { margin-bottom: 8px; }
.chip { font-weight: 600; }
.count { font-size: 13px; font-weight: 400; opacity: 0.75; }
</style>
