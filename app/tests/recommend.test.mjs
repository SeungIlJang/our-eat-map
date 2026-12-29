import test from 'node:test'
import assert from 'node:assert/strict'
import { bokDays, foodDayOn, lunarDay, menuBases, menuKey, recommend } from '../src/lib/recommend.ts'

const place = (id) => ({ id, source: 'custom', publicId: null, kakaoPlaceId: null, placeUrl: null, name: id, type: 'restaurant', lat: null, lng: null, address: null })
let n = 0
const eat = (placeId, date, menus = []) => ({ id: `e${++n}`, userId: 1, groupId: 'g', place: place(placeId), eatenAt: date.toISOString(), rating: null, memo: null, menus, source: 'manual' })
const now = new Date(2026, 11, 10, 11, 30) // 2026-12-10 목요일
const daysAgo = (d, hour = 12) => new Date(2026, 11, 10 - d, hour)
const kinds = (list) => list.map((s) => s.kind)

test('메뉴 묶기: 띄어쓰기와 "찌게"를 같은 것으로 본다', () => {
  assert.equal(menuKey('된장 찌게'), menuKey('된장찌개'))
  assert.notEqual(menuKey('된장찌개'), menuKey('김치찌개'))
})

test('음식 관련 날: 복날·동지는 해마다 다르고, 삼겹살데이는 같은 날', () => {
  assert.equal(foodDayOn(new Date(2026, 6, 15)).name, '초복')
  assert.equal(foodDayOn(new Date(2027, 7, 9)).name, '말복')
  assert.equal(foodDayOn(new Date(2026, 11, 22)).food, '팥죽')
  assert.equal(foodDayOn(new Date(2029, 2, 3)).name, '삼겹살데이')
  assert.equal(foodDayOn(now), null)
})

test('먼 곳의 기록으로는 추천하지 않는다(서울에 있는데 제주에서 먹은 것을 권하지 않는다)', () => {
  const at = (id, lat, lng) => ({ ...place(id), lat, lng })
  const jeju = at('제주흑돼지', 33.4996, 126.5312)
  const seoul = at('강남국밥', 37.4979, 127.0276)
  const mk = (p, d, menus) => ({ ...eat(p.id, daysAgo(d), menus), place: p })
  // 같은 요일(목요일)에 제주에서 3번, 서울에서 2번.
  const eats = [mk(jeju, 7, ['흑돼지']), mk(jeju, 14, ['흑돼지']), mk(jeju, 21, ['흑돼지']), mk(seoul, 28, ['국밥']), mk(seoul, 35, ['국밥'])]
  const pick = (near) => recommend(eats, now, undefined, near).find((s) => s.kind === 'weekday')
  assert.equal(pick(null).place.name, '제주흑돼지')
  assert.equal(pick({ lat: 37.5665, lng: 126.978 }).place.name, '강남국밥')
  assert.equal(pick({ lat: 33.5, lng: 126.53 }).place.name, '제주흑돼지')
  // 근처에 기록이 없으면 먼 곳을 대신 권하지 않고 말을 하지 않는다.
  assert.equal(recommend(eats.slice(0, 3), now, undefined, { lat: 37.5665, lng: 126.978 }).length, 0)
})

test('기록이 적으면 아무 말도 하지 않는다', () => {
  assert.deepEqual(recommend([], now), [])
  assert.deepEqual(recommend([eat('a', daysAgo(7), ['비빔밥'])], now), [])
})

test('요일 습관: 같은 요일에 2번이면 말을 건다', () => {
  const [s] = recommend([eat('한식당', daysAgo(7), ['굴국밥']), eat('한식당', daysAgo(21), ['굴국밥'])], now)
  assert.equal(s.kind, 'weekday')
  assert.equal(s.menu, '굴국밥')
})

test('요일 습관: 최근 같은 요일에 여러 번 먹은 메뉴', () => {
  const eats = [7, 14, 21, 28].map((d) => eat('한식당', daysAgo(d), ['비빔밥']))
  const [s] = recommend(eats, now)
  assert.equal(s.kind, 'weekday')
  assert.equal(s.text, '최근 목요일에 비빔밥을 4번 드셨네요. 오늘도 드실 건가요?')
  assert.equal(s.place.id, '한식당')
  // 다른 요일에 먹은 것, 12주보다 오래된 것, 오늘 이미 적은 것은 세지 않는다.
  assert.deepEqual(recommend([eat('a', daysAgo(6), ['비빔밥']), eat('a', daysAgo(13), ['비빔밥']), eat('a', daysAgo(20), ['비빔밥'])], now), [])
  assert.deepEqual(recommend([eat('a', daysAgo(0, 9), ['비빔밥']), eat('a', daysAgo(7), ['비빔밥']), eat('a', daysAgo(91), ['비빔밥'])], now), [])
})

test('요일 습관: 메뉴를 안 적은 기록은 자주 간 곳으로 말한다', () => {
  const [s] = recommend([7, 14, 21].map((d) => eat('김밥집', daysAgo(d))), now)
  assert.equal(s.text, '최근 목요일에 김밥집에 3번 가셨네요. 오늘도 가실 건가요?')
})

test('쏠림: 한 달에 5번 넘게 먹으면, 요즘 안 먹은 다른 메뉴를 권한다', () => {
  const often = [1, 2, 4, 5, 8, 9].map((d) => eat('찌개집', daysAgo(d), [d % 2 ? '된장찌개' : '된장 찌게']))
  const old = [40, 50, 60].map((d) => eat('김치집', daysAgo(d), ['김치찌개']))
  const [s] = recommend([...often, ...old], now)
  assert.equal(s.kind, 'often')
  assert.equal(s.text, '최근 한 달간 된장찌개를 6번 드셨어요. 오늘은 김치찌개는 어떠세요?')
  assert.equal(s.sub, '김치집에서 3번 드셨어요.')
  // 권할 다른 메뉴가 없으면 다른 음식을 권한다.
  assert.equal(recommend(often, now)[0].text, '최근 한 달간 된장찌개를 6번 드셨어요. 오늘은 다른 음식은 어떠세요?')
  // 최근 2주 안에 먹은 메뉴는 권하지 않는다.
  assert.match(recommend([...often, eat('김치집', daysAgo(3), ['김치찌개']), eat('김치집', daysAgo(40), ['김치찌개'])], now)[0].text, /다른 음식은/)
})

test('음식 관련 날: 먹은 기록이 있으면 어디서 먹었는지, 전날에는 "내일은"', () => {
  const chobok = new Date(2026, 6, 15, 10)
  assert.equal(recommend([], chobok)[0].text, '오늘은 초복이에요. 삼계탕 어떠세요?')
  const mine = recommend([eat('토속촌', new Date(2025, 6, 20), ['삼계탕']), eat('토속촌', new Date(2025, 7, 9), ['한방 삼계탕'])], chobok)[0]
  assert.equal(mine.sub, '토속촌에서 2번 드셨어요.') // "한방 삼계탕"도 삼계탕으로 센다
  assert.equal(mine.text, '오늘은 초복이에요. 삼계탕 어떠세요?')
  assert.equal(mine.place.id, '토속촌')
  assert.equal(recommend([], new Date(2026, 11, 21, 10))[0].text, '내일은 동지예요. 팥죽 어떠세요?')
  assert.deepEqual(kinds(recommend([], new Date(2026, 2, 3))), ['day'])
})

// ── 날씨 ──
import { cellOf, eatWeatherKey, homeCell, localDay, missingWeather, weatherKind } from '../src/lib/weather.ts'

const RAIN = [63, 8, 3, 12]
const CLEAR = [1, 8, 0, 0]
const at = (placeId, lat, lng) => ({ ...place(placeId), lat, lng })
const eatAt = (p, date, menus = []) => ({ ...eat(p.id, date, menus), place: p })

test('날씨 가르기: 눈 → 비 → 더움 → 추움, 평범한 날은 없음', () => {
  assert.equal(weatherKind([73, 1, -3, 4]), 'snow')
  assert.equal(weatherKind(RAIN), 'rain')
  assert.equal(weatherKind([3, 12, 5, 0.4]), null)
  assert.equal(weatherKind([1, 31, 24, 0]), 'hot')
  assert.equal(weatherKind([1, 1.5, -6, 0]), 'cold')
  assert.equal(weatherKind(CLEAR), null)
  assert.equal(weatherKind(null), null)
})

test('칸과 열쇠: 좌표는 소수 한 자리로 뭉갠다. 좌표가 없는 가게는 날씨를 붙이지 않는다', () => {
  assert.equal(cellOf(37.4979, 127.0276), '37.5,127.0')
  assert.equal(eatWeatherKey(eatAt(at('a', 37.4979, 127.0276), new Date(2026, 11, 9, 19))), '37.5,127.0|2026-12-09')
  assert.equal(eatWeatherKey(eat('a', daysAgo(1))), null)
  assert.equal(localDay(new Date(2026, 0, 5, 23, 59)), '2026-01-05')
})

test('자주 먹는 동네: 최근 90일 기록이 가장 많은 칸', () => {
  const seoul = at('s', 37.5, 127.0), busan = at('b', 35.1, 129.0)
  const eats = [eatAt(seoul, daysAgo(3)), eatAt(seoul, daysAgo(5)), eatAt(busan, daysAgo(4)), ...[200, 210, 220].map((d) => eatAt(busan, daysAgo(d)))]
  assert.equal(homeCell(eats, now), '37.5,127.0')
  assert.equal(homeCell([eat('x', daysAgo(1))], now), null)
})

test('모르는 날씨 모으기: 칸별 날짜, 이미 아는 날과 오늘은 뺀다', () => {
  const seoul = at('s', 37.5, 127.0)
  const eats = [eatAt(seoul, daysAgo(0)), eatAt(seoul, daysAgo(1)), eatAt(seoul, daysAgo(1)), eatAt(seoul, daysAgo(2)), eat('x', daysAgo(3))]
  assert.deepEqual(missingWeather(eats, (k) => k.endsWith('2026-12-08'), now), [{ cell: '37.5,127.0', dates: ['2026-12-09'] }])
})

test('날씨 추천: 비 오는 날에 유난히 자주 먹은 메뉴', () => {
  const p = at('칼국수집', 37.5, 127.0), q = at('백반집', 37.5, 127.0)
  const rainy = new Set([3, 6, 12, 16].map((d) => localDay(daysAgo(d))))
  const eats = [...[3, 6, 12, 16].map((d) => eatAt(p, daysAgo(d), ['칼국수'])), ...[2, 4, 5, 8, 9, 10].map((d) => eatAt(q, daysAgo(d), ['백반']))]
  const weather = { today: RAIN, of: (e) => (rainy.has(localDay(e.eatenAt)) ? RAIN : CLEAR) }
  const s = recommend(eats, now, weather).find((v) => v.kind === 'weather')
  assert.equal(s.text, '오늘은 비가 와요. 비 오는 날에 칼국수를 4번 드셨네요. 오늘도 어떠세요?')
  assert.equal(s.place.id, '칼국수집')
  // 오늘이 평범한 날이거나 날씨를 모르면 날씨 추천은 없다.
  assert.equal(recommend(eats, now, { ...weather, today: CLEAR }).some((v) => v.kind === 'weather'), false)
  assert.equal(recommend(eats, now).some((v) => v.kind === 'weather'), false)
})

test('날씨 추천: 늘 먹는 메뉴는 날씨 탓으로 보지 않고, 기록이 모자라면 흔히 찾는 음식을 권한다', () => {
  const q = at('백반집', 37.5, 127.0)
  const eats = [2, 3, 4, 5, 6, 8, 9, 10].map((d) => eatAt(q, daysAgo(d), ['백반']))
  const rainy = new Set([3, 6, 9].map((d) => localDay(daysAgo(d))))
  const weather = { today: RAIN, of: (e) => (rainy.has(localDay(e.eatenAt)) ? RAIN : CLEAR) }
  assert.equal(recommend(eats, now, weather).find((v) => v.kind === 'weather').text, '오늘은 비가 오니 칼국수가 딱이네요.')
  const mine = recommend([...eats, eatAt(at('파전집', 37.5, 127.0), daysAgo(50), ['해물파전'])], now, weather).find((v) => v.kind === 'weather')
  assert.equal(mine.text, '오늘은 비가 오니 해물파전이 딱이네요.')
  assert.equal(mine.sub, '파전집에서 1번 드셨어요.')
  assert.equal(recommend([], now, { today: [1, 33, 25, 0], of: () => null })[0].text, '오늘은 더우니 냉면이 딱이네요.')
})

// ── 날짜 확인 · 메뉴 묶기 ──
const mdOf = (d) => `${d.getMonth() + 1}/${d.getDate()}`

test('복날: 달력과 맞는다(2024~2026년은 확인한 날짜)', () => {
  assert.deepEqual(bokDays(2024).map(mdOf), ['7/15', '7/25', '8/14'])
  assert.deepEqual(bokDays(2025).map(mdOf), ['7/20', '7/30', '8/9'])
  assert.deepEqual(bokDays(2026).map(mdOf), ['7/15', '7/25', '8/14'])
  assert.deepEqual(bokDays(2029).map(mdOf), ['7/19', '7/29', '8/8'])
  assert.equal(foodDayOn(new Date(2031, 6, 19)).name, '초복')
})

test('동지: 서울 시각 기준 날짜', () => {
  for (const [year, day] of [[2026, 22], [2028, 21], [2029, 21], [2030, 22], [2033, 21]]) assert.equal(foodDayOn(new Date(year, 11, day)).name, '동지')
  assert.equal(foodDayOn(new Date(2029, 11, 22)), null)
})

test('음력 날: 설날·정월대보름·추석', () => {
  assert.equal(lunarDay(new Date(2026, 1, 17)), '1-1')
  assert.equal(foodDayOn(new Date(2026, 1, 17)).food, '떡국')
  assert.equal(foodDayOn(new Date(2025, 0, 29)).name, '설날')
  assert.equal(foodDayOn(new Date(2026, 8, 25)).name, '추석')
  assert.equal(foodDayOn(new Date(2027, 8, 15)).name, '추석')
  assert.equal(foodDayOn(new Date(2027, 1, 21)).name, '정월대보름')
  // 2026년 3월 3일은 정월대보름이자 삼겹살데이: 음력 날이 먼저다.
  assert.equal(foodDayOn(new Date(2026, 2, 3)).name, '정월대보름')
  assert.equal(lunarDay(new Date(2025, 6, 30)), null) // 윤달
})

test('메뉴 묶기: 다르게 적은 말, 괄호, 양·크기를 같은 것으로 본다', () => {
  const same = (a, b) => assert.equal(menuKey(a), menuKey(b), `${a} = ${b}`)
  same('자장면', '짜장면'); same('돈가스', '돈까스'); same('떡볶기', '떡볶이'); same('아아', '아이스 아메리카노')
  same('짜장면 곱빼기', '짜장면'); same('삼겹살 2인분', '삼겹살'); same('탕수육(소)', '탕수육'); same('탕수육 대', '탕수육'); same('육계장', '육개장')
  assert.notEqual(menuKey('짜장면'), menuKey('짬뽕'))
  assert.equal(menuKey('대'), '대') // 뗄 것만 남으면 그대로 둔다
})

test('메뉴 묶기: 다른 메뉴 이름으로 끝나면 그 메뉴로 센다', () => {
  const base = menuBases(['된장찌개', '차돌된장찌개', '해물된장찌개', '김치찌개', '국밥', '돼지국밥'].map(menuKey))
  assert.equal(base(menuKey('차돌 된장찌게')), '된장찌개')
  assert.equal(base('김치찌개'), '김치찌개')
  assert.equal(base('돼지국밥'), '돼지국밥') // 두 글자짜리에는 묶지 않는다
  const eats = [...[1, 2, 4].map((d) => eat('찌개집', daysAgo(d), ['차돌된장찌개'])), ...[5, 8, 9].map((d) => eat('찌개집', daysAgo(d), ['된장 찌게']))]
  assert.match(recommend(eats, now)[0].text, /^최근 한 달간 된장 찌게를 6번 드셨어요/)
  // 대표 이름은 군더더기가 없는 짧은 이름
  const gukbap = [1, 2, 3, 5, 6].map((d) => eat('국밥집', daysAgo(d), [d % 2 ? '돼지국밥 특' : '돼지국밥']))
  assert.match(recommend(gukbap, now)[0].text, /^최근 한 달간 돼지국밥을 5번 드셨어요/)
})

// ── 그룹별 추천과 추천 설정 ──
import { recommendByGroup } from '../src/lib/recommend.ts'
import { DEFAULT_TIP_PREF, cleanTipPref, tipActive, tipPrefLabel } from '../src/lib/tipPrefs.ts'

test('추천 설정: 끄기, 평일과 주말을 따로', () => {
  const thuLunch = new Date(2026, 11, 10, 12, 30), thuNight = new Date(2026, 11, 10, 19, 0), satLunch = new Date(2026, 11, 12, 12, 30), satLate = new Date(2026, 11, 12, 23, 0)
  const day = (on, times = []) => ({ on, times })
  assert.equal(tipActive(DEFAULT_TIP_PREF, thuNight), true)
  assert.equal(tipActive({ ...DEFAULT_TIP_PREF, on: false }, thuLunch), false)
  const work = { on: true, weekday: day(true, ['lunch']), weekend: day(false) } // 직장: 평일 점심에만
  assert.equal(tipActive(work, thuLunch), true)
  assert.equal(tipActive(work, thuNight), false)
  assert.equal(tipActive(work, satLunch), false)
  assert.equal(tipActive(work, new Date(2026, 11, 10, 14, 0)), false) // 14시부터는 점심이 아니다
  const couple = { on: true, weekday: day(true, ['dinner']), weekend: day(true) } // 우리끼리: 평일 저녁, 주말 하루 종일
  assert.equal(tipActive(couple, thuLunch), false)
  assert.equal(tipActive(couple, thuNight), true)
  assert.equal(tipActive(couple, satLunch), true)
  assert.equal(tipActive(couple, satLate), true)
  assert.equal(tipPrefLabel(couple), '평일 저녁 · 주말 하루 종일')
  assert.equal(tipPrefLabel(work), '평일 점심')
  assert.equal(tipPrefLabel(DEFAULT_TIP_PREF), '매일 하루 종일')
  assert.equal(tipPrefLabel({ on: true, weekday: day(false), weekend: day(true, ['lunch', 'dinner']) }), '주말 점심·저녁')
  assert.equal(tipPrefLabel({ on: true, weekday: day(false), weekend: day(false) }), '끔')
  assert.equal(tipPrefLabel({ ...couple, on: false }), '끔')
  // 예전에 저장한 꼴(요일 하나 + 시간)도 읽는다.
  assert.deepEqual(cleanTipPref({ on: true, days: 'weekday', times: ['lunch', 'x'] }), work)
  assert.deepEqual(cleanTipPref({ weekday: { times: ['이상한값'] } }), DEFAULT_TIP_PREF)
})

test('그룹별 추천: 그룹마다 따로 세고, 받지 않는 그룹은 빼고, 그룹을 돌아가며 고른다', () => {
  const inGroup = (g, list) => list.map((e) => ({ ...e, groupId: g }))
  const work = inGroup('work', [7, 14, 21].map((d) => eat('구내식당', daysAgo(d), ['제육볶음'])))
  // 커플 그룹: 같은 요일에 1번뿐. 직장 기록과 합쳐 세면 안 된다.
  const couple = inGroup('couple', [7].map((d) => eat('파스타집', daysAgo(d), ['파스타'])))
  const groups = [{ id: 'couple', name: '우리끼리' }, { id: 'work', name: '끼리끼리' }]
  const all = recommendByGroup(groups, [...work, ...couple], now, undefined, () => true)
  assert.deepEqual(all.map((s) => [s.groupName, s.menu]), [['끼리끼리', '제육볶음']])
  assert.deepEqual(recommendByGroup(groups, [...work, ...couple], now, undefined, (id) => id !== 'work'), [])
  // 두 그룹 모두 추천이 있으면 한 그룹이 독차지하지 않는다.
  const more = [...work, ...inGroup('work', [1, 2, 3, 4, 5].map((d) => eat('국밥집', daysAgo(d), ['국밥']))), ...couple, ...inGroup('couple', [21].map((d) => eat('파스타집', daysAgo(d), ['파스타'])))]
  assert.deepEqual(recommendByGroup(groups, more, now, undefined, () => true, 2).map((s) => s.groupId), ['couple', 'work'])
  // 같은 말(기록 없이 권하는 음식)은 한 번만 한다.
  assert.equal(recommendByGroup(groups, [], new Date(2026, 6, 15, 10), undefined, () => true).length, 1)
})

test('추천은 음식점 기록으로만 한다(카페·편의점은 뺀다)', () => {
  const cafe = [7, 14, 21].map((d) => ({ ...eat('카페', daysAgo(d), ['아메리카노']), place: { ...place('카페'), type: 'cafe' } }))
  assert.deepEqual(recommend(cafe, now), [])
  const mixed = [...cafe, ...[7, 14].map((d) => eat('한식당', daysAgo(d), ['비빔밥']))]
  assert.equal(recommend(mixed, now)[0].menu, '비빔밥')
})
