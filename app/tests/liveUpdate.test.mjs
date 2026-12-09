import test from 'node:test'
import assert from 'node:assert/strict'
import { buildLabel, decideUpdate, parseLatest, versionLabel } from '../src/lib/liveUpdate.ts'

const sum = 'a'.repeat(64)
const latest = { buildId: '20261210090000', version: '0.1.0', file: 'bundle-20261210090000.zip', checksum: sum, minNativeBuild: 2 }

test('서버 응답은 형식이 맞을 때만 받는다', () => {
  assert.deepEqual(parseLatest(latest), latest)
  assert.equal(parseLatest({ ...latest, minNativeBuild: undefined }).minNativeBuild, 1)
  assert.equal(parseLatest(null), null)
  assert.equal(parseLatest({ ...latest, buildId: '2026' }), null)
  assert.equal(parseLatest({ ...latest, file: '../evil.zip' }), null)
  assert.equal(parseLatest({ ...latest, file: 'https://example.com/bundle-20261210090000.zip' }), null)
  assert.equal(parseLatest({ ...latest, checksum: 'ABC' }), null)
  assert.equal(parseLatest({ ...latest, minNativeBuild: 0 }), null)
})

test('더 새 묶음이고 설치본이 받쳐 줄 때만 업데이트한다', () => {
  assert.equal(decideUpdate(latest, '20261209153012', 2), 'update')
  assert.equal(decideUpdate(latest, '20261210090000', 2), 'current') // 같은 묶음
  assert.equal(decideUpdate(latest, '20261211000000', 2), 'current') // 설치본이 더 새것(되돌리지 않는다)
  assert.equal(decideUpdate(latest, '20261209153012', 1), 'needs-store') // 네이티브가 낮다
  assert.equal(decideUpdate(latest, '20261209153012', NaN), 'needs-store')
  assert.equal(decideUpdate(latest, '20261209153012', 2, ['20261210090000']), 'failed-before')
  assert.equal(decideUpdate(latest, 'dev', 2), 'current') // 빌드 표시가 이상하면 건드리지 않는다
})

test('빌드 표시', () => {
  assert.equal(buildLabel('20261209153012', 0), '12.09 15:30')
  assert.equal(buildLabel('20261209153012', 540), '12.10 00:30') // 한국 시간
  assert.equal(buildLabel('dev'), 'dev')
  assert.equal(versionLabel('0.1.0', '20261209153012', 540), '0.1.0 (12.10 00:30)')
  assert.equal(versionLabel('', '20261209153012', 540), '(12.10 00:30)')
  assert.equal(parseLatest({ ...latest, version: '<b>' }).version, '')
})
