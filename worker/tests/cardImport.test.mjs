import test from 'node:test'
import assert from 'node:assert/strict'
import { IMPORT_LIMITS, cleanQueries } from '../src/lib/cardImport.ts'

test('검색어: 빈 것·중복을 빼고 개수를 자른다', () => {
  assert.deepEqual(cleanQueries([' 탕탕 ', '탕탕', '', 3, '구운']), ['탕탕', '구운'])
  assert.equal(cleanQueries(Array.from({ length: 40 }, (_, i) => `가게${i}`)).length, IMPORT_LIMITS.queriesPerRequest)
  assert.deepEqual(cleanQueries('탕탕'), [])
})

import { overDailyLimit } from '../src/lib/cardImport.ts'

test('하루 제한: 올린 횟수와 찾은 가게 수', () => {
  assert.equal(overDailyLimit({ uploads: 0, queries: 0 }, true, 15), null)
  assert.equal(overDailyLimit({ uploads: IMPORT_LIMITS.uploadsPerDay - 1, queries: 100 }, true, 15), null)
  assert.match(overDailyLimit({ uploads: IMPORT_LIMITS.uploadsPerDay, queries: 100 }, true, 15), /하루에 5번까지/)
  // 이미 시작한 올리기의 나머지 묶음은 횟수 제한에 걸리지 않는다.
  assert.equal(overDailyLimit({ uploads: IMPORT_LIMITS.uploadsPerDay, queries: 100 }, false, 15), null)
  assert.equal(overDailyLimit({ uploads: 1, queries: IMPORT_LIMITS.queriesPerDay - 15 }, false, 15), null)
  assert.match(overDailyLimit({ uploads: 1, queries: IMPORT_LIMITS.queriesPerDay - 14 }, false, 15), /가게 수/)
})
