import test from 'node:test'
import assert from 'node:assert/strict'
import { distanceMeters, findPublicMatch, kakaoToCandidate, mergeCandidates, namesMatch, publicToCandidate } from '../src/lib/places.ts'
import { parseEat, parsePlace } from '../src/lib/validate.ts'

const origin = { lat: 37.5, lng: 127.0 }
// 위도 0.0001도 ≈ 11m
const pub = (id, name, dLat = 0) => ({ source: 'public', publicId: id, name, type: 'restaurant', lat: 37.5 + dLat, lng: 127.0, address: '서울', distance: Math.round(dLat * 111000) })
const kakao = (id, name, dLat = 0, type = 'restaurant') => ({ source: 'kakao', kakaoPlaceId: id, placeUrl: `https://place.map.kakao.com/${id}`, name, type, lat: 37.5 + dLat, lng: 127.0, address: '카카오 주소', distance: Math.round(dLat * 111000) })

test('거리 계산: 위도 0.001도는 약 111m', () => {
  assert.ok(Math.abs(distanceMeters(37.5, 127, 37.501, 127) - 111) < 1)
})

test('이름 비교: 띄어쓰기·"점" 차이는 같은 가게로 본다', () => {
  assert.ok(namesMatch('스타벅스 강남역점', '스타벅스강남역'))
  assert.ok(namesMatch('김밥천국', '김밥천국 역삼점'))
  assert.ok(!namesMatch('김밥천국', '맘스터치'))
  assert.ok(!namesMatch('a', 'ab')) // 한 글자는 비교하지 않는다
})

test('공공데이터 짝 찾기: 이름이 같아도 60m 넘게 떨어지면 다른 가게', () => {
  assert.equal(findPublicMatch('김밥천국', 37.5, 127, [pub('P1', '김밥천국', 0.0003)])?.publicId, 'P1')
  assert.equal(findPublicMatch('김밥천국', 37.5, 127, [pub('P1', '김밥천국', 0.001)]), null)
})

test('후보 합치기: 짝이 있으면 공공데이터 값으로 저장하고 카카오 id 만 덧붙인다', () => {
  const merged = mergeCandidates(
    [],
    [pub('P1', '김밥천국 역삼점', 0.0002), pub('P2', '혼자있는집', 0.0004)],
    [kakao('111', '김밥천국', 0.0002), kakao('222', '카페온리', 0.0001, 'cafe')],
  )
  // 카카오 결과가 있으면 짝 없는 공공데이터(혼자있는집)는 목록에 넣지 않는다.
  assert.deepEqual(merged.map((m) => m.name), ['카페온리', '김밥천국 역삼점'])
  const both = merged[1]
  assert.equal(both.displayName, '김밥천국') // 목록에는 카카오 표기, 저장은 공공데이터 이름
  assert.equal(both.source, 'public')
  assert.equal(both.address, '서울') // 카카오 주소가 아니다
  assert.equal(both.kakaoPlaceId, '111')
  assert.equal(merged[0].source, 'kakao')
})

test('후보 합치기: 공공데이터 한 건이 카카오 두 건과 중복으로 묶이지 않는다', () => {
  const merged = mergeCandidates([], [pub('P1', '김밥천국')], [kakao('1', '김밥천국'), kakao('2', '김밥천국')])
  assert.equal(merged.filter((m) => m.publicId === 'P1').length, 1)
  assert.equal(merged.length, 2)
})

test('후보 합치기: 카카오 결과가 없으면(키 없음·장애) 공공데이터만으로 후보를 낸다', () => {
  const merged = mergeCandidates([], [pub('P1', '김밥천국'), pub('P2', '혼자있는집', 0.0004)], [])
  assert.deepEqual(merged.map((m) => m.name), ['김밥천국', '혼자있는집'])
})

test('카카오 응답 변환: 분류 코드로 유형을 정한다', () => {
  const c = kakaoToCandidate({ id: '9', place_name: '빽다방', category_group_code: 'CE7', x: '127.0', y: '37.5', distance: '42', place_url: 'http://place.map.kakao.com/9', road_address_name: '도로명' }, origin)
  assert.equal(c.type, 'cafe')
  assert.equal(c.distance, 42)
  assert.equal(kakaoToCandidate({ id: '9', place_name: 'x', x: 'a', y: 'b' }), null)
})

test('공공데이터 응답 변환: 지점명을 붙이고 카페를 구분한다', () => {
  const c = publicToCandidate({ bizesId: 'MA1', bizesNm: '이디야', brchNm: '역삼점', indsMclsNm: '비알코올', indsSclsNm: '카페', lon: 127.0, lat: 37.5, rdnmAdr: '도로명' }, origin)
  assert.equal(c.name, '이디야 역삼점')
  assert.equal(c.type, 'cafe')
  assert.equal(c.distance, 0)
})

test('기록 검증: 별점은 0.5 단위, 메뉴는 중복 제거', () => {
  const eat = parseEat({ eatenAt: '2026-12-01T03:00:00Z', rating: 4.5, menus: ['김밥', ' 김밥 ', '라면', ''] })
  assert.deepEqual(eat.menus, ['김밥', '라면'])
  assert.equal(eat.rating, 4.5)
  assert.equal(parseEat({ eatenAt: '2026-12-01T03:00:00Z' }).rating, null)
  assert.throws(() => parseEat({ eatenAt: '2026-12-01T03:00:00Z', rating: 4.3 }))
  assert.throws(() => parseEat({ eatenAt: '2026-12-01T03:00:00Z', rating: 0 }))
  assert.throws(() => parseEat({ eatenAt: '언제' }))
})

test('장소 검증: 카카오 링크가 아닌 주소는 버리고, 좌표가 틀리면 비운다', () => {
  const p = parsePlace({ name: '노점', type: 'market', lat: 999, lng: 1, placeUrl: 'https://evil.example/x', kakaoPlaceId: 'abc' })
  assert.equal(p.position, null)
  assert.equal(p.placeUrl, null)
  assert.equal(p.kakaoPlaceId, null)
  assert.equal(p.type, 'market')
  assert.throws(() => parsePlace({ name: '' }))
})

// 아래 이름들은 실제 카카오·공공데이터에서 나온 표기 차이다(scripts/match-lab.mjs 로 확인).
test('이름 비교: 띄어쓰기 위치·어순·법인명이 달라도 같은 가게로 본다', async () => {
  const { nameSimilarity } = await import('../src/lib/places.ts')
  for (const [kakaoName, publicName] of [
    ['빽다방 강남역지하도점', '빽다방지하도점 강남역'],
    ['컴포즈커피 강남역사점', '컴포즈커피사점 강남역'],
    ['공차 강남역점', '공차강남역점 코리아'],
    ['CU 강남푸르지오점', '씨유강남 푸르지오점'],
    ['GS25 강남본점', '지에스25강남 본점'],
    ['세븐일레븐 강남역TGI점', '세븐강남역TGI점주 코리아'],
    ['메가MGC커피 서면3호점', '메가엠지씨커피서면 3호점'],
    ['애슐리퀸즈 홍대점', '이랜드이츠애슐리퀸즈 홍대점'],
  ]) assert.ok(nameSimilarity(kakaoName, publicName) >= 0.75, `${kakaoName} / ${publicName}: ${nameSimilarity(kakaoName, publicName)}`)
})

test('이름 비교: 같은 건물이라 지점명만 같은 다른 가게는 묶지 않는다', async () => {
  const { nameSimilarity } = await import('../src/lib/places.ts')
  assert.equal(nameSimilarity('강다짐 강남역지하상가점', '더벤티강남역지하 상가점'), 0)
  assert.equal(nameSimilarity('디저트39 카카오판교아지트점', '레드텅부티크카카오판교아지트점'), 0)
})

test('짝 찾기: 이름이 거의 같으면 100m 까지, 덜 같으면 바로 그 자리(40m)일 때만', () => {
  assert.equal(findPublicMatch('공차 강남역점', 37.5, 127, [pub('P1', '공차강남역점 코리아', 0.0007)])?.publicId, 'P1') // 78m
  assert.equal(findPublicMatch('공차 강남역점', 37.5, 127, [pub('P1', '공차강남역점 코리아', 0.0011)]), null) // 122m
  assert.equal(findPublicMatch('와플대학 홍대캠퍼스', 37.5, 127, [pub('P1', '유한푸드팜와플대학 홍대점', 0.0001)])?.publicId, 'P1') // 덜 같지만 11m
  assert.equal(findPublicMatch('와플대학 홍대캠퍼스', 37.5, 127, [pub('P1', '유한푸드팜와플대학 홍대점', 0.0006)]), null) // 67m
})

test('후보 합치기: 같은 상호의 두 지점은 각자 이름이 더 맞는 쪽과 묶인다', () => {
  const merged = mergeCandidates(
    [],
    [pub('P-R', '스타벅스 강남R', 0.0002), pub('P-M', '스타벅스 몬테소리', 0.0001)],
    [kakao('1', '스타벅스 몬테소리점', 0.0002, 'cafe'), kakao('2', '스타벅스 강남R점', 0.0001, 'cafe')],
  )
  assert.equal(merged.find((m) => m.kakaoPlaceId === '1').publicId, 'P-M')
  assert.equal(merged.find((m) => m.kakaoPlaceId === '2').publicId, 'P-R')
})

test('공공데이터 응답 변환: 편의점 소분류는 편의점 유형', () => {
  const c = publicToCandidate({ bizesId: 'MA2', bizesNm: '지에스25강남', brchNm: '본점', indsMclsNm: '종합 소매', indsSclsNm: '편의점', indsSclsCd: 'G20405', lon: 127.0, lat: 37.5 }, origin)
  assert.equal(c.type, 'convenience')
})

// ── 2차 추천 ──
import { categoryLeaf, pickSecond, secondKindOf } from '../src/lib/places.ts'

test('2차 추천: 카카오 분류로 술집·디저트·카페를 가린다', () => {
  assert.equal(secondKindOf('음식점 > 술집 > 호프,요리주점'), 'bar')
  assert.equal(secondKindOf('음식점 > 간식 > 제과,베이커리'), 'dessert')
  assert.equal(secondKindOf('음식점 > 카페 > 커피전문점 > 스타벅스'), 'cafe')
  assert.equal(secondKindOf('음식점 > 한식 > 국밥'), null)
  assert.equal(categoryLeaf('음식점 > 술집 > 호프,요리주점'), '호프,요리주점')
})

test('2차 추천: 종류에 맞는 것만, 같은 가게는 한 번, 가까운 순', () => {
  const doc = (id, name, category, distance) => ({ id, place_name: name, category_name: category, x: '127.0', y: '37.5', distance: String(distance) })
  const docs = [
    doc('1', '먼 호프', '음식점 > 술집 > 호프,요리주점', 400),
    doc('2', '국밥집', '음식점 > 한식 > 국밥', 50),
    doc('3', '가까운 이자카야', '음식점 > 술집 > 일본식주점', 120),
    doc('3', '가까운 이자카야', '음식점 > 술집 > 일본식주점', 120),
    doc('4', '너무 먼 바', '음식점 > 술집 > 칵테일바', 900),
    doc('5', '빵집', '음식점 > 간식 > 제과,베이커리', 80),
  ]
  const origin = { lat: 37.5, lng: 127.0 }
  assert.deepEqual(pickSecond(docs, 'bar', origin, 500).map((c) => c.name), ['가까운 이자카야', '먼 호프'])
  assert.equal(pickSecond(docs, 'bar', origin, 500)[0].category, '일본식주점')
  assert.deepEqual(pickSecond(docs, 'dessert', origin, 500).map((c) => c.name), ['빵집'])
  assert.deepEqual(pickSecond(docs, 'cafe', origin, 500).map((c) => c.name), ['빵집']) // 카페는 디저트 분류도 함께
})
