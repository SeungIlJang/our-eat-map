import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupForTime, nextScope, timeLabel, timeSlot } from '../src/lib/timeScope.ts'

const day = (on, times = []) => ({ on, times })
// 실제 쓰는 설정과 같은 꼴: 직장 그룹은 평일 점심, 커플 그룹은 평일 저녁·주말 하루 종일.
const work = { id: 'work', pref: { on: true, weekday: day(true, ['lunch']), weekend: day(false) } }
const couple = { id: 'couple', pref: { on: true, weekday: day(true, ['dinner']), weekend: day(true) } }
const allDay = { id: 'solo', pref: { on: true, weekday: day(true), weekend: day(true) } }
const off = { id: 'off', pref: { on: false, weekday: day(true), weekend: day(true) } }
const groups = [work, couple]

// 2026-12-15 은 화요일, 12-19 는 토요일.
const tue = (h) => new Date(2026, 11, 15, h, 10)
const sat = (h) => new Date(2026, 11, 19, h, 10)

test('시간에 맞는 그룹이 하나면 그 그룹', () => {
  assert.equal(groupForTime(groups, tue(12)), 'work')
  assert.equal(groupForTime(groups, tue(19)), 'couple')
  assert.equal(groupForTime(groups, sat(12)), 'couple')
  assert.equal(groupForTime(groups, tue(15)), null) // 시간대 사이
  assert.equal(groupForTime([...groups, allDay], tue(12)), null) // 하루 종일 그룹과 겹치면 고르지 않는다
  assert.equal(groupForTime([work, off], tue(12)), 'work') // 추천을 끈 그룹은 세지 않는다
})

test('직접 고른 시간대 동안은 바꾸지 않고, 시간대가 바뀌면 다시 따른다', () => {
  const base = { current: 'couple', groups, enabled: true }
  assert.equal(nextScope({ ...base, now: tue(12), manualSlot: null }), 'work')
  assert.equal(nextScope({ ...base, now: tue(12), manualSlot: timeSlot(tue(11)) }), null) // 같은 점심
  assert.equal(nextScope({ ...base, now: tue(12), manualSlot: timeSlot(new Date(2026, 11, 14, 12)) }), 'work') // 어제 점심
  assert.equal(nextScope({ ...base, current: 'work', now: tue(19), manualSlot: timeSlot(tue(12)) }), 'couple')
})

test('바꿀 필요가 없으면 null', () => {
  const base = { groups, now: tue(12), manualSlot: null, enabled: true }
  assert.equal(nextScope({ ...base, current: 'work' }), null) // 이미 그 그룹
  assert.equal(nextScope({ ...base, current: 'all', enabled: false }), null) // 꺼 둠
  assert.equal(nextScope({ ...base, current: 'all', groups: [work] }), null) // 그룹이 하나뿐
  assert.equal(nextScope({ ...base, current: 'all' }), 'work') // 전체를 보고 있어도 바꾼다
})

test('시간대 값과 알림 문구', () => {
  assert.equal(timeSlot(tue(12)), '2026-12-15:lunch')
  assert.equal(timeSlot(tue(15)), '2026-12-15:after2')
  assert.equal(timeSlot(tue(23)), '2026-12-15:after3')
  assert.equal(timeSlot(tue(3)), '2026-12-15:after0')
  assert.equal(timeLabel(work.pref, tue(12)), '평일 점심')
  assert.equal(timeLabel(couple.pref, sat(12)), '주말')
})
