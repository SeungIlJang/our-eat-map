// OTA: 스토어를 거치지 않고 앱 화면 묶음(HTML·JS·CSS)을 새로 받는다. 폰 앱에서만 동작한다.
//
// 흐름
//   1) 앱이 켜지면 곧바로 confirmBundleReady() — "이 묶음이 정상적으로 떴다"고 알린다.
//      10초 안에 알리지 못하면 플러그인이 이전 묶음으로 되돌린다(깨진 업데이트 방지).
//   2) checkForUpdate('now') — 켤 때. 새 묶음이 있으면 업데이트 화면(UpdateOverlay)에 버전과 진행률을 보이고,
//      다 받으면 바로 새 묶음으로 바꾼다(화면이 한 번 다시 뜬다).
//   3) checkForUpdate('later') — 쓰다가 앱으로 돌아올 때. 조용히 받아 두고, 앱이 뒤로 가거나 다시 켜질 때 적용한다.
//      쓰는 도중에 화면이 바뀌지 않게 하기 위해서다.
//   체크섬(sha256)이 다르면 플러그인이 묶음을 버린다.
//
// 네이티브가 바뀌는 변경(새 플러그인, 권한)은 OTA 로 못 보낸다. 스토어 업데이트가 필요하다.
import { Capacitor } from '@capacitor/core'
import { ref } from 'vue'
import { API_BASE_URL } from '@/api/client'
import { decideUpdate, parseLatest, versionLabel } from '@/lib/liveUpdate'

/** 이 화면 묶음을 빌드한 시각. vite.config.ts 가 넣는다. */
export const BUILD_ID: string = __BUILD_ID__
export const APP_VERSION: string = __APP_VERSION__

const OTA_BASE = API_BASE_URL.replace(/\/api\/v\d+\/?$/, '') + '/ota'
// 아이폰 앱은 OTA 를 쓰지 않는다(첫 출시). 묶음은 안드로이드 설치본 번호(versionCode) 기준으로 내보내고 있어,
// 같은 묶음을 아이폰이 받으면 아이폰에만 있는 화면(Apple 로그인)이 빠진 묶음으로 바뀔 수 있다. 아이폰은 스토어 업데이트로만 바뀐다.
// (이름은 그대로 둔다. 이 파일에서 "네이티브"는 OTA 를 받는 폰 앱을 뜻한다.)
const isNative = () => Capacitor.getPlatform() === 'android'
// 주의: 플러그인 객체를 async 함수에서 그대로 돌려주면 안 된다. Capacitor 플러그인은 어떤 이름을 물어도 함수를 내주는 Proxy 라서
// .then 도 있는 것처럼 보이고, await 가 그것을 Promise 로 착각해 영원히 끝나지 않는다. 모듈을 돌려주고 받는 쪽에서 꺼낸다.
const loadPlugin = () => import('@capgo/capacitor-updater')

/** 받아 두고 아직 적용하지 않은 새 버전의 표시. 설정 화면에서 알린다. */
export const pendingUpdate = ref<string | null>(null)

/** 켤 때 진행 중인 업데이트. 값이 있으면 UpdateOverlay 가 화면을 덮는다. */
export interface UpdateProgress { from: string; to: string; percent: number }
export const updating = ref<UpdateProgress | null>(null)

export async function confirmBundleReady(): Promise<void> {
  if (!isNative()) return
  try { await (await loadPlugin()).CapacitorUpdater.notifyAppReady() } catch (error) { console.warn('[ota] notifyAppReady', error); report('ready-error-' + errorText(error)) }
}

/** 앱이 켜졌음을 서버 기록에 남긴다. 플러그인을 부르기 전에 보내므로, 이것만 찍히고 뒤가 없으면 플러그인 단계에서 멈춘 것이다. */
export function reportLaunch(): void { if (isNative()) report('launch') }

let checking = false
let nativeBuild = ''

/**
 * 업데이트가 어느 단계까지 갔는지 서버 기록에 남긴다(폰에서는 로그를 볼 수 없어서).
 * 보내는 것은 단계 이름, 이 묶음 번호, 설치본 번호뿐이다. 실패해도 무시한다.
 */
function report(step: string): void {
  const query = new URLSearchParams({ s: step.slice(0, 80), b: BUILD_ID, n: nativeBuild })
  void fetch(`${OTA_BASE}/latest.json?${query}`, { cache: 'no-store' }).catch(() => undefined)
}
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ')

/**
 * @param apply 'now' = 받는 동안 업데이트 화면을 보이고 바로 적용. 'later' = 조용히 받아 두고 다음에 적용.
 */
export async function checkForUpdate(apply: 'now' | 'later' = 'later'): Promise<void> {
  if (!isNative() || checking) return
  checking = true
  let stopProgress = () => {}
  try {
    const response = await fetch(`${OTA_BASE}/latest.json?s=check-${apply}&b=${BUILD_ID}`, { cache: 'no-store' })
    if (!response.ok) return // 올린 묶음이 없으면 404
    const latest = parseLatest(await response.json())
    if (!latest) return void report('bad-latest')

    const [{ App }, { CapacitorUpdater: updater }] = await Promise.all([import('@capacitor/app'), loadPlugin()])
    const [{ build }, { bundles }] = await Promise.all([App.getInfo(), updater.list()])
    nativeBuild = String(build)
    const failed = bundles.filter((b) => b.status === 'error').map((b) => b.version)
    const decision = decideUpdate(latest, BUILD_ID, Number(build), failed)
    if (decision !== 'update') { if (decision !== 'current') report('skip-' + decision); return }
    report('download-start')

    const to = versionLabel(latest.version, latest.buildId)
    if (apply === 'now') {
      updating.value = { from: versionLabel(APP_VERSION, BUILD_ID), to, percent: 0 }
      const listener = await updater.addListener('download', ({ percent }) => {
        if (updating.value) updating.value = { ...updating.value, percent: Math.max(updating.value.percent, Math.min(100, Math.round(percent))) }
      })
      stopProgress = () => { void listener.remove() }
    }

    const ready = bundles.find((b) => b.version === latest.buildId && (b.status === 'success' || b.status === 'pending'))
    const bundle = ready ?? await updater.download({ url: `${OTA_BASE}/${latest.file}`, version: latest.buildId, checksum: latest.checksum })

    report('downloaded-' + bundle.status)
    if (apply === 'now') {
      if (updating.value) updating.value = { ...updating.value, percent: 100 }
      await updater.set({ id: bundle.id }) // 화면이 새 묶음으로 다시 뜬다. 이 아래는 실행되지 않는다.
      return
    }
    await updater.next({ id: bundle.id })
    pendingUpdate.value = to
  } catch (error) {
    console.warn('[ota] check', error) // 업데이트 실패는 앱 사용을 막지 않는다. 지금 묶음으로 계속 쓴다.
    report('error-' + errorText(error))
  } finally {
    stopProgress()
    updating.value = null
    checking = false
  }
}

/** 개발 중 브라우저에서 업데이트 화면을 눈으로 확인한다. 주소에 ?otaDemo 를 붙인다. */
export function startUpdateDemo(): void {
  if (!import.meta.env.DEV || !new URLSearchParams(window.location.search).has('otaDemo')) return
  updating.value = { from: versionLabel(APP_VERSION, BUILD_ID), to: versionLabel(APP_VERSION, '20261231010000'), percent: 0 }
  const timer = setInterval(() => {
    if (!updating.value || updating.value.percent >= 100) return clearInterval(timer)
    updating.value = { ...updating.value, percent: updating.value.percent + 4 }
  }, 250)
}
