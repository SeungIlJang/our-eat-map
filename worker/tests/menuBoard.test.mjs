import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanMenuNames, parseModelReply } from '../src/lib/menuBoard.ts'

test('모델 답: 앞뒤에 다른 말이 붙어도 JSON 만 꺼낸다', () => {
  assert.deepEqual(parseModelReply('```json\n{"menus":["김치찌개"]}\n```'), { menus: ['김치찌개'] })
  assert.deepEqual(parseModelReply({ menus: [] }), { menus: [] })
  assert.equal(parseModelReply('메뉴가 없습니다'), null)
  assert.equal(parseModelReply('{"menus": ['), null)
})

test('메뉴 이름: 가격과 기호를 떼고, 빈 것·숫자뿐인 것·중복을 버린다', () => {
  assert.deepEqual(cleanMenuNames(['김치찌개 8,000원', '- 된장찌개 ₩9000', ' 제육볶음  ', '12,000', '', null, '김치찌개', 'Americano 4.5', '아이스 아메리카노(L)']),
    ['김치찌개', '된장찌개', '제육볶음', 'Americano', '아이스 아메리카노(L)'])
  assert.deepEqual(cleanMenuNames('김치찌개'), [])
  assert.equal(cleanMenuNames(Array.from({ length: 200 }, (_, i) => `메뉴${i}번`)).length, 80)
  assert.equal(cleanMenuNames(['가'.repeat(60)])[0].length, 40)
})
