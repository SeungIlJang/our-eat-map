import test from 'node:test'
import assert from 'node:assert/strict'
import { isDone, laterList, monthsUntil, seasonLabel, seasonList, seasonStart } from '../src/lib/wishes.ts'

const wish = (extra) => ({ id: 'w', groupId: 'g', userId: 1, kind: 'season', title: '방어회', placeName: null, memo: null, months: [11, 12, 1, 2], doneAt: null, createdAt: '2026-01-01T00:00:00.000Z', ...extra })
const at = (y, m, d = 15) => new Date(y, m - 1, d)

test('먹는 달 표시: 해를 넘기는 철, 떨어진 달, 1년 내내', () => {
  assert.equal(seasonLabel([11, 12, 1, 2]), '11~2월')
  assert.equal(seasonLabel([3, 4, 9]), '3~4월, 9월')
  assert.equal(seasonLabel([7]), '7월')
  assert.equal(seasonLabel([1, 2, 12]), '12~2월')
  assert.equal(seasonLabel([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), '1년 내내')
})

test('철의 시작: 해를 넘긴 1월에는 작년 11월 1일', () => {
  assert.deepEqual(seasonStart([11, 12, 1, 2], at(2027, 1)), new Date(2026, 10, 1))
  assert.deepEqual(seasonStart([11, 12, 1, 2], at(2026, 12)), new Date(2026, 10, 1))
  assert.equal(seasonStart([11, 12, 1, 2], at(2026, 6)), null)
})

test('철까지 남은 달', () => {
  assert.equal(monthsUntil([11, 12, 1, 2], at(2026, 12)), 0)
  assert.equal(monthsUntil([11, 12, 1, 2], at(2026, 9)), 2)
  assert.equal(monthsUntil([3], at(2026, 12)), 3)
})

test('시즌먹자: 이번 철에 먹은 것만 먹음으로 치고, 다음 해 철이 오면 다시 뜬다', () => {
  const eaten = wish({ doneAt: at(2026, 11, 20).toISOString() })
  assert.equal(isDone(eaten, at(2026, 12)), true)
  assert.equal(isDone(eaten, at(2027, 2)), true) // 같은 철(11~2월)
  assert.equal(isDone(eaten, at(2027, 6)), false) // 철이 아님
  assert.equal(isDone(eaten, at(2027, 11)), false) // 다음 철
})

test('담에먹자는 한 번 먹으면 끝', () => {
  assert.equal(isDone(wish({ kind: 'later', months: [], doneAt: at(2020, 1).toISOString() }), at(2026, 12)), true)
  assert.equal(isDone(wish({ kind: 'later', months: [] }), at(2026, 12)), false)
})

test('시즌먹자 순서: 지금 철·안 먹음 → 지금 철·먹음 → 곧 오는 순', () => {
  const list = seasonList([
    wish({ id: 'spring', title: '도다리쑥국', months: [3, 4] }),
    wish({ id: 'eaten', title: '굴', months: [12, 1], doneAt: at(2026, 12, 2).toISOString() }),
    wish({ id: 'now', title: '방어회' }),
    wish({ id: 'summer', title: '콩국수', months: [7, 8] }),
    wish({ id: 'later', kind: 'later', months: [] }),
  ], at(2026, 12))
  assert.deepEqual(list.map((v) => v.wish.id), ['now', 'eaten', 'spring', 'summer'])
  assert.deepEqual(list.map((v) => v.until), [0, 0, 3, 7])
})

test('담에먹자 순서: 안 먹은 것은 최근에 올린 순, 먹은 것은 따로', () => {
  const l = (id, createdAt, doneAt = null) => wish({ id, kind: 'later', months: [], createdAt, doneAt })
  const { open, done } = laterList([l('old', '2026-01-01T00:00:00Z'), l('new', '2026-06-01T00:00:00Z'), l('ate', '2026-03-01T00:00:00Z', '2026-07-01T00:00:00Z'), wish({ id: 's' })])
  assert.deepEqual(open.map((w) => w.id), ['new', 'old'])
  assert.deepEqual(done.map((w) => w.id), ['ate'])
})
