import test from 'node:test'
import assert from 'node:assert/strict'
import { dayKey, readTodayPick } from '../src/lib/todayPick.ts'

const now = new Date(2026, 11, 11, 12, 30)
const place = { id: 'p1', source: 'custom', type: 'restaurant', name: '전주비빔밥', address: null, lat: 37.5, lng: 127 }
const saved = (over = {}) => JSON.stringify({ day: dayKey(now), title: '전주비빔밥', groupId: 'g1', place, menu: '비빔밥', wishId: null, ...over })

test('오늘 먹기로 한 곳: 오늘 정한 것은 그대로 읽는다', () => {
  const pick = readTodayPick(saved(), now)
  assert.equal(pick.title, '전주비빔밥')
  assert.equal(pick.place.id, 'p1')
  assert.equal(pick.menu, '비빔밥')
})

test('오늘 먹기로 한 곳: 날이 바뀌면 사라진다', () => {
  assert.equal(readTodayPick(saved(), new Date(2026, 11, 12, 0, 5)), null)
})

test('오늘 먹기로 한 곳: 가게 없이 먹을 것만 정할 수 있다', () => {
  const pick = readTodayPick(saved({ title: '팥죽', place: null, menu: '팥죽', wishId: 'w1' }), now)
  assert.equal(pick.place, null)
  assert.equal(pick.wishId, 'w1')
})

test('오늘 먹기로 한 곳: 없거나 깨진 값은 null', () => {
  assert.equal(readTodayPick(null, now), null)
  assert.equal(readTodayPick('{', now), null)
  assert.equal(readTodayPick(saved({ title: '' }), now), null)
})
