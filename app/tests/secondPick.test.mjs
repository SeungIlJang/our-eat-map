import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultSecondKind, rankSecond, secondAnchor } from '../src/lib/secondPick.ts'
import { dayKey, readTodayPick } from '../src/lib/todayPick.ts'

const now = new Date(2026, 11, 22, 20, 0)
const place = (id, name, lat = 37.5, extra = {}) => ({ id, source: 'kakao', type: 'restaurant', name, address: null, lat, lng: lat === null ? null : 127, ...extra })
const eat = (id, p, hoursAgo) => ({ id, groupId: 'g1', userId: 1, place: p, eatenAt: new Date(now.getTime() - hoursAgo * 3600_000).toISOString(), rating: null, memo: null, menus: [], source: 'manual' })
const cand = (id, name, distance, extra = {}) => ({ source: 'kakao', kakaoPlaceId: id, name, type: 'cafe', lat: 37.5, lng: 127, address: null, distance, ...extra })

test('2차의 기준: 3시간 안의 가장 최근 기록, 위치를 아는 가게만', () => {
  const eats = [eat('a', place('p1', '고깃집'), 5), eat('b', place('p2', '국밥집'), 2), eat('c', place('p3', '분식'), 1), eat('d', place('p4', '위치없음', null), 0.2)]
  assert.equal(secondAnchor(eats, now).id, 'c')
  assert.equal(secondAnchor([eats[0]], now), null)
  assert.equal(secondAnchor([eats[3]], now), null)
  assert.equal(secondAnchor([eat('f', place('p5', '내일'), -2)], now), null) // 앞날로 적은 기록
})

test('저녁·밤에는 술집, 낮에는 카페를 먼저', () => {
  assert.equal(defaultSecondKind(new Date(2026, 11, 22, 13, 0)), 'cafe')
  assert.equal(defaultSecondKind(new Date(2026, 11, 22, 19, 0)), 'bar')
  assert.equal(defaultSecondKind(new Date(2026, 11, 22, 1, 0)), 'bar')
})

test('먹자에 올린 곳 → 가 본 곳 → 처음인 곳, 같은 묶음은 가까운 순. 방금 먹은 가게는 뺀다', () => {
  const anchor = place('p1', '고깃집', 37.5, { kakaoPlaceId: 'k0' })
  const eats = [eat('a', anchor, 1), eat('b', place('p2', '단골 호프', 37.5, { kakaoPlaceId: 'k3' }), 200)]
  const wishes = [{ id: 'w1', kind: 'later', title: '하이볼', placeName: '새로운 바', doneAt: null }, { id: 'w2', kind: 'later', title: '맥주', placeName: '가까운 펍', doneAt: '2026-12-01T00:00:00Z' }]
  const list = rankSecond([cand('k0', '고깃집', 0), cand('k1', '가까운 펍', 50), cand('k2', '새로운 바', 300), cand('k3', '단골호프', 200), cand('k4', '먼 펍', 400)], eats, wishes, anchor)
  assert.deepEqual(list.map((i) => i.candidate.name), ['새로운 바', '단골호프', '가까운 펍', '먼 펍'])
  assert.equal(list[0].wished, true)
  assert.equal(list[1].visited.id, 'p2')
  assert.equal(rankSecond([cand('k1', 'a', 1), cand('k2', 'b', 2), cand('k5', 'c', 3)], [], [], anchor, 2).length, 2)
})

test('오늘 먹기로 한 곳: 처음 가는 가게(후보)도 기억한다', () => {
  const raw = JSON.stringify({ day: dayKey(now), title: '새로운 바', groupId: 'g1', place: null, candidate: cand('k2', '새로운 바', 300), menu: null, wishId: null })
  assert.equal(readTodayPick(raw, now).candidate.kakaoPlaceId, 'k2')
  assert.equal(readTodayPick(JSON.stringify({ day: dayKey(now), title: 'x', groupId: 'g1', place: null, candidate: { foo: 1 } }), now).candidate, null)
})
