// OTA: 스토어를 거치지 않고 앱 화면 묶음(HTML·JS·CSS)을 새로 받는다. 폰 앱에서만 동작한다.
//
// 흐름
//   1) 앱이 켜지면 곧바로 confirmBundleReady() — "이 묶음이 정상적으로 떴다"고 알린다.
//      10초 안에 알리지 못하면 플러그인이 이전 묶음으로 되돌린다(깨진 업데이트 방지).
//   2) checkForUpdate() — 서버의 /ota/latest.json 을 보고 새 묶음이면 받아 둔다.
//      체크섬(sha256)이 다르면 플러그인이 버린다.
//   3) 받은 묶음은 앱이 뒤로 가거나 다시 켜질 때 적용된다. 쓰는 도중에는 화면이 바뀌지 않는다.
//
// 네이티브가 바뀌는 변경(새 플러그인, 권한)은 OTA 로 못 보낸다. 스토어 업데이트가 필요하다.
import { Capacitor } from '@capacitor/core'
import { ref } from 'vue'
import { API_BASE_URL } from '@/api/client'
import { decideUpdate, parseLatest } from '@/lib/liveUpdate'

/** 이 화면 묶음을 빌드한 시각. vite.config.ts 가 넣는다. */
export const BUILD_ID: string = __BUILD_ID__
export const APP_VERSION: string = __APP_VERSION__

const OTA_BASE = API_BASE_URL.replace(/\/api\/v\d+\/?$/, '') + '/ota'
const isNative = () => Capacitor.isNativePlatform()
const loadPlugin = async () => (await import('@capgo/capacitor-updater')).CapacitorUpdater

/** 새 묶음을 받아 두었으면 그 buildId. 설정 화면에서 "다음에 켤 때 적용"을 알린다. */
export const pendingBuildId = ref<string | null>(null)

export async function confirmBundleReady(): Promise<void> {
  if (!isNative()) return
  try { await (await loadPlugin()).notifyAppReady() } catch (error) { console.warn('[ota] notifyAppReady', error) }
}

let checking = false

export async function checkForUpdate(): Promise<void> {
  if (!isNative() || checking) return
  checking = true
  try {
    const response = await fetch(`${OTA_BASE}/latest.json`, { cache: 'no-store' })
    if (!response.ok) return // 올린 묶음이 없으면 404
    const latest = parseLatest(await response.json())
    if (!latest) return

    const [{ App }, updater] = await Promise.all([import('@capacitor/app'), loadPlugin()])
    const [{ build }, { bundles }] = await Promise.all([App.getInfo(), updater.list()])
    const failed = bundles.filter((b) => b.status === 'error').map((b) => b.version)
    if (decideUpdate(latest, BUILD_ID, Number(build), failed) !== 'update') return

    const ready = bundles.find((b) => b.version === latest.buildId && (b.status === 'success' || b.status === 'pending'))
    const bundle = ready ?? await updater.download({ url: `${OTA_BASE}/${latest.file}`, version: latest.buildId, checksum: latest.checksum })
    await updater.next({ id: bundle.id })
    pendingBuildId.value = latest.buildId
  } catch (error) {
    console.warn('[ota] check', error) // 업데이트 확인 실패는 앱 사용을 막지 않는다
  } finally {
    checking = false
  }
}
