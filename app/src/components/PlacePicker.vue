<script setup lang="ts">
// 새 장소의 자리를 지도에서 고른다. 지도를 움직여 가운데 핀을 가게 위에 맞추고 "이 자리로 정하기"를 누른다.
// 기록을 저장하기 전에 고르므로, 저장하면 바로 그 자리에 핀이 생긴다.
import { ref } from 'vue'
import { IonButton, IonModal, IonSpinner } from '@ionic/vue'
import { loadNaverMaps } from '@/services/naverMap'
import type { LatLng } from '@/types'

const props = defineProps<{ open: boolean; start: LatLng; name: string }>()
const emit = defineEmits<{ close: []; pick: [spot: LatLng] }>()

const mapEl = ref<HTMLElement | null>(null)
const state = ref<'loading' | 'ready' | 'error'>('loading')
const failure = ref('')
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
let map: any = null

// 시트가 다 올라온 뒤에 만든다(올라오는 중에는 크기가 0이라 지도가 깨진다).
async function ready() {
  state.value = 'loading'
  try {
    const N = await loadNaverMaps()
    if (!mapEl.value) return
    map = new N.Map(mapEl.value, { center: new N.LatLng(props.start.lat, props.start.lng), zoom: 17, minZoom: 6, scaleControl: false, mapDataControl: false })
    state.value = 'ready'
  } catch (error) {
    failure.value = error instanceof Error ? error.message : '지도를 불러오지 못했습니다.'
    state.value = 'error'
  }
}
function closed() {
  map?.destroy?.()
  map = null
  emit('close')
}
function confirm() {
  if (!map) return
  const center = map.getCenter()
  emit('pick', { lat: center.lat(), lng: center.lng() })
}
</script>

<template>
  <ion-modal :is-open="open" @did-present="ready" @did-dismiss="closed">
    <div class="picker">
      <header>
        <h2>{{ name || '새 장소' }}의 자리</h2>
        <p class="muted">지도를 움직여 핀을 가게 위에 맞춰 주세요.</p>
      </header>
      <div class="map-box">
        <!-- 네이버 지도가 이 요소의 position 을 바꾸므로, 자리 잡는 틀(map-hold)을 따로 둔다. -->
        <div class="map-hold"><div ref="mapEl" class="map" /></div>
        <div v-if="state === 'ready'" class="pin" aria-hidden="true">📍</div>
        <div v-if="state === 'loading'" class="cover"><ion-spinner name="crescent" /></div>
        <div v-else-if="state === 'error'" class="cover">
          <p role="alert">{{ failure }}</p>
          <ion-button fill="outline" @click="ready">다시 시도</ion-button>
        </div>
      </div>
      <footer>
        <ion-button fill="outline" color="medium" @click="emit('close')">취소</ion-button>
        <ion-button class="grow" :disabled="state !== 'ready'" @click="confirm">이 자리로 정하기</ion-button>
      </footer>
    </div>
  </ion-modal>
</template>

<style scoped>
.picker { display: flex; flex-direction: column; height: 100%; }
header { padding: calc(14px + env(safe-area-inset-top)) 16px 10px; }
h2 { margin: 0; font-size: 20px; font-weight: 700; overflow-wrap: anywhere; }
header p { margin: 2px 0 0; font-size: 15px; }
.map-box { position: relative; flex: 1; min-height: 0; }
.map-hold { position: absolute; inset: 0; }
.map { width: 100%; height: 100%; }
/* 핀의 뾰족한 끝이 지도 가운데(고르는 자리)에 오게 한다. */
.pin { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -92%); font-size: 40px; line-height: 1; pointer-events: none; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.35)); }
.cover { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 10px; padding: 20px; background: var(--ion-background-color, #fff); text-align: center; }
footer { display: flex; gap: 10px; padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); }
.grow { flex: 1; }
ion-button { margin: 0; min-height: 48px; }
</style>
