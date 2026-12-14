import test from 'node:test'
import assert from 'node:assert/strict'
import { concentration, filterEats, menuRanking, monthsOf, periodStart, renameMenu, rankPlaces, stalePlaces } from '../src/lib/stats.ts'
import { quickTimes, relativeDay } from '../src/lib/datetime.ts'
import { findVisited, likelyHere, placeFromCandidate, sortCandidates } from '../src/lib/places.ts'

const place = (id, type = 'restaurant', extra = {}) => ({ id, source: 'custom', publicId: null, kakaoPlaceId: null, placeUrl: null, name: id, type, lat: null, lng: null, address: null, ...extra })
let n = 0
const eat = (placeId, date, extra = {}) => ({ id: `e${++n}`, userId: 1, place: place(placeId, extra.type), eatenAt: new Date(date).toISOString(), rating: null, memo: null, menus: [], source: 'manual', ...extra })
const now = new Date(2026, 11, 8, 13, 0) // 2026-12-08 13:00 (현지)

test('기간: 이번 달은 1일부터, 3개월은 석 달 전 같은 날부터', () => {
  assert.deepEqual(periodStart('month', now), new Date(2026, 11, 1))
  assert.deepEqual(periodStart('3months', now), new Date(2026, 8, 8))
  assert.equal(periodStart('all', now), null)
})

test('필터: 기간과 유형을 함께 적용한다', () => {
  const eats = [eat('a', new Date(2026, 11, 2)), eat('b', new Date(2026, 10, 30)), eat('c', new Date(2026, 11, 3), { type: 'cafe' })]
  assert.deepEqual(filterEats(eats, { period: 'month', types: [], now }).map((e) => e.place.id), ['a', 'c'])
  assert.deepEqual(filterEats(eats, { period: 'month', types: ['cafe'], now }).map((e) => e.place.id), ['c'])
  assert.equal(filterEats(eats, { period: 'all', types: [], now }).length, 3)
})

test('랭킹: 횟수순, 같으면 최근에 간 곳이 앞', () => {
  const eats = [eat('a', '2026-12-01'), eat('a', '2026-12-02'), eat('b', '2026-12-03'), eat('b', '2026-12-05'), eat('c', '2026-12-07')]
  assert.deepEqual(rankPlaces(eats, 'count').map((s) => [s.place.id, s.count]), [['b', 2], ['a', 2], ['c', 1]])
  assert.deepEqual(rankPlaces(eats, 'recent').map((s) => s.place.id), ['c', 'b', 'a'])
})

test('랭킹: 평균 별점은 별점 있는 기록만으로 계산하고, 별점 없는 곳은 뒤로', () => {
  const eats = [eat('a', '2026-12-01', { rating: 5 }), eat('a', '2026-12-02', { rating: 4 }), eat('a', '2026-12-03'), eat('b', '2026-12-04'), eat('c', '2026-12-05', { rating: 3 })]
  const ranked = rankPlaces(eats, 'rating')
  assert.deepEqual(ranked.map((s) => s.place.id), ['a', 'c', 'b'])
  assert.equal(ranked[0].avgRating, 4.5)
  assert.equal(ranked[2].avgRating, null)
})

test('메뉴: 많이 먹은 순, 같으면 최근 것이 앞', () => {
  const eats = [eat('a', '2026-12-03', { menus: ['라면'] }), eat('a', '2026-12-02', { menus: ['김밥', '라면'] }), eat('a', '2026-12-01', { menus: ['김밥', '돈까스'] })]
  assert.deepEqual(menuRanking(eats), ['라면', '김밥', '돈까스'])
  assert.deepEqual(rankPlaces(eats)[0].topMenus, ['라면', '김밥', '돈까스'])
})

test('편중도: 18번 중 상위 3곳이 12번이면 67%', () => {
  const eats = []
  const add = (id, times) => { for (let i = 0; i < times; i++) eats.push(eat(id, '2026-12-01')) }
  add('a', 6); add('b', 4); add('c', 2); add('d', 2); add('e', 2); add('f', 1); add('g', 1)
  assert.deepEqual(concentration(rankPlaces(eats)), { total: 18, places: 7, topN: 3, topCount: 12, percent: 67 })
  assert.equal(concentration([]), null)
})

test('안 간 지 오래된 곳: 두 번 이상 갔고 30일 넘게 안 간 곳만', () => {
  const eats = [
    eat('old', new Date(2026, 9, 1)), eat('old', new Date(2026, 9, 5)), // 두 번, 두 달 전
    eat('once', new Date(2026, 9, 1)), // 한 번뿐
    eat('recent', new Date(2026, 11, 1)), eat('recent', new Date(2026, 9, 1)), // 최근에 감
  ]
  assert.deepEqual(stalePlaces(rankPlaces(eats), now).map((s) => s.place.id), ['old'])
})

test('날짜 표시와 빠른 선택', () => {
  assert.equal(relativeDay(new Date(2026, 11, 8, 9).toISOString(), now), '오늘')
  assert.equal(relativeDay(new Date(2026, 11, 7, 23).toISOString(), now), '어제')
  assert.equal(relativeDay(new Date(2026, 11, 4).toISOString(), now), '4일 전')
  assert.equal(relativeDay(new Date(2026, 10, 20).toISOString(), now), '11월 20일')
  assert.equal(relativeDay(new Date(2025, 10, 20).toISOString(), now), '2025년 11월 20일')
  // 13시에는 오늘 점심(12:30)이 "지금"과 한 시간도 차이 나지 않으므로 내놓지 않는다.
  assert.deepEqual(quickTimes(now).map((q) => q.label), ['지금', '어제 점심', '어제 저녁'])
  assert.deepEqual(quickTimes(new Date(2026, 11, 8, 21)).map((q) => q.label), ['지금', '오늘 점심', '오늘 저녁', '어제 점심', '어제 저녁'])
})

test('후보: 가 본 곳을 id 로 알아보고, 가 본 곳 먼저·가까운 순으로 정렬', () => {
  const places = [place('p1', 'restaurant', { kakaoPlaceId: '77' }), place('p2', 'cafe', { publicId: 'MA1' })]
  assert.equal(findVisited({ kakaoPlaceId: '77' }, places)?.id, 'p1')
  assert.equal(findVisited({ publicId: 'MA1', kakaoPlaceId: '99' }, places)?.id, 'p2')
  assert.equal(findVisited({ kakaoPlaceId: '1' }, places), undefined)
  const sorted = sortCandidates([{ n: 'far-new', visited: false, distance: 10 }, { n: 'visited-far', visited: true, distance: 200 }, { n: 'visited-near', visited: true, distance: 50 }])
  assert.deepEqual(sorted.map((s) => s.n), ['visited-near', 'visited-far', 'far-new'])
})

test('카카오에서만 찾은 곳: 주소는 저장하지 않고, 좌표는 그 자리면 기기 위치·멀리서면 검색한 가게 위치를 쓴다', () => {
  const candidate = { source: 'kakao', kakaoPlaceId: '77', placeUrl: 'https://place.map.kakao.com/77', name: '김밥천국', type: 'restaurant', lat: 37.5, lng: 127, address: '카카오 주소', distance: 20 }
  const near = placeFromCandidate(candidate, '김밥천국', { lat: 37.5002, lng: 127 })
  assert.equal(near.place.lat, 37.5002)
  assert.equal(near.place.address, null)
  assert.equal(near.payload.lat, undefined)
  assert.equal(near.payload.address, undefined)
  assert.equal(near.payload.hintLat, 37.5) // 공공데이터 짝 찾기용. 기기 위치가 없으면 서버가 이 값을 좌표로 쓴다
  const far = placeFromCandidate(candidate, '김밥천국', { lat: 37.6, lng: 127 })
  assert.equal(far.place.lat, 37.5)
  assert.equal(far.place.lng, 127)
  assert.equal(far.payload.hintLat, 37.5)
  assert.equal(placeFromCandidate({ ...candidate, lat: null, lng: null }, '김밥천국', null).place.lat, null)
  assert.equal(far.payload.deviceLat, undefined)
})

test('공공데이터에 있는 곳: 그 이름·주소·좌표를 저장하고 카카오 id 만 덧붙인다', () => {
  const candidate = { source: 'public', publicId: 'MA1', kakaoPlaceId: '77', name: '김밥천국 역삼점', type: 'restaurant', lat: 37.5, lng: 127, address: '서울', distance: 20 }
  const { place: saved, payload } = placeFromCandidate(candidate, '내가 고친 이름', null)
  assert.equal(saved.name, '김밥천국 역삼점')
  assert.equal(saved.lat, 37.5)
  assert.equal(payload.publicId, 'MA1')
  assert.equal(payload.kakaoPlaceId, '77')
})

test('지도 핀 크기: 많이 갈수록 커지고 10번에서 멈춘다', async () => {
  const { pinSize } = await import('../src/lib/mapLongPress.ts')
  assert.equal(pinSize(1), 34)
  assert.equal(pinSize(10), 60)
  assert.equal(pinSize(50), 60)
  assert.ok(pinSize(3) > pinSize(2))
})

test('메뉴별 횟수: 한 곳에서 먹은 메뉴를 각각 센다', async () => {
  const { menuCounts, menuCountText, rankPlaces } = await import('../src/lib/stats.ts')
  const eats = [eat('a', '2026-12-03', { menus: ['닭강정'] }), eat('a', '2026-12-02', { menus: ['고로케', '닭강정'] }), eat('a', '2026-12-01', { menus: ['닭강정', '떡볶이'] })]
  assert.deepEqual(menuCounts(eats), [{ name: '닭강정', count: 3 }, { name: '고로케', count: 1 }, { name: '떡볶이', count: 1 }])
  assert.equal(rankPlaces(eats)[0].count, 3) // 간 횟수는 기록 수
  assert.equal(menuCountText(rankPlaces(eats)[0].menus, 2), '닭강정 3번 · 고로케 1번')
})

test('메뉴 순위: 같은 이름이라도 곳이 다르면 따로, 한 기록의 여러 메뉴는 각각 한 번', async () => {
  const { rankMenus } = await import('../src/lib/stats.ts')
  const eats = [
    eat('market', '2026-12-05', { menus: ['닭강정', '고로케'], rating: 4 }),
    eat('market', '2026-12-04', { menus: ['닭강정'], rating: 5 }),
    eat('market', '2026-12-03', { menus: ['고로케'] }),
    eat('market', '2026-12-02', { menus: ['닭강정'] }),
    eat('other', '2026-12-06', { menus: ['닭강정'] }),
    eat('other', '2026-12-01'), // 메뉴를 안 적은 기록은 메뉴 순위에 없다
  ]
  const ranked = rankMenus(eats)
  assert.deepEqual(ranked.map((m) => [m.place.id, m.menu, m.count]), [['market', '닭강정', 3], ['market', '고로케', 2], ['other', '닭강정', 1]])
  assert.equal(ranked[0].avgRating, 4.5)
  assert.equal(rankMenus(eats, 'recent')[0].place.id, 'other')
})

test('메뉴 이름 고치기: 자리는 그대로, 이미 있는 이름이면 합친다', () => {
  assert.deepEqual(renameMenu(['김치찌게', '계란말이'], '김치찌게', '김치찌개'), ['김치찌개', '계란말이'])
  assert.deepEqual(renameMenu(['김치찌게', '김치찌개'], '김치찌게', '김치찌개'), ['김치찌개'])
  assert.deepEqual(renameMenu(['물회'], '없는 메뉴', '조개찜'), ['물회'])
})

test('기록이 있는 달: 최신순, 올해가 아니면 연도를 붙인다', () => {
  const eats = [eat('a', new Date(2026, 11, 8, 12)), eat('a', new Date(2026, 11, 1, 0, 30)), eat('b', new Date(2026, 9, 31, 23, 50)), eat('b', new Date(2025, 10, 7, 23))]
  assert.deepEqual(monthsOf(eats, now), [
    { key: '2026-12', label: '12월', count: 2 },
    { key: '2026-10', label: '10월', count: 1 },
    { key: '2025-11', label: '2025년 11월', count: 1 },
  ])
})

// ── 그룹별 핀 색 ──
import { GROUP_COLORS, groupColors, placeGroups } from '../src/lib/groupColors.ts'

test('그룹 색: 목록 순서대로 돌아가며, 모르는 그룹은 첫 색', () => {
  const color = groupColors(['g1', 'g2', 'g3'])
  assert.equal(color('g1'), GROUP_COLORS[0])
  assert.equal(color('g3'), GROUP_COLORS[2])
  assert.equal(color('없는그룹'), GROUP_COLORS[0])
  const many = Array.from({ length: GROUP_COLORS.length + 1 }, (_, i) => `g${i}`)
  assert.equal(groupColors(many)(`g${GROUP_COLORS.length}`), GROUP_COLORS[0])
  assert.equal(new Set(GROUP_COLORS).size, GROUP_COLORS.length)
})

test('장소의 색: 그 장소를 가장 최근에 기록한 그룹', () => {
  const eats = [
    { ...eat('a', '2026-12-01'), groupId: 'g1' }, { ...eat('a', '2026-12-05'), groupId: 'g2' }, { ...eat('a', '2026-12-03'), groupId: 'g1' },
    { ...eat('b', '2026-12-02'), groupId: 'g1' },
  ]
  assert.deepEqual([...placeGroups(eats)], [['a', 'g2'], ['b', 'g1']])
})

test('여기가 맞나요: 가 본 곳은 50m 안이면 묻는다', () => {
  const row = (name, distance, visited = false) => ({ name, distance, visited })
  assert.equal(likelyHere([row('새집', 10), row('단골', 45, true)])?.name, '단골')
  assert.equal(likelyHere([row('단골', 60, true), row('새집1', 40), row('새집2', 42)]), null)
  assert.equal(likelyHere([row('단골A', 40, true), row('단골B', 20, true)])?.name, '단골B')
})

test('여기가 맞나요: 처음 가는 곳은 30m 안이고 뚜렷이 가까울 때만 묻는다', () => {
  const row = (name, distance, visited = false) => ({ name, distance, visited })
  assert.equal(likelyHere([row('가', 12), row('나', 40)])?.name, '가')
  assert.equal(likelyHere([row('가', 12), row('나', 20)]), null) // 옆 가게와 비슷한 거리
  assert.equal(likelyHere([row('가', 35), row('나', 90)]), null) // 너무 멀다
  assert.equal(likelyHere([row('가', 12)])?.name, '가')
  assert.equal(likelyHere([row('가', null), row('나', null)]), null) // 좌표 없는 후보
  assert.equal(likelyHere([]), null)
})

test('여기가 맞나요: 위치 오차가 크면 묻지 않는다', () => {
  const rows = [{ name: '단골', distance: 10, visited: true }]
  assert.equal(likelyHere(rows, 80), null)
  assert.equal(likelyHere(rows, 20)?.name, '단골')
  assert.equal(likelyHere(rows, null)?.name, '단골')
})
