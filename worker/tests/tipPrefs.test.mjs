import test from 'node:test'
import assert from 'node:assert/strict'
import { parseTipPref, readTipPref } from '../src/lib/tipPrefs.ts'

test('추천 설정: 평일 저녁 · 주말 하루 종일', () => {
  const pref = { on: true, weekday: { on: true, times: ['dinner'] }, weekend: { on: true, times: [] } }
  assert.deepEqual(parseTipPref(pref), pref)
})

test('추천 설정: 시간은 정해진 순서로, 안 받는 날의 시간은 지운다', () => {
  assert.deepEqual(
    parseTipPref({ on: true, weekday: { on: true, times: ['dinner', 'lunch', 'lunch'] }, weekend: { on: false, times: ['morning'] } }),
    { on: true, weekday: { on: true, times: ['lunch', 'dinner'] }, weekend: { on: false, times: [] } },
  )
})

test('추천 설정: 모양이 틀리면 받지 않는다', () => {
  assert.throws(() => parseTipPref(null))
  assert.throws(() => parseTipPref({ on: 'yes', weekday: { on: true, times: [] }, weekend: { on: true, times: [] } }))
  assert.throws(() => parseTipPref({ on: true, weekday: { on: true, times: ['night'] }, weekend: { on: true, times: [] } }))
  assert.throws(() => parseTipPref({ on: true, weekday: { on: true, times: [] } }))
})

test('추천 설정 읽기: 없거나 깨진 값은 null', () => {
  assert.equal(readTipPref(null), null)
  assert.equal(readTipPref('{'), null)
  assert.deepEqual(readTipPref('{"on":false,"weekday":{"on":true,"times":[]},"weekend":{"on":true,"times":[]}}'), { on: false, weekday: { on: true, times: [] }, weekend: { on: true, times: [] } })
})
