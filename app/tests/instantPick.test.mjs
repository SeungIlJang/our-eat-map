import test from 'node:test'
import assert from 'node:assert/strict'
import { instantPicks, slotOf } from '../src/lib/instantPick.ts'

const now = new Date(2026, 11, 11, 12, 30) // 금요일 점심
const place = (id, name) => ({ id, source: 'custom', type: 'restaurant', name, address: null, lat: 37.5, lng: 127 })
const eat = (id, p, daysAgo, hour, extra = {}) => {
  const d = new Date(now); d.setDate(d.getDate() - daysAgo); d.setHours(hour, 0, 0, 0)
  return { id, groupId: 'g1', userId: 1, place: p, eatenAt: d.toISOString(), rating: null, memo: null, menus: [], source: 'manual', ...extra }
}
const wish = (id, kind, extra = {}) => ({ id, groupId: 'g1', userId: 1, kind, title: id, placeName: null, memo: null, months: [], doneAt: null, createdAt: now.toISOString(), ...extra })
const fixed = () => 0 // 섞지 않고 점수 순서 그대로

test('시간대: 아침·점심·저녁·그 밖', () => {
  assert.deepEqual([7, 12, 19, 2].map((h) => slotOf(new Date(2026, 0, 1, h))), ['morning', 'lunch', 'dinner', 'other'])
})

test('바로 추천: 지금 시간대에 자주 간 곳이 앞에 온다', () => {
  const A = place('a', '점심집'), B = place('b', '저녁집')
  const eats = [eat('1', A, 5, 12), eat('2', A, 9, 12), eat('3', B, 6, 19), eat('4', B, 10, 19)]
  const out = instantPicks(eats, [], now, fixed)
  assert.equal(out[0].title, '점심집')
  assert.equal(out[0].reason, '점심에 자주 간 곳이에요')
  assert.equal(out[1].title, '저녁집')
})

test('바로 추천: 어제·오늘 간 곳과 별점이 낮은 곳은 뺀다', () => {
  const A = place('a', '어제간집'), B = place('b', '별로인집'), C = place('c', '괜찮은집')
  const eats = [eat('1', A, 1, 12), eat('2', B, 20, 12, { rating: 2 }), eat('3', C, 20, 12, { rating: 4 })]
  assert.deepEqual(instantPicks(eats, [], now, fixed).map((p) => p.title), ['괜찮은집'])
})

test('바로 추천: 별점이 없는 곳도 빠지지 않고, 여러 번 간 곳은 별점 4점짜리 한 번 간 곳보다 앞선다', () => {
  const A = place('a', '별점없는단골'), B = place('b', '별점4한번'), C = place('c', '별점없는한번')
  const eats = [eat('1', A, 5, 19), eat('2', A, 8, 19), eat('3', A, 11, 19), eat('4', A, 13, 19), eat('5', B, 6, 19, { rating: 4 }), eat('6', C, 7, 19)]
  assert.deepEqual(instantPicks(eats, [], now, fixed).map((p) => p.title), ['별점없는단골', '별점4한번', '별점없는한번'])
})

test('바로 추천: 가게 설명에 많이 먹은 메뉴·횟수·마지막 날', () => {
  const A = place('a', '국밥집')
  const out = instantPicks([eat('1', A, 3, 12, { menus: ['돼지국밥'] }), eat('2', A, 8, 12, { menus: ['돼지국밥'] })], [], now, fixed)
  assert.equal(out[0].menu, '돼지국밥')
  assert.equal(out[0].sub, '돼지국밥 · 2번 · 마지막 3일 전')
})

test('바로 추천: 안 먹은 담에먹자와 지금이 철인 시즌먹자가 들어간다', () => {
  const wishes = [wish('곱창', 'later'), wish('방어', 'season', { months: [12, 1] }), wish('전어', 'season', { months: [9, 10] }), wish('먹은것', 'later', { doneAt: now.toISOString() })]
  const out = instantPicks([], wishes, now, fixed)
  assert.deepEqual(out.map((p) => p.title), ['방어', '곱창'])
  assert.equal(out[1].reason, '담에먹자에 올려 둔 거예요')
})

test('바로 추천: 아무것도 없으면 빈 목록', () => {
  assert.deepEqual(instantPicks([], [], now, fixed), [])
})

test('바로 추천: 가게는 음식점만 고른다', () => {
  const cafe = { ...place('c', '카페'), type: 'cafe' }, store = { ...place('s', '편의점'), type: 'convenience' }
  const eats = [eat('1', cafe, 5, 12), eat('2', store, 6, 12), eat('3', place('r', '국밥집'), 7, 12)]
  assert.deepEqual(instantPicks(eats, [], now, fixed).map((p) => p.title), ['국밥집'])
})

test('바로 추천: 기준 자리에서 30km 넘게 떨어진 곳은 뺀다(서울에 있는데 제주 가게를 권하지 않는다)', () => {
  const seoul = { lat: 37.5665, lng: 126.978 }
  const jeju = { ...place('j', '제주흑돼지'), lat: 33.4996, lng: 126.5312 }
  const gangnam = { ...place('g', '강남국밥'), lat: 37.4979, lng: 127.0276 }
  const unknown = { ...place('u', '위치모름집'), lat: null, lng: null }
  const eats = [eat('1', jeju, 20, 12, { rating: 5 }), eat('2', gangnam, 6, 12), eat('3', unknown, 7, 12)]
  const wishes = [wish('제주갈치', 'later', { lat: 33.25, lng: 126.56 }), wish('마라탕', 'later')]
  const titles = (near) => instantPicks(eats, wishes, now, fixed, 8, near).map((p) => p.title).sort()
  assert.deepEqual(titles(seoul), ['강남국밥', '마라탕', '위치모름집'])
  // 기준 자리를 모르면 지역을 가리지 않는다.
  assert.deepEqual(titles(null), ['강남국밥', '마라탕', '위치모름집', '제주갈치', '제주흑돼지'])
  // 제주에 있으면 제주 것이 나온다.
  assert.deepEqual(titles({ lat: 33.5, lng: 126.53 }), ['마라탕', '위치모름집', '제주갈치', '제주흑돼지'])
})
