// 따라 하기(화면 둘러보기)의 진행 상태. 화면은 TourOverlay 가 그린다.
import { reactive } from 'vue'
import { TOUR_STEPS } from '@/lib/tour'

export const tour = reactive({ active: false, index: 0 })

export function startTour() { tour.index = 0; tour.active = true }
export function stopTour() { tour.active = false }
export function nextTourStep() {
  if (tour.index + 1 >= TOUR_STEPS.length) stopTour()
  else tour.index += 1
}
export function prevTourStep() { if (tour.index > 0) tour.index -= 1 }
