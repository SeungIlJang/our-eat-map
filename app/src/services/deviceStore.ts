// 기기 저장소: 기록 사본·보낼 것 목록·그룹 목록을 기기에 남긴다.
//
//  - 안드로이드 앱: 폰 안의 SQLite 파일(계정마다 하나, oem_<사용자번호>). 테이블은 lib/deviceSql.ts.
//  - PC 브라우저(개발용): 브라우저에는 SQLite 파일이 없어 예전처럼 localStorage 를 쓴다.
import { Capacitor } from '@capacitor/core'
import { DeviceTables, type EatsSnapshot, type GroupsSnapshot, type OutboxOp, type SqlDb, type WishesSnapshot } from '@/lib/deviceSql'

const eatsKey = (userId: number) => `oem_data_v1_${userId}`
const groupsKey = (userId: number) => `oem_groups_v1_${userId}`
const wishesKey = (userId: number) => `oem_wishes_v1_${userId}`
const readJson = <T>(key: string): Partial<T> => {
  try { return JSON.parse(localStorage.getItem(key) || '{}') } catch { return {} } // 깨진 저장분은 버리고 서버에서 다시 받는다
}
const emptyEats = <Op extends OutboxOp>(saved: Partial<EatsSnapshot<Op>>): EatsSnapshot<Op> => ({
  eats: Array.isArray(saved.eats) ? saved.eats : [],
  outbox: Array.isArray(saved.outbox) ? saved.outbox : [],
  lastSyncedAt: saved.lastSyncedAt ?? null,
})
const emptyGroups = (saved: Partial<GroupsSnapshot>): GroupsSnapshot => ({
  groups: Array.isArray(saved.groups) ? saved.groups : [],
  lastGroupId: saved.lastGroupId ?? null,
})

const emptyWishes = <Op extends OutboxOp>(saved: Partial<WishesSnapshot<Op>>): WishesSnapshot<Op> => ({
  wishes: Array.isArray(saved.wishes) ? saved.wishes : [],
  outbox: Array.isArray(saved.outbox) ? saved.outbox : [],
})

export const usesSqlite = Capacitor.isNativePlatform()

// ── SQLite (안드로이드) ──────────────────────────────────────────
let current: { userId: number; tables: Promise<DeviceTables> } | null = null
let queue: Promise<unknown> = Promise.resolve() // 쓰기는 한 줄로 세워 순서가 뒤바뀌지 않게 한다

async function openTables(userId: number): Promise<DeviceTables> {
  const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite')
  const sqlite = new SQLiteConnection(CapacitorSQLite)
  const name = `oem_${userId}`
  // 화면이 새로 고쳐져도(개발 중 리로드) 네이티브 쪽 연결은 남아 있을 수 있다.
  const consistent = (await sqlite.checkConnectionsConsistency()).result
  const exists = (await sqlite.isConnection(name, false)).result
  const connection = consistent && exists
    ? await sqlite.retrieveConnection(name, false)
    : await sqlite.createConnection(name, false, 'no-encryption', 1, false)
  await connection.open()
  const db: SqlDb = {
    exec: async (sql) => { await connection.execute(sql, true) },
    batch: async (statements) => { await connection.executeSet(statements.map((s) => ({ statement: s.sql, values: s.values })), true) },
    all: async (sql, values = []) => (await connection.query(sql, values)).values ?? [],
  }
  const tables = new DeviceTables(db)
  await tables.init()

  // 이전 버전이 localStorage 에 남긴 것이 있으면 한 번만 옮겨 온다(못 올린 기록이 사라지지 않게).
  if (!(await tables.flag('importedLocalStorage'))) {
    await tables.loadEats()
    await tables.loadGroups()
    if (localStorage.getItem(eatsKey(userId))) await tables.saveEats(emptyEats(readJson<EatsSnapshot>(eatsKey(userId))))
    if (localStorage.getItem(groupsKey(userId))) await tables.saveGroups(emptyGroups(readJson<GroupsSnapshot>(groupsKey(userId))))
    await tables.setFlag('importedLocalStorage')
    localStorage.removeItem(eatsKey(userId))
    localStorage.removeItem(groupsKey(userId))
  }
  return tables
}

function tablesFor(userId: number): Promise<DeviceTables> {
  if (current?.userId !== userId) current = { userId, tables: openTables(userId) }
  return current.tables
}

const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
  const run = queue.then(work, work)
  queue = run.catch(() => undefined)
  return run
}

// ── 공통 창구 ───────────────────────────────────────────────────
// 저장이 실패해도 화면은 계속 쓴다(다음 저장 때 다시 시도되고, 서버가 원본이다). 실패는 콘솔에 남긴다.
const warn = (what: string) => (error: unknown) => { console.warn(`device store: ${what} failed`, error) }

export const deviceStore = {
  async loadEats<Op extends OutboxOp>(userId: number): Promise<EatsSnapshot<Op>> {
    if (!usesSqlite) return emptyEats(readJson<EatsSnapshot<Op>>(eatsKey(userId)))
    try {
      return await enqueue(async () => (await tablesFor(userId)).loadEats<Op>())
    } catch (error) {
      warn('loadEats')(error)
      return emptyEats<Op>({})
    }
  },
  saveEats(userId: number, snapshot: EatsSnapshot): Promise<void> {
    if (!usesSqlite) {
      try { localStorage.setItem(eatsKey(userId), JSON.stringify(snapshot)) } catch (error) { warn('saveEats')(error) }
      return Promise.resolve()
    }
    // 반응형 객체를 그대로 넘기지 않게, 지금 시점의 값을 복사해 둔다.
    const copy = JSON.parse(JSON.stringify(snapshot)) as EatsSnapshot
    return enqueue(async () => (await tablesFor(userId)).saveEats(copy)).catch(warn('saveEats'))
  },
  async loadWishes<Op extends OutboxOp>(userId: number): Promise<WishesSnapshot<Op>> {
    if (!usesSqlite) return emptyWishes(readJson<WishesSnapshot<Op>>(wishesKey(userId)))
    try {
      return await enqueue(async () => (await tablesFor(userId)).loadWishes<Op>())
    } catch (error) {
      warn('loadWishes')(error)
      return emptyWishes<Op>({})
    }
  },
  saveWishes(userId: number, snapshot: WishesSnapshot): Promise<void> {
    if (!usesSqlite) {
      try { localStorage.setItem(wishesKey(userId), JSON.stringify(snapshot)) } catch (error) { warn('saveWishes')(error) }
      return Promise.resolve()
    }
    const copy = JSON.parse(JSON.stringify(snapshot)) as WishesSnapshot
    return enqueue(async () => (await tablesFor(userId)).saveWishes(copy)).catch(warn('saveWishes'))
  },
  async loadGroups(userId: number): Promise<GroupsSnapshot> {
    if (!usesSqlite) return emptyGroups(readJson<GroupsSnapshot>(groupsKey(userId)))
    try {
      return await enqueue(async () => (await tablesFor(userId)).loadGroups())
    } catch (error) {
      warn('loadGroups')(error)
      return emptyGroups({})
    }
  },
  saveGroups(userId: number, snapshot: GroupsSnapshot): Promise<void> {
    if (!usesSqlite) {
      try { localStorage.setItem(groupsKey(userId), JSON.stringify(snapshot)) } catch (error) { warn('saveGroups')(error) }
      return Promise.resolve()
    }
    const copy = JSON.parse(JSON.stringify(snapshot)) as GroupsSnapshot
    return enqueue(async () => (await tablesFor(userId)).saveGroups(copy)).catch(warn('saveGroups'))
  },
}
