import test from 'node:test'
import assert from 'node:assert/strict'
import { makeInviteCode, normalizeInviteCode, parseGroupName } from '../src/routes/groups.ts'

test('초대 코드: 8자, 헷갈리는 글자(0 O 1 I L)가 없다', () => {
  for (let i = 0; i < 50; i++) assert.match(makeInviteCode(), /^[A-HJKMNP-Z2-9]{8}$/)
})

test('초대 코드 입력 정리: 소문자·공백·하이픈·링크 통째로 붙여도 코드만 남는다', () => {
  assert.equal(normalizeInviteCode(' abcd-efgh '), 'ABCDEFGH')
  assert.equal(normalizeInviteCode('http://localhost:5173/join/ABCD2345'), 'ABCD2345')
  assert.equal(normalizeInviteCode('com.oureatmap.app://join?code=abcd2345'), 'ABCD2345')
  assert.equal(normalizeInviteCode(null), '')
})

test('그룹 이름: 1~30자', () => {
  assert.equal(parseGroupName('  우리 가족 '), '우리 가족')
  assert.throws(() => parseGroupName(''))
  assert.throws(() => parseGroupName('가'.repeat(31)))
})
