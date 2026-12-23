import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TOUR_STEPS, cardPlace } from '../src/lib/tour.ts'

test('둘러보기: 단계마다 번호가 다르고 빈 칸이 없으며, 홈에서 시작해 홈에서 끝난다', () => {
  assert.equal(new Set(TOUR_STEPS.map((s) => s.id)).size, TOUR_STEPS.length)
  assert.ok(TOUR_STEPS.every((s) => s.path.startsWith('/tabs/') && s.selector && s.title && s.body))
  assert.equal(TOUR_STEPS[0].path, '/tabs/home')
  assert.equal(TOUR_STEPS.at(-1).path, '/tabs/home')
})

test('설명 카드는 비춘 요소의 반대쪽에 둔다', () => {
  assert.deepEqual(cardPlace({ top: 100, left: 0, width: 300, height: 50 }, 800), { top: 164 })
  assert.deepEqual(cardPlace({ top: 700, left: 280, width: 60, height: 60 }, 800), { bottom: 114 })
  assert.deepEqual(cardPlace(null, 800), { center: true })
  // 화면을 거의 다 차지하는 요소(지도): 위아래에 자리가 없으면 요소 안쪽 아래에 둔다
  assert.deepEqual(cardPlace({ top: 170, left: 0, width: 375, height: 590 }, 812), { bottom: 96 })
})
