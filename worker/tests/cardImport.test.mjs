import test from 'node:test'
import assert from 'node:assert/strict'
import { IMPORT_LIMITS, cleanFormat, cleanQueries } from '../src/lib/cardImport.ts'

test('포맷 등록: 이름·날짜 열·가맹점 열이 있어야 하고, 없는 열은 빈 글자', () => {
  assert.deepEqual(cleanFormat({ name: ' 신한카드 ', dateHeader: '이용일자', merchantHeader: '가맹점명' }),
    { name: '신한카드', dateHeader: '이용일자', timeHeader: '', merchantHeader: '가맹점명', amountHeader: '' })
  assert.equal(cleanFormat({ name: '신한카드', dateHeader: '이용일자' }), null)
  assert.equal(cleanFormat({ name: '', dateHeader: '이용일자', merchantHeader: '가맹점명' }), null)
  assert.equal(cleanFormat({ name: '신한카드', dateHeader: '내용', merchantHeader: '내용' }), null)
  assert.equal(cleanFormat({ name: 'x'.repeat(50), dateHeader: 'a', merchantHeader: 'b' }).name.length, IMPORT_LIMITS.nameLength)
})

test('검색어: 빈 것·중복을 빼고 개수를 자른다', () => {
  assert.deepEqual(cleanQueries([' 탕탕 ', '탕탕', '', 3, '구운']), ['탕탕', '구운'])
  assert.equal(cleanQueries(Array.from({ length: 40 }, (_, i) => `가게${i}`)).length, IMPORT_LIMITS.queriesPerRequest)
  assert.deepEqual(cleanQueries('탕탕'), [])
})
