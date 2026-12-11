import test from 'node:test'
import assert from 'node:assert/strict'
import { WEATHER_LIMITS, archiveUrl, cleanCells, parseDaily, recentUrl, splitDates, todayKst } from '../src/lib/weather.ts'

const today = '2026-12-11'

test('오늘: 한국 시각으로 센다', () => {
  assert.equal(todayKst(Date.parse('2026-12-10T15:00:00Z')), '2026-12-11')
  assert.equal(todayKst(Date.parse('2026-12-10T14:59:00Z')), '2026-12-10')
})

test('요청 정리: 뭉갠 좌표 꼴만 받고, 미래·잘못된 날짜와 중복은 뺀다', () => {
  const cells = cleanCells([
    { cell: '37.5,127.0', dates: ['2026-12-01', '2026-12-01', '2026-12-12', '날짜', '1999-01-01', '2026-11-30'] },
    { cell: '37.51234,127.0', dates: ['2026-12-01'] },
    { cell: '97.5,127.0', dates: ['2026-12-01'] },
    { cell: '35.1,129.0', dates: [] },
  ], today)
  assert.deepEqual(cells, [{ cell: '37.5,127.0', lat: 37.5, lng: 127, dates: ['2026-11-30', '2026-12-01'] }])
  assert.deepEqual(cleanCells('x', today), [])
  const many = Array.from({ length: 20 }, (_, i) => ({ cell: `37.${i % 10},12${Math.floor(i / 10)}.0`, dates: [today] }))
  assert.equal(cleanCells(many, today).length, WEATHER_LIMITS.cellsPerRequest)
})

test('날짜 나누기: 90일 안쪽은 최근, 그보다 오래된 날은 과거', () => {
  assert.deepEqual(splitDates(['2026-07-01', '2026-09-12', '2026-12-11'], today), { recent: ['2026-09-12', '2026-12-11'], old: ['2026-07-01'] })
})

test('주소: 좌표와 날짜만 들어간다', () => {
  const cell = { cell: '37.5,127.0', lat: 37.5, lng: 127, dates: [] }
  assert.match(recentUrl(cell), /latitude=37\.5&longitude=127&.*past_days=92/)
  assert.match(archiveUrl(cell, '2026-07-01', '2026-07-03'), /start_date=2026-07-01&end_date=2026-07-03/)
})

test('응답 읽기: 값이 빈 날은 뺀다', () => {
  const days = parseDaily({ daily: { time: ['2026-12-10', '2026-12-11'], weather_code: [63, null], temperature_2m_max: [5.2, 6.8], temperature_2m_min: [2.5, 0.3], precipitation_sum: [12, 0] } })
  assert.deepEqual([...days], [['2026-12-10', [63, 5.2, 2.5, 12]]])
  assert.equal(parseDaily({}).size, 0)
})
