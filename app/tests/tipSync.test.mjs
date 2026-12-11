import test from 'node:test'
import assert from 'node:assert/strict'
import { pendingAfterSync } from '../src/lib/tipSync.ts'

const A = { on: true, tag: 'A' }, B = { on: false, tag: 'B' }

test('추천 설정 맞추기: 서버에 값이 있으면 서버 값을 쓴다', () => {
  assert.deepEqual(pendingAfterSync([{ id: 'g1', tipPref: B }], { g1: A }, []), { prefs: { g1: B }, upload: [] })
})

test('추천 설정 맞추기: 기기에서 바꾸고 못 올린 것은 기기 값을 두고 다시 올린다', () => {
  assert.deepEqual(pendingAfterSync([{ id: 'g1', tipPref: B }], { g1: A }, ['g1']), { prefs: { g1: A }, upload: ['g1'] })
})

test('추천 설정 맞추기: 예전에 기기에만 둔 설정은 서버로 올린다', () => {
  assert.deepEqual(pendingAfterSync([{ id: 'g1', tipPref: null }, { id: 'g2' }], { g1: A }, []), { prefs: { g1: A }, upload: ['g1'] })
})

test('추천 설정 맞추기: 나간 그룹의 설정은 버린다', () => {
  assert.deepEqual(pendingAfterSync([{ id: 'g1', tipPref: null }], { gone: A }, ['gone']), { prefs: {}, upload: [] })
})
