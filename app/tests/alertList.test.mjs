import { test } from 'node:test'
import assert from 'node:assert/strict'
import { upcomingAlerts } from '../src/lib/alertList.ts'

const day = (on, times = []) => ({ on, times })
const work = { on: true, weekday: day(true, ['lunch']), weekend: day(false) }
const now = new Date(2026, 11, 15, 8, 0) // 화요일
const season = { id: 's1', kind: 'season', title: '방어', months: [12, 1, 2] }
const strawberry = { id: 's2', kind: 'season', title: '딸기', months: [3, 4] }

test('켜 둔 알림만 시각 순으로 모은다', () => {
  const list = upcomingAlerts({ tip: true, meal: true, season: false }, [work], [], [], now)
  assert.deepEqual(list.slice(0, 2).map((a) => `${a.kind} ${a.at.getHours()}:${a.at.getMinutes()}`), ['tip 11:30', 'meal 13:0'])
  assert.ok(list.every((a) => a.kind !== 'season'))
  assert.deepEqual(upcomingAlerts({ tip: false, meal: false, season: false }, [work], [], [season], now), [])
})

test('시즌 알림은 달마다 가장 가까운 한 번만', () => {
  const list = upcomingAlerts({ tip: false, meal: false, season: true }, [], [], [season, strawberry], now)
  assert.deepEqual(list.map((a) => `${a.at.getFullYear()}-${a.at.getMonth() + 1}`), ['2027-3', '2027-12'])
  assert.equal(list[0].title, '3월, 시즌먹자')
})

test('개수를 자른다', () => {
  assert.equal(upcomingAlerts({ tip: true, meal: true, season: false }, [work], [], [], now, 3).length, 3)
})
