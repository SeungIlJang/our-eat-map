// 폰 안 SQLite 테이블 읽기·쓰기를 PC 의 실제 SQLite(node:sqlite, Node 22.5 이상)로 확인한다.
// Node 20 에는 node:sqlite 가 없어 건너뛴다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { DeviceTables } from '../src/lib/deviceSql.ts'

let DatabaseSync = null
try { ({ DatabaseSync } = await import('node:sqlite')) } catch { /* Node 20 */ }
const skip = DatabaseSync ? false : 'node:sqlite 가 없는 Node 버전'

/** 폰의 Capacitor SQLite 연결과 같은 모양으로 감싼다. 실행한 쓰기 문장 수를 센다. */
const open = (file = ':memory:') => {
  const raw = new DatabaseSync(file)
  const db = {
    writes: 0,
    exec: async (sql) => { raw.exec(sql) },
    batch: async (statements) => {
      raw.exec('BEGIN')
      try {
        for (const s of statements) { raw.prepare(s.sql).run(...s.values); db.writes += 1 }
        raw.exec('COMMIT')
      } catch (error) { raw.exec('ROLLBACK'); throw error }
    },
    all: async (sql, values = []) => raw.prepare(sql).all(...values).map((row) => ({ ...row })),
    raw,
  }
  return db
}

const place = (id, name) => ({ id, source: 'custom', publicId: null, kakaoPlaceId: null, placeUrl: null, name, type: 'restaurant', lat: 37.5, lng: 127, address: null })
const eat = (id, groupId, eatenAt, extra = {}) => ({ id, groupId, userId: 1, userName: '나', place: place('p1', '국밥집'), eatenAt, rating: 4.5, memo: null, menus: ['국밥'], source: 'manual', ...extra })
const group = (id, name) => ({ id, name, inviteCode: 'ABCD2345', createdBy: 1, members: [{ id: 1, name: '나', avatarUrl: null }] })

test('기록·보낼 것·마지막 동기화 시각을 저장하고 다시 읽는다', { skip }, async () => {
  const db = open()
  const tables = new DeviceTables(db)
  await tables.init()
  assert.deepEqual(await tables.loadEats(), { eats: [], outbox: [], lastSyncedAt: null })

  const a = eat('a', 'g1', '2026-12-01T03:00:00.000Z')
  const b = eat('b', 'g2', '2026-12-05T03:00:00.000Z', { menus: ['칼국수', '만두'], memo: '점심 특선' })
  const op = { seq: 1, id: 'b', kind: 'put', payload: { groupId: 'g2', menus: ['칼국수', '만두'] } }
  await tables.saveEats({ eats: [a, b], outbox: [op], lastSyncedAt: 1765000000000 })

  // 앱을 다시 켠 것처럼 새로 읽는다.
  const again = new DeviceTables(db)
  const loaded = await again.loadEats()
  assert.deepEqual(loaded.eats, [b, a]) // 최근 것부터
  assert.deepEqual(loaded.outbox, [op])
  assert.equal(loaded.lastSyncedAt, 1765000000000)
  // 찾기용 열에도 값이 들어 있다.
  assert.deepEqual({ ...db.raw.prepare('SELECT group_id, place_id FROM eats WHERE id = ?').get('b') }, { group_id: 'g2', place_id: 'p1' })
})

test('바뀐 행만 쓴다: 기록 한 건을 더하면 그 한 건과 보낼 것 한 건만 쓴다', { skip }, async () => {
  const db = open()
  const tables = new DeviceTables(db)
  await tables.init()
  await tables.loadEats()
  const many = Array.from({ length: 300 }, (_, i) => eat('e' + i, 'g1', new Date(Date.UTC(2026, 0, 1 + (i % 300))).toISOString()))
  await tables.saveEats({ eats: many, outbox: [], lastSyncedAt: 1 })
  db.writes = 0

  const added = eat('new', 'g1', '2026-12-08T03:00:00.000Z')
  await tables.saveEats({ eats: [added, ...many], outbox: [{ seq: 1, id: 'new', kind: 'put' }], lastSyncedAt: 1 })
  assert.equal(db.writes, 2)

  db.writes = 0
  await tables.saveEats({ eats: [added, ...many], outbox: [{ seq: 1, id: 'new', kind: 'put' }], lastSyncedAt: 1 })
  assert.equal(db.writes, 0) // 바뀐 것이 없으면 아무것도 쓰지 않는다
})

test('고치기·지우기·보낸 것 치우기가 그대로 반영된다', { skip }, async () => {
  const db = open()
  const tables = new DeviceTables(db)
  await tables.init()
  await tables.loadEats()
  const a = eat('a', 'g1', '2026-12-01T03:00:00.000Z')
  const b = eat('b', 'g1', '2026-12-02T03:00:00.000Z')
  await tables.saveEats({ eats: [a, b], outbox: [{ seq: 1, id: 'a', kind: 'put' }, { seq: 2, id: 'b', kind: 'put' }], lastSyncedAt: null })

  const edited = { ...a, rating: 2, groupId: 'g2' }
  await tables.saveEats({ eats: [edited], outbox: [{ seq: 3, id: 'b', kind: 'delete' }], lastSyncedAt: 5 })

  const loaded = await new DeviceTables(db).loadEats()
  assert.deepEqual(loaded.eats, [edited])
  assert.deepEqual(loaded.outbox, [{ seq: 3, id: 'b', kind: 'delete' }])
  assert.equal(loaded.lastSyncedAt, 5)
})

test('그룹은 정한 순서대로 읽히고, 기록 저장이 그룹 쪽 값을 지우지 않는다', { skip }, async () => {
  const db = open()
  const tables = new DeviceTables(db)
  await tables.init()
  await tables.loadEats()
  await tables.loadGroups()
  await tables.saveGroups({ groups: [group('g2', '점심 모임'), group('g1', '내 먹지도'), group('g3', '우리 집')], lastGroupId: 'g2' })
  await tables.saveEats({ eats: [eat('a', 'g1', '2026-12-01T03:00:00.000Z')], outbox: [], lastSyncedAt: 9 })
  await tables.saveGroups({ groups: [group('g3', '우리 집'), group('g2', '점심 모임')], lastGroupId: 'g3' }) // 순서 바꾸고 하나에서 나감

  const again = new DeviceTables(db)
  const groups = await again.loadGroups()
  assert.deepEqual(groups.groups.map((g) => g.name), ['우리 집', '점심 모임'])
  assert.equal(groups.lastGroupId, 'g3')
  assert.equal((await again.loadEats()).lastSyncedAt, 9)
})

test('옮겨 오기 표시는 한 번 찍으면 남는다', { skip }, async () => {
  const db = open()
  const tables = new DeviceTables(db)
  await tables.init()
  assert.equal(await tables.flag('importedLocalStorage'), false)
  await tables.setFlag('importedLocalStorage')
  await tables.loadEats()
  await tables.saveEats({ eats: [], outbox: [], lastSyncedAt: 3 })
  assert.equal(await new DeviceTables(db).flag('importedLocalStorage'), true)
})

test('한 묶음 저장 중 하나라도 실패하면 전부 되돌린다', { skip }, async () => {
  const db = open()
  const tables = new DeviceTables(db)
  await tables.init()
  await tables.loadEats()
  await tables.saveEats({ eats: [eat('a', 'g1', '2026-12-01T03:00:00.000Z')], outbox: [], lastSyncedAt: 1 })
  const broken = { ...eat('b', 'g1', '2026-12-02T03:00:00.000Z'), eatenAt: null } // eaten_at NOT NULL 위반
  await assert.rejects(tables.saveEats({ eats: [eat('c', 'g1', '2026-12-03T03:00:00.000Z'), broken], outbox: [], lastSyncedAt: 2 }))
  const loaded = await new DeviceTables(db).loadEats()
  assert.deepEqual(loaded.eats.map((e) => e.id), ['a'])
  assert.equal(loaded.lastSyncedAt, 1)
})

test('먹자 목록과 보낼 것을 저장하고 다시 읽는다(바뀐 것만 쓴다)', { skip }, async () => {
  const db = open()
  const tables = new DeviceTables(db)
  await tables.init()
  assert.deepEqual(await tables.loadWishes(), { wishes: [], outbox: [] })

  const wish = (id, title, extra = {}) => ({ id, groupId: 'g1', userId: 1, kind: 'later', title, placeName: null, memo: null, months: [], doneAt: null, createdAt: '2026-12-01T00:00:00.000Z', ...extra })
  const a = wish('a', '곱창')
  const b = wish('b', '방어회', { kind: 'season', months: [11, 12, 1, 2] })
  await tables.saveWishes({ wishes: [a, b], outbox: [{ seq: 1, id: 'a', kind: 'put' }] })
  assert.equal(db.writes, 3)

  // 하나만 바꾸면 그 행만 쓴다. 보낸 것은 지워진다.
  await tables.saveWishes({ wishes: [{ ...a, doneAt: '2026-12-08T00:00:00.000Z' }, b], outbox: [] })
  assert.equal(db.writes, 5)

  const again = new DeviceTables(db)
  const loaded = await again.loadWishes()
  assert.deepEqual(loaded.wishes.map((w) => [w.id, w.doneAt, w.months]).sort(), [['a', '2026-12-08T00:00:00.000Z', []], ['b', null, [11, 12, 1, 2]]])
  assert.deepEqual(loaded.outbox, [])
})
