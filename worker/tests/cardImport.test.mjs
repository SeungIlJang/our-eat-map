import test from 'node:test'
import assert from 'node:assert/strict'
import { IMPORT_LIMITS, cleanQueries } from '../src/lib/cardImport.ts'

test('검색어: 빈 것·중복을 빼고 개수를 자른다', () => {
  assert.deepEqual(cleanQueries([' 탕탕 ', '탕탕', '', 3, '구운']), ['탕탕', '구운'])
  assert.equal(cleanQueries(Array.from({ length: 40 }, (_, i) => `가게${i}`)).length, IMPORT_LIMITS.queriesPerRequest)
  assert.deepEqual(cleanQueries('탕탕'), [])
})
