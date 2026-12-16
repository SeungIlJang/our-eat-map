import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tipAlerts, tipAlertText, TIP_ID_MIN, TIP_ID_MAX } from '../src/lib/tipNotify.ts'
import { mealAlerts } from '../src/lib/mealNotify.ts'

const day = (on, times = []) => ({ on, times })
const work = { on: true, weekday: day(true, ['lunch']), weekend: day(false) }
const couple = { on: true, weekday: day(true, ['dinner']), weekend: day(true) }
// 2026-12-15 화요일 08:00
const now = new Date(2026, 11, 15, 8, 0)
const fmt = (a) => `${a.at.getMonth() + 1}/${a.at.getDate()} ${a.at.getHours()}:${String(a.at.getMinutes()).padStart(2, '0')}`

test('추천 설정의 시간대가 시작될 즈음에 알린다(하루 종일은 점심·저녁)', () => {
  const alerts = tipAlerts([work, couple], [], now)
  assert.deepEqual(alerts.slice(0, 4).map(fmt), ['12/15 11:30', '12/15 17:30', '12/16 11:30', '12/16 17:30'])
  assert.equal(alerts.length, 14)
  assert.equal(new Set(alerts.map((a) => a.id)).size, alerts.length)
  assert.ok(alerts.every((a) => a.id >= TIP_ID_MIN && a.id <= TIP_ID_MAX))
})

test('지난 시각, 이미 먹은 시간대, 끈 그룹은 뺀다', () => {
  assert.equal(fmt(tipAlerts([work], [], new Date(2026, 11, 15, 12, 0))[0]), '12/16 11:30')
  assert.equal(fmt(tipAlerts([work], [new Date(2026, 11, 15, 11, 10)], now)[0]), '12/16 11:30')
  assert.deepEqual(tipAlerts([{ ...work, on: false }], [], now), [])
  assert.deepEqual(tipAlerts([], [], now), [])
})

test('식사 알림과 번호가 겹치지 않고, 문구에 시간대가 들어간다', () => {
  const tips = new Set(tipAlerts([work, couple], [], now).map((a) => a.id))
  assert.ok(mealAlerts([work, couple], [], now).every((a) => !tips.has(a.id)))
  assert.equal(tipAlertText('lunch').title, '점심 뭐 먹지?')
})
