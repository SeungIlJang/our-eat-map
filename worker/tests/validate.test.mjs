import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePlace } from '../src/lib/validate.ts'

const id = '11111111-1111-4111-8111-111111111111'

test('장소 유형 고치기: 일부러 바꿨다고 보낸 때만 setType', () => {
  assert.equal(parsePlace({ id, name: '빅피처커피', type: 'cafe', setType: true }).setType, true)
  assert.equal(parsePlace({ id, name: '빅피처커피', type: 'cafe' }).setType, false)
  assert.equal(parsePlace({ id, name: '빅피처커피', type: 'cafe', setType: 'yes' }).setType, false)
})

test('장소 유형 고치기: 모르는 유형으로는 바꾸지 않는다', () => {
  const p = parsePlace({ id, name: '가게', type: 'bar', setType: true })
  assert.equal(p.type, 'etc')
  assert.equal(p.setType, false)
})
