// 폰 안 SQLite 파일의 테이블과 읽기·쓰기.
//
// 서버(D1)가 원본이고, 이 파일은 오프라인에서도 보고 기록할 수 있게 하는 사본 + 아직 못 올린 변경(outbox)이다.
// SQLite 를 실제로 여는 부분(Capacitor 플러그인)과 분리해 두어, 같은 SQL 을 PC 의 SQLite 로 테스트할 수 있다.
import type { Eat, Group, Wish } from '@/types'

/** SQLite 연결이 해 줘야 하는 최소한의 일. */
export interface SqlDb {
  exec(sql: string): Promise<void>
  /** 여러 문장을 한 트랜잭션으로 실행한다(전부 되거나 전부 안 되거나). */
  batch(statements: { sql: string; values: unknown[] }[]): Promise<void>
  all(sql: string, values?: unknown[]): Promise<Record<string, unknown>[]>
}

export interface OutboxOp { seq: number; id: string }
export interface EatsSnapshot<Op extends OutboxOp = OutboxOp> { eats: Eat[]; outbox: Op[]; lastSyncedAt: number | null }
export interface WishesSnapshot<Op extends OutboxOp = OutboxOp> { wishes: Wish[]; outbox: Op[] }
export interface GroupsSnapshot { groups: Group[]; lastGroupId: string | null }

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS eats (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  place_id TEXT NOT NULL,
  eaten_at TEXT NOT NULL,
  data TEXT NOT NULL            -- 기록 전체(JSON). 위 열들은 찾기·정렬용이다.
);
CREATE INDEX IF NOT EXISTS idx_eats_group ON eats(group_id, eaten_at);
CREATE INDEX IF NOT EXISTS idx_eats_place ON eats(place_id);
CREATE TABLE IF NOT EXISTS outbox (
  seq INTEGER PRIMARY KEY,      -- 보낼 순서
  eat_id TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  position INTEGER NOT NULL,    -- 내가 정한 그룹 순서
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS wishes (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL            -- 먹자 목록 한 건(JSON)
);
CREATE TABLE IF NOT EXISTS wish_outbox (
  seq INTEGER PRIMARY KEY,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
`

type Statement = { sql: string; values: unknown[] }

/** 지난번에 저장한 내용과 비교해, 바뀐 행만 쓰고 없어진 행만 지우는 문장을 만든다. */
function diff(table: string, keyColumn: string, columns: string[], saved: Map<string, string>, rows: { key: string; values: unknown[] }[]): Statement[] {
  const statements: Statement[] = []
  const next = new Map<string, string>()
  const sql = `INSERT OR REPLACE INTO ${table}(${[keyColumn, ...columns].join(',')}) VALUES(${['?', ...columns.map(() => '?')].join(',')})`
  for (const row of rows) {
    const signature = JSON.stringify(row.values)
    next.set(row.key, signature)
    if (saved.get(row.key) !== signature) statements.push({ sql, values: [row.key, ...row.values] })
  }
  for (const key of saved.keys()) if (!next.has(key)) statements.push({ sql: `DELETE FROM ${table} WHERE ${keyColumn} = ?`, values: [key] })
  saved.clear()
  for (const [key, signature] of next) saved.set(key, signature)
  return statements
}

export class DeviceTables {
  private eats = new Map<string, string>()
  private outbox = new Map<string, string>()
  private groups = new Map<string, string>()
  private wishes = new Map<string, string>()
  private wishOutbox = new Map<string, string>()
  private meta = new Map<string, string>()
  private readonly db: SqlDb

  constructor(db: SqlDb) { this.db = db }

  async init() { await this.db.exec(SCHEMA) }

  private async readMeta(key: string): Promise<string | null> {
    const rows = await this.db.all('SELECT value FROM meta WHERE key = ?', [key])
    return rows.length ? (rows[0].value as string | null) : null
  }
  private metaStatements(values: Record<string, string | null>): Statement[] {
    return diff('meta', 'key', ['value'], this.meta, Object.entries(values).map(([key, value]) => ({ key, values: [value] })))
  }

  async loadEats<Op extends OutboxOp>(): Promise<EatsSnapshot<Op>> {
    const [eatRows, opRows, synced] = await Promise.all([
      this.db.all('SELECT id, group_id, place_id, eaten_at, data FROM eats ORDER BY eaten_at DESC'),
      this.db.all('SELECT seq, eat_id, data FROM outbox ORDER BY seq'),
      this.readMeta('lastSyncedAt'),
    ])
    this.eats = new Map(eatRows.map((r) => [String(r.id), JSON.stringify([r.group_id, r.place_id, r.eaten_at, r.data])]))
    this.outbox = new Map(opRows.map((r) => [String(r.seq), JSON.stringify([r.eat_id, r.data])]))
    this.meta.set('lastSyncedAt', JSON.stringify([synced]))
    return {
      eats: eatRows.map((r) => JSON.parse(String(r.data)) as Eat),
      outbox: opRows.map((r) => JSON.parse(String(r.data)) as Op),
      lastSyncedAt: synced === null ? null : Number(synced),
    }
  }

  /** 기록 사본과 보낼 것 목록을 한 트랜잭션으로 저장한다. 기록을 남기자마자 앱이 꺼져도 보낼 것이 사라지지 않는다. */
  async saveEats(snapshot: EatsSnapshot) {
    const statements = [
      ...diff('eats', 'id', ['group_id', 'place_id', 'eaten_at', 'data'], this.eats,
        snapshot.eats.map((e) => ({ key: e.id, values: [e.groupId ?? '', e.place.id, e.eatenAt, JSON.stringify(e)] }))),
      ...diff('outbox', 'seq', ['eat_id', 'data'], this.outbox,
        snapshot.outbox.map((op) => ({ key: String(op.seq), values: [op.id, JSON.stringify(op)] }))),
      ...this.metaStatements({ ...this.currentMeta(), lastSyncedAt: snapshot.lastSyncedAt === null ? null : String(snapshot.lastSyncedAt) }),
    ]
    if (statements.length) await this.db.batch(statements)
  }

  async loadGroups(): Promise<GroupsSnapshot> {
    const [rows, last] = await Promise.all([
      this.db.all('SELECT id, position, data FROM groups ORDER BY position'),
      this.readMeta('lastGroupId'),
    ])
    this.groups = new Map(rows.map((r) => [String(r.id), JSON.stringify([r.position, r.data])]))
    this.meta.set('lastGroupId', JSON.stringify([last]))
    return { groups: rows.map((r) => JSON.parse(String(r.data)) as Group), lastGroupId: last }
  }

  async saveGroups(snapshot: GroupsSnapshot) {
    const statements = [
      ...diff('groups', 'id', ['position', 'data'], this.groups, snapshot.groups.map((g, i) => ({ key: g.id, values: [i, JSON.stringify(g)] }))),
      ...this.metaStatements({ ...this.currentMeta(), lastGroupId: snapshot.lastGroupId }),
    ]
    if (statements.length) await this.db.batch(statements)
  }

  async loadWishes<Op extends OutboxOp>(): Promise<WishesSnapshot<Op>> {
    const [rows, opRows] = await Promise.all([
      this.db.all('SELECT id, data FROM wishes'),
      this.db.all('SELECT seq, data FROM wish_outbox ORDER BY seq'),
    ])
    this.wishes = new Map(rows.map((r) => [String(r.id), JSON.stringify([r.data])]))
    this.wishOutbox = new Map(opRows.map((r) => [String(r.seq), JSON.stringify([r.data])]))
    return {
      wishes: rows.map((r) => JSON.parse(String(r.data)) as Wish),
      outbox: opRows.map((r) => JSON.parse(String(r.data)) as Op),
    }
  }

  /** 먹자 목록 사본과 보낼 것을 한 트랜잭션으로 저장한다. */
  async saveWishes(snapshot: WishesSnapshot) {
    const statements = [
      ...diff('wishes', 'id', ['data'], this.wishes, snapshot.wishes.map((w) => ({ key: w.id, values: [JSON.stringify(w)] }))),
      ...diff('wish_outbox', 'seq', ['data'], this.wishOutbox, snapshot.outbox.map((op) => ({ key: String(op.seq), values: [JSON.stringify(op)] }))),
    ]
    if (statements.length) await this.db.batch(statements)
  }

  /** 지금까지 저장한 meta 값(다른 키를 지우지 않게 diff 에 함께 넘긴다). */
  private currentMeta(): Record<string, string | null> {
    return Object.fromEntries([...this.meta].map(([key, signature]) => [key, (JSON.parse(signature) as [string | null])[0]]))
  }

  async flag(key: string): Promise<boolean> { return (await this.readMeta(key)) !== null }
  async setFlag(key: string) {
    await this.db.batch([{ sql: 'INSERT OR REPLACE INTO meta(key, value) VALUES(?, ?)', values: [key, '1'] }])
    this.meta.set(key, JSON.stringify(['1']))
  }
}
