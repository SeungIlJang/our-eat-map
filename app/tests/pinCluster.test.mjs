import test from 'node:test'
import assert from 'node:assert/strict'
import { clusterPins } from '../src/lib/pinCluster.ts'

const size = () => 40 // 지름 40px → 중심이 32px 안이면 겹침
const totals = (list) => list.map((c) => c.total).sort((a, b) => a - b)

test('핀 묶기: 떨어진 핀은 그대로', () => {
  const out = clusterPins([{ id: 'a', x: 0, y: 0, count: 1 }, { id: 'b', x: 100, y: 0, count: 3 }], size)
  assert.deepEqual(totals(out), [1, 3])
})

test('핀 묶기: 겹친 핀은 하나가 되고 숫자는 합', () => {
  const out = clusterPins([{ id: 'a', x: 0, y: 0, count: 1 }, { id: 'b', x: 10, y: 0, count: 2 }, { id: 'c', x: 5, y: 8, count: 4 }, { id: 'd', x: 200, y: 0, count: 1 }], size)
  assert.deepEqual(totals(out), [1, 7])
  assert.deepEqual(out.find((c) => c.total === 7).ids.sort(), ['a', 'b', 'c'])
})

test('핀 묶기: 줄줄이 놓인 핀은 묶은 원끼리 겹치지 않을 만큼만 묶는다', () => {
  const out = clusterPins([0, 25, 50, 75].map((x, i) => ({ id: 'p' + i, x, y: 0, count: 1 })), size)
  assert.deepEqual(totals(out), [2, 2])
  assert.deepEqual(out.map((c) => c.x).sort((m, n) => m - n), [12.5, 62.5])
})

test('핀 묶기: 자리는 횟수로 무게를 준 가운데', () => {
  const [c] = clusterPins([{ id: 'a', x: 0, y: 0, count: 3 }, { id: 'b', x: 20, y: 0, count: 1 }], size)
  assert.equal(c.x, 5)
})

test('핀 묶기: 고른 핀은 묶지 않는다', () => {
  const out = clusterPins([{ id: 'a', x: 0, y: 0, count: 1 }, { id: 'b', x: 5, y: 0, count: 2 }, { id: 'c', x: 8, y: 0, count: 4 }], size, new Set(['b']))
  assert.deepEqual(totals(out), [2, 5])
})

test('핀 묶기: 묶여서 커진 원이 옆 핀을 가리면 그것도 묶는다', () => {
  const grow = (n) => (n >= 5 ? 80 : 40)
  const out = clusterPins([{ id: 'a', x: 0, y: 0, count: 3 }, { id: 'b', x: 10, y: 0, count: 2 }, { id: 'c', x: 45, y: 0, count: 1 }], grow)
  assert.deepEqual(totals(out), [6])
})
