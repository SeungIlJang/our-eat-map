import test from 'node:test'
import assert from 'node:assert/strict'
import { monthsFromText, monthsToText, parseWish } from '../src/lib/wishes.ts'

test('담에먹자: 먹을 것만 적어도 된다', () => {
  assert.deepEqual(parseWish({ title: '  곱창 ' }), { spot: undefined, kind: 'later', title: '곱창', placeName: null, memo: null, months: [], doneAt: null })
  assert.throws(() => parseWish({ title: '   ' }))
  assert.throws(() => parseWish({ title: '가'.repeat(41) }))
})

test('담에먹자는 달을 보내도 저장하지 않는다', () => {
  assert.deepEqual(parseWish({ kind: 'later', title: '마라탕', months: [1, 2] }).months, [])
})

test('시즌먹자: 달을 하나 이상, 1~12, 겹치면 하나로, 작은 달부터', () => {
  assert.deepEqual(parseWish({ kind: 'season', title: '방어회', months: [12, 11, 1, 12] }).months, [1, 11, 12])
  assert.throws(() => parseWish({ kind: 'season', title: '방어회', months: [] }))
  assert.throws(() => parseWish({ kind: 'season', title: '방어회' }))
  assert.throws(() => parseWish({ kind: 'season', title: '방어회', months: [0] }))
  assert.throws(() => parseWish({ kind: 'season', title: '방어회', months: [13] }))
  assert.throws(() => parseWish({ kind: 'season', title: '방어회', months: ['3'] }))
})

test('먹은 날: 올바른 시각만, 미래는 안 된다', () => {
  assert.equal(parseWish({ title: '곱창', doneAt: '2026-12-01T03:00:00Z' }).doneAt, '2026-12-01T03:00:00.000Z')
  assert.equal(parseWish({ title: '곱창', doneAt: null }).doneAt, null)
  assert.throws(() => parseWish({ title: '곱창', doneAt: '어제' }))
  assert.throws(() => parseWish({ title: '곱창', doneAt: new Date(Date.now() + 3 * 86400000).toISOString() }))
})

test('달 저장 형식', () => {
  assert.equal(monthsToText([11, 12, 1]), '11,12,1')
  assert.equal(monthsToText([]), null)
  assert.deepEqual(monthsFromText('11,12,1'), [11, 12, 1])
  assert.deepEqual(monthsFromText(null), [])
})

test('지도 위치: 보내지 않으면 그대로 두고(undefined), null 이면 지우고, 좌표면 받는다', () => {
  assert.equal(parseWish({ title: '곱창' }).spot, undefined)
  assert.equal(parseWish({ title: '곱창', lat: null, lng: null }).spot, null)
  assert.deepEqual(parseWish({ title: '곱창', lat: 37.5, lng: 127.03 }).spot, { lat: 37.5, lng: 127.03 })
  assert.throws(() => parseWish({ title: '곱창', lat: '37.5', lng: 127 }))
  assert.throws(() => parseWish({ title: '곱창', lat: 137.5, lng: 127 }))
})
