// 지도 이동·확대 제스처와 구분되는 한 손가락 길게 누르기(share-water 의 mapLongPress.js 와 같은 방식).
// 누른 채 10px 넘게 움직이거나 두 번째 손가락이 닿으면 취소한다.
const IGNORE = 'button, a, input, .eat-pin, [role="button"]'

export function installMapLongPress(element: HTMLElement, onHold: (point: { x: number; y: number }) => void, delay = 650) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let start: { x: number; y: number; id: number } | null = null
  const cancel = () => { clearTimeout(timer); start = null }
  const down = (event: PointerEvent) => {
    const second = start !== null // 두 손가락(확대·축소)
    cancel()
    if (second || !event.isPrimary || event.button !== 0 || (event.target as Element).closest(IGNORE)) return
    start = { x: event.clientX, y: event.clientY, id: event.pointerId }
    timer = setTimeout(() => {
      if (!start) return
      const rect = element.getBoundingClientRect()
      const point = { x: start.x - rect.left, y: start.y - rect.top }
      cancel()
      onHold(point)
    }, delay)
  }
  const move = (event: PointerEvent) => {
    if (start && event.pointerId === start.id && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) cancel()
  }
  const contextMenu = (event: Event) => { if (!(event.target as Element).closest(IGNORE)) event.preventDefault() }
  const handlers: [string, EventListener][] = [
    ['pointerdown', down as EventListener], ['pointermove', move as EventListener], ['pointerup', cancel],
    ['pointercancel', cancel], ['pointerleave', cancel], ['contextmenu', contextMenu],
  ]
  for (const [name, handler] of handlers) element.addEventListener(name, handler, true)
  return () => {
    cancel()
    for (const [name, handler] of handlers) element.removeEventListener(name, handler, true)
  }
}

/** 방문 횟수에 따른 핀 지름(px). 1번 = 34, 10번 이상 = 60. 손가락으로 누를 수 있게 가장 작은 핀도 터치 영역은 44px 로 둔다. */
export const pinSize = (count: number) => 34 + Math.round((Math.min(Math.max(count, 1), 10) - 1) * (26 / 9))
