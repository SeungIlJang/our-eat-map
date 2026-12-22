import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GUIDE_SECTIONS, INTRO_SLIDES } from '../src/lib/guide.ts'

test('소개는 3장이고 빈 칸이 없다', () => {
  assert.equal(INTRO_SLIDES.length, 3)
  assert.ok(INTRO_SLIDES.every((s) => s.emoji && s.title && s.body))
})

test('사용법은 구역마다 번호가 다르고, 한 줄 이상이며, 같은 줄이 없다', () => {
  assert.equal(new Set(GUIDE_SECTIONS.map((g) => g.id)).size, GUIDE_SECTIONS.length)
  for (const g of GUIDE_SECTIONS) {
    assert.ok(g.title && g.steps.length > 0, g.id)
    assert.equal(new Set(g.steps).size, g.steps.length, g.id)
  }
})
