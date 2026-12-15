import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mealAlerts, mealAlertText, MEAL_ID_MIN, MEAL_ID_MAX } from '../src/lib/mealNotify.ts'

const day = (on, times = []) => ({ on, times })
const work = { on: true, weekday: day(true, ['lunch']), weekend: day(false) }
const couple = { on: true, weekday: day(true, ['dinner']), weekend: day(true) }
// 2026-12-15 화요일 08:00
const now = new Date(2026, 11, 15, 8, 0)
const fmt = (a) => `${a.at.getMonth() + 1}/${a.at.getDate()} ${a.at.getHours()}:${String(a.at.getMinutes()).padStart(2, '0')}`

test('그룹 설정의 시간대마다, 하루 종일은 점심·저녁에 묻는다', () => {
  const alerts = mealAlerts([work, couple], [], now)
  assert.deepEqual(alerts.slice(0, 10).map(fmt), [
    '12/15 13:00', '12/15 19:30', // 화
    '12/16 13:00', '12/16 19:30',
    '12/17 13:00', '12/17 19:30',
    '12/18 13:00', '12/18 19:30',
    '12/19 13:00', '12/19 19:30', // 토: 커플 그룹 하루 종일
  ])
  assert.equal(alerts.length, 14)
  assert.equal(new Set(alerts.map((a) => a.id)).size, alerts.length)
  assert.ok(alerts.every((a) => a.id >= MEAL_ID_MIN && a.id <= MEAL_ID_MAX))
})

test('지난 시각과 이미 기록한 시간대는 빼고, 끈 그룹은 세지 않는다', () => {
  const at14 = new Date(2026, 11, 15, 14, 0)
  assert.equal(fmt(mealAlerts([work], [], at14)[0]), '12/16 13:00') // 오늘 점심은 지났다
  const ateLunch = [new Date(2026, 11, 15, 12, 20)]
  assert.equal(fmt(mealAlerts([work], ateLunch, now)[0]), '12/16 13:00') // 오늘 점심은 기록했다
  assert.equal(mealAlerts([{ ...work, on: false }], [], now).length, 0)
  assert.equal(mealAlerts([], [], now).length, 0)
})

test('알림 문구', () => {
  assert.equal(mealAlertText('lunch').title, '점심 맛있게 드셨나요?')
})
