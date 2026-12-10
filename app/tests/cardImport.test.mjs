import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanName, decide, findHeaderRow, guessColumns, kindOf, matchFormat, matchName, parseAmount, parseDateCell, parseTimeCell,
  planImport, readRows, rowKeys, spendIsNegative, strongMatch, uuidV5,
} from '../src/lib/cardImport.ts'

const place = (name, lat, lng, type = 'restaurant', id = name) => ({ source: 'kakao', kakaoPlaceId: id, name, type, lat, lng, address: null, distance: null })
const HOME = { lat: 37.5663, lng: 126.9106 }

test('날짜 읽기: 글자·엑셀 숫자·여덟 자리·두 자리 연도', () => {
  assert.deepEqual(parseDateCell('2026.02.21 18:59:54'), { y: 2026, m: 2, d: 21, time: [18, 59, 54] })
  assert.deepEqual(parseDateCell('2026-02-21'), { y: 2026, m: 2, d: 21, time: null })
  assert.deepEqual(parseDateCell('2026년 2월 21일'), { y: 2026, m: 2, d: 21, time: null })
  assert.deepEqual(parseDateCell('20260221'), { y: 2026, m: 2, d: 21, time: null })
  assert.deepEqual(parseDateCell(20260221), { y: 2026, m: 2, d: 21, time: null })
  assert.deepEqual(parseDateCell('26.02.21 09:05'), { y: 2026, m: 2, d: 21, time: [9, 5, 0] })
  assert.deepEqual(parseDateCell(46074), { y: 2026, m: 2, d: 21, time: null }) // 엑셀 날짜 숫자
  assert.deepEqual(parseDateCell(46074.75), { y: 2026, m: 2, d: 21, time: [18, 0, 0] })
  assert.equal(parseDateCell('가맹점명'), null)
  assert.equal(parseDateCell(12000), null) // 금액을 날짜로 읽지 않는다
  assert.equal(parseDateCell('2026.13.40'), null)
})

test('시각·금액 읽기', () => {
  assert.deepEqual(parseTimeCell('18:59:54'), [18, 59, 54])
  assert.deepEqual(parseTimeCell('185954'), [18, 59, 54])
  assert.deepEqual(parseTimeCell(0.5), [12, 0, 0])
  assert.equal(parseTimeCell('일시불'), null)
  assert.equal(parseAmount('12,000원'), 12000)
  assert.equal(parseAmount('-11,000'), -11000)
  assert.equal(parseAmount(-11000), -11000)
  assert.equal(parseAmount('일시불'), null)
})

const table = [
  ['카드 이용내역', null, null, null],
  ['조회기간: 2026.01.01 ~ 2026.12.31'],
  [],
  ['이용일자', '이용시간', '가맹점명', '이용금액', '할부'],
  ['2026.02.21', '18:59:54', '(주) 우이락 망원본', '11,000', '일시불'],
  ['2026.02.22', '12:10:00', '탕탕', 23000, '일시불'],
  ['합계', '', '', '34,000', ''],
]

test('제목 줄과 열 짐작', () => {
  assert.equal(findHeaderRow(table), 3)
  assert.deepEqual(guessColumns(table[3]), { dateHeader: '이용일자', timeHeader: '이용시간', merchantHeader: '가맹점명', amountHeader: '이용금액' })
  assert.deepEqual(guessColumns(['거래일시', '거래금액', '내용']), { dateHeader: '거래일시', timeHeader: '', merchantHeader: '내용', amountHeader: '거래금액' })
  assert.equal(findHeaderRow([['메모'], ['아무 내용']]), -1)
})

test('포맷 맞추기와 줄 읽기: 합계 줄은 건너뛰고, 시각이 없으면 낮 12시', () => {
  const formats = [
    { name: '다른카드', dateHeader: '승인일', timeHeader: '', merchantHeader: '가맹점', amountHeader: '' },
    { name: '우리카드', dateHeader: '이용일자', timeHeader: '이용시간', merchantHeader: '가맹점명', amountHeader: '이용금액' },
  ]
  const hit = matchFormat(table, formats)
  assert.equal(hit.format.name, '우리카드')
  assert.equal(hit.headerRow, 3)
  const rows = readRows(table, hit.headerRow, hit.format)
  assert.equal(rows.length, 2)
  assert.deepEqual([rows[0].name, rows[0].amount, rows[0].hasTime, rows[0].at.getHours()], ['(주) 우이락 망원본', 11000, true, 18])
  const noTime = readRows(table, 3, { dateHeader: '이용일자', timeHeader: '', merchantHeader: '가맹점명', amountHeader: '' })
  assert.deepEqual([noTime[0].hasTime, noTime[0].at.getHours(), noTime[0].amount], [false, 12, null])
  assert.equal(matchFormat(table, [formats[0]]), null)
})

const row = (name, amount = -10000, at = new Date(2026, 1, 21, 18, 59, 54)) => ({ at, hasTime: true, amount, name })

test('분류: 통장은 양수가 입금, 카드는 음수가 취소', () => {
  const bank = [row('탕탕', -1), row('구운', -1), row('이자', 5)]
  assert.equal(spendIsNegative(bank), true)
  assert.equal(kindOf(row('캐시백', 300), true), 'income')
  assert.equal(kindOf(row('탕탕', -23000), true), 'shop')
  const card = [row('탕탕', 23000), row('구운', 10000), row('탕탕', -23000)]
  assert.equal(spendIsNegative(card), false)
  assert.equal(kindOf(row('탕탕', -23000), false), 'income')
  assert.equal(kindOf(row('탕탕', 23000), false), 'shop')
  assert.equal(kindOf(row('쿠팡이츠'), true), 'delivery')
  assert.equal(kindOf(row('김철수'), true), 'person')
  assert.equal(kindOf(row('망원주차장'), true), 'notFood')
  assert.equal(kindOf({ ...row('탕탕'), amount: null }, false), 'shop')
})

test('이름 다듬기와 이름 비교', () => {
  assert.equal(cleanName('(주) 우이락 망원본'), '우이락 망원본')
  assert.equal(cleanName('씨유(CU)성산아리랑점'), 'CU 성산아리랑점')
  assert.equal(cleanName('우리바다수산 (성산'), '우리바다수산')
  assert.equal(matchName('우이락 망원본', '우이락 망원본점'), 'part')
  assert.equal(matchName('탕탕', '탕탕'), 'same')
  assert.equal(matchName('철길떡볶기', '철길떡볶이'), 'near')
  assert.equal(matchName('망원떡갈비', '스타벅스'), 'diff')
})

const result = (near, nation = near, nationTotal = nation.length) => ({ near, nation, nationTotal, error: false })
const base = { kind: 'shop', query: '탕탕', usedQuery: '탕탕', strong: null, anchor: HOME, away: false }

test('판정: 근처 한 곳은 바로 넣기, 여러 곳·먼 곳·비슷한 이름은 확인', () => {
  const near = place('탕탕', 37.567, 126.911)
  assert.equal(decide({ ...base, result: result([near]) }).verdict, 'ready')
  const many = decide({ ...base, result: result([near, place('탕탕', 37.57, 126.92, 'restaurant', 'b')]) })
  assert.equal(many.verdict, 'check')
  assert.equal(many.candidates.length, 2)
  assert.equal(many.place.kakaoPlaceId, '탕탕') // 가까운 순의 첫 곳
  const far = decide({ ...base, result: result([place('탕탕', 37.66, 126.91)]) })
  assert.equal(far.verdict, 'check')
  assert.match(far.why, /km 떨어져/)
  assert.equal(decide({ ...base, query: '철길떡볶기', usedQuery: '철길떡볶기', result: result([place('철길떡볶이', 37.567, 126.911)]) }).verdict, 'check')
  assert.equal(decide({ ...base, result: result([], [place('탕탕', 35.1, 129.0)], 3) }).why, '동네 근처에는 없고 다른 지역에서 검색됨')
})

test('판정: 넣지 않는 것', () => {
  assert.equal(decide({ ...base, kind: 'income', result: undefined }).verdict, 'skip')
  assert.equal(decide({ ...base, kind: 'delivery', result: undefined }).verdict, 'skip')
  assert.equal(decide({ ...base, result: result([]) }).why, '검색되지 않음(찍힌 이름이 간판과 다를 수 있음)')
  assert.equal(decide({ ...base, result: result([place('탕탕', 37.567, 126.911, 'etc')]) }).why, '음식점이 아닌 곳으로 검색됨')
  assert.equal(decide({ ...base, kind: 'person', query: '김철수', usedQuery: '김철수', result: result([place('김철수네', 37.567, 126.911)]) }).verdict, 'skip')
  assert.equal(decide({ ...base, kind: 'person', query: '이모네', usedQuery: '이모네', result: result([place('이모네', 37.567, 126.911)]) }).verdict, 'check')
  assert.equal(decide({ ...base, kind: 'notFood', result: result([place('탕탕', 37.567, 126.911)]) }).verdict, 'check')
  assert.match(decide({ ...base, result: { near: [], nation: [], nationTotal: 0, error: true } }).why, /검색 실패/)
})

test('전국에 한 곳뿐이면 확실: 멀어도 바로 넣는다', () => {
  const only = place('공가네감자옹심이', 38.07, 128.62)
  const res = result([], [only], 1)
  assert.equal(strongMatch('공가네감자옹심이', res).name, '공가네감자옹심이')
  assert.equal(strongMatch('공가네감자옹심이', result([], [only], 4)), null)
  assert.equal(decide({ ...base, query: '공가네감자옹심이', usedQuery: '공가네감자옹심이', result: res, strong: only }).verdict, 'ready')
})

test('전체 흐름: 여행 간 날의 가게는 여행지 근처에서 찾고, 잘린 이름은 줄여서 다시 찾는다', async () => {
  const yangyang = place('공가네감자옹심이', 38.07, 128.62)
  const beachCafe = place('바다카페', 38.08, 128.63, 'cafe')
  const homeShop = place('우리바다수산', 37.567, 126.911)
  const calls = []
  const search = async (queries, center) => {
    calls.push({ queries: [...queries], center })
    const away = Math.abs(center.lat - 38.07) < 0.05
    return new Map(queries.map((q) => [q, {
      error: false,
      near: q === '바다카페' && away ? [beachCafe] : q === '공가네감자옹심이' && away ? [yangyang] : q === '우리바다수' && !away ? [homeShop] : [],
      nation: q === '공가네감자옹심이' ? [yangyang] : q === '바다카페' ? [beachCafe, place('바다카페', 35.1, 129.0, 'cafe', 'c2')] : [],
      nationTotal: q === '공가네감자옹심이' ? 1 : q === '바다카페' ? 12 : 0,
    }]))
  }
  const trip = new Date(2026, 5, 20, 13, 0, 0)
  const rows = [
    row('공가네감자옹심이', -18000, trip),
    row('바다카페', -9000, new Date(2026, 5, 20, 15, 0, 0)),
    row('우리바다수산x', -30000, new Date(2026, 6, 1, 19, 0, 0)),
    row('이자', 12, new Date(2026, 6, 1, 0, 0, 0)),
  ]
  const items = await planImport(rows, HOME, search)
  assert.deepEqual(items.map((it) => it.decision.verdict), ['ready', 'ready', 'ready', 'skip'])
  assert.equal(items[1].decision.why, '여행지 근처에 한 곳')
  assert.equal(items[2].decision.why, '동네 근처에 한 곳 (잘린 이름으로 찾음)')
  assert.ok(calls.every((c) => c.queries.length > 0))
  assert.ok(!calls.some((c) => c.queries.includes('이자'))) // 입금은 찾지 않는다
})

test('기록 id: 같은 줄은 늘 같은 id, 같은 날 같은 가게 두 번은 다른 id', async () => {
  const keys = rowKeys([row('(주) 우이락 망원본', -11000), row('(주) 우이락 망원본', -11000), row('탕탕', null)])
  assert.equal(keys[0], 'eat:2026-02-21T18:59:54|-11000|(주) 우이락 망원본')
  assert.equal(keys[1], keys[0] + '#2')
  assert.equal(keys[2], 'eat:2026-02-21T18:59:54||탕탕')
  // 통장 내역을 처음 넣을 때 쓴 id 와 같다(같은 파일을 앱으로 다시 올려도 중복되지 않는다).
  assert.equal(await uuidV5(keys[0]), '8560cc23-964d-594e-9a5e-46ebc5433e3b')
})
