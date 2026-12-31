// v-hold-copy="글자": 그 자리를 길게 누르면(0.5초) 글자를 복사한다. 가게 이름을 지도 앱·메신저에 붙여 넣을 때 쓴다.
// 짧게 누르는 것은 원래 동작(고치기·열기) 그대로다. 길게 눌러 복사했으면 손을 뗄 때의 누름은 먹지 않는다.
import type { Directive } from 'vue'
import { toastController } from '@ionic/vue'

const HOLD_MS = 500
const MOVE_PX = 10

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // 권한이 없거나 오래된 웹뷰: 안 보이는 입력칸을 골라 복사한다.
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'
    document.body.appendChild(area)
    area.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { ok = false }
    area.remove()
    return ok
  }
}

async function copied(text: string) {
  const ok = await copyText(text)
  if (ok) { try { navigator.vibrate?.(15) } catch { /* 진동이 없는 기기 */ } }
  const toast = await toastController.create({ message: ok ? `“${text}” 복사했어요` : '복사하지 못했어요', duration: 1500, position: 'bottom' })
  await toast.present()
}

interface Held { text: string; off: () => void }
const held = new WeakMap<HTMLElement, Held>()

export const holdCopy: Directive<HTMLElement, string | null | undefined> = {
  mounted(el, binding) {
    let timer: ReturnType<typeof setTimeout> | null = null
    let start: { x: number; y: number } | null = null
    let fired = false
    const state: Held = { text: binding.value ?? '', off: () => {} }
    const clear = () => { if (timer) clearTimeout(timer); timer = null; start = null }
    const down = (e: PointerEvent) => {
      if (!state.text || (e.pointerType === 'mouse' && e.button !== 0)) return
      fired = false
      start = { x: e.clientX, y: e.clientY }
      timer = setTimeout(() => { timer = null; fired = true; void copied(state.text) }, HOLD_MS)
    }
    const move = (e: PointerEvent) => { if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_PX) clear() }
    // 길게 눌러 복사한 뒤 손을 떼면서 생기는 누름은 막는다(기록 고치기가 열리지 않게).
    const click = (e: MouseEvent) => { if (fired) { fired = false; e.preventDefault(); e.stopPropagation() } }
    const menu = (e: Event) => { if (state.text) e.preventDefault() }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', clear)
    el.addEventListener('pointercancel', clear)
    el.addEventListener('pointerleave', clear)
    el.addEventListener('click', click, true)
    el.addEventListener('contextmenu', menu)
    el.style.setProperty('-webkit-touch-callout', 'none')
    el.style.userSelect = 'none'
    el.style.setProperty('-webkit-user-select', 'none')
    state.off = () => {
      clear()
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', clear)
      el.removeEventListener('pointercancel', clear); el.removeEventListener('pointerleave', clear)
      el.removeEventListener('click', click, true); el.removeEventListener('contextmenu', menu)
    }
    held.set(el, state)
  },
  updated(el, binding) { const s = held.get(el); if (s) s.text = binding.value ?? '' },
  unmounted(el) { held.get(el)?.off(); held.delete(el) },
}
