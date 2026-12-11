// 가게 메뉴: 메뉴판 사진을 읽어 그 가게의 메뉴로 등록하고, 기록할 때 고를 수 있게 돌려준다.
import type { App, Row } from '../types.ts'
import { ApiError, invalid, ok } from '../lib/http.ts'
import { MENU_LIMITS, cleanMenuNames, parseModelReply } from '../lib/menuBoard.ts'

// 사진을 읽는 모델(Cloudflare Workers AI). 무료 한도는 하루 10,000 뉴런이고 UTC 자정에 초기화된다.
// house-item 에서 같은 모델을 쓰고 있다(같은 계정이라 한도를 나눠 쓴다. lib/menuBoard.ts 의 MENU_LIMITS).
const MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct'
// 앱이 긴 변 1280px JPEG 로 줄여 보내므로 보통 300KB 안팎이다.
const MAX_BYTES = 2 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png', 'image/webp']

const PROMPT = `You look at a photo of a restaurant or cafe menu board (usually Korean) and list the menu items printed on it.
Reply with ONLY a JSON object, no other text:
{"menus": [string, ...]}

- One entry per orderable item, copied exactly as printed, in the language printed (Korean stays Korean). Read every column, top to bottom.
- Names only: no prices, no descriptions, no section headings (such as 식사류, 주류, COFFEE, 사이드), no shop name, phone number, opening hours or origin-of-ingredient notices (원산지).
- If the same item has size or temperature options (HOT/ICE, 소/중/대), list the item once.
- Do not guess or invent items. If the photo is not a menu or nothing is readable, reply {"menus": []}.`

// 영수증: 이번에 먹은 것만 읽는다. 금액·카드번호·승인번호 같은 것은 읽어 오지 않는다.
const RECEIPT_PROMPT = `You look at a photo of a receipt from a restaurant, cafe or food shop (usually Korean) and list the food and drink items that were ordered.
Reply with ONLY a JSON object, no other text:
{"menus": [string, ...]}

- One entry per ordered food or drink item, copied exactly as printed, in the language printed (Korean stays Korean). If the same item appears more than once, list it once.
- Names only: no prices, quantities, unit counts, totals, tax (부가세), discounts, points, change, payment method, card numbers, approval numbers, dates, times, table numbers, shop name, address, phone number or business registration number.
- Skip lines that are not food or drink (such as 봉투, 쇼핑백, 포장비, 배달비, 할인, 쿠폰, 적립).
- Do not guess or invent items. If the photo is not a receipt or nothing is readable, reply {"menus": []}.`
const PROMPTS = { menu: PROMPT, receipt: RECEIPT_PROMPT }

const toBase64 = (bytes: Uint8Array) => {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

type PlaceIds = { placeId: string | null; publicId: string | null; kakaoPlaceId: string | null }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const readIds = (get: (key: string) => unknown): PlaceIds => {
  const s = (key: string) => (typeof get(key) === 'string' ? String(get(key)).trim() : '')
  return {
    placeId: UUID.test(s('placeId')) ? s('placeId').toLowerCase() : null,
    publicId: s('publicId').slice(0, 40) || null,
    kakaoPlaceId: /^\d{1,20}$/.test(s('kakaoPlaceId')) ? s('kakaoPlaceId') : null,
  }
}
/** 장소 id, 공공데이터 id, 카카오 place id 중 하나라도 같은 장소(기록 저장과 같은 기준). */
const findPlaceId = async (db: D1Database, ids: PlaceIds): Promise<string | null> => {
  if (!ids.placeId && !ids.publicId && !ids.kakaoPlaceId) return null
  const row = await db
    .prepare('SELECT id FROM places WHERE (?1 IS NOT NULL AND id = ?1) OR (?2 IS NOT NULL AND public_id = ?2) OR (?3 IS NOT NULL AND kakao_place_id = ?3) ORDER BY id = ?1 DESC LIMIT 1')
    .bind(ids.placeId, ids.publicId, ids.kakaoPlaceId).first<Row>()
  return row?.id ?? null
}
const menusOf = async (db: D1Database, placeId: string): Promise<string[]> =>
  (await db.prepare('SELECT name FROM place_menus WHERE place_id = ? ORDER BY position, name').bind(placeId).all<Row>()).results.map((r) => r.name)

/** 가게 메뉴에 덧붙인다(이미 있는 이름은 그대로 둔다). 기록 저장(routes/eats.ts)에서도 쓴다. */
export async function addPlaceMenus(db: D1Database, placeId: string, userId: number, names: string[]): Promise<void> {
  if (!names.length) return
  const have = await db.prepare('SELECT count(*) AS n, coalesce(max(position), -1) AS last FROM place_menus WHERE place_id = ?').bind(placeId).first<Row>()
  const room = MENU_LIMITS.menusPerPlace - Number(have?.n ?? 0)
  if (room <= 0) return
  const start = Number(have?.last ?? -1) + 1
  await db.batch(names.slice(0, room).map((name, i) =>
    db.prepare('INSERT OR IGNORE INTO place_menus(place_id, name, position, created_by) VALUES(?,?,?,?)').bind(placeId, name, start + i, userId)))
}

export function registerMenuRoutes(app: App) {
  /** 가게 메뉴 목록. 장소가 아직 서버에 없거나 읽은 메뉴판이 없으면 빈 목록. */
  app.get('/api/v1/places/menus', async (c) => {
    const placeId = await findPlaceId(c.env.DB, readIds((key) => c.req.query(key)))
    return c.json(ok({ menus: placeId ? await menusOf(c.env.DB, placeId) : [] }))
  })

  /**
   * 사진에서 메뉴 이름을 읽는다. 사진은 저장하지 않는다. 메뉴판(/vision/menu)과 영수증(/vision/receipt)이 하루 횟수를 함께 쓴다.
   * - 메뉴판: 그 가게에서 고를 수 있는 메뉴. 가게 메뉴로 등록한다.
   * - 영수증: 이번에 먹은 것. 이름만 돌려주고 등록하지 않는다(기록을 저장하면 그때 가게 메뉴에 더해진다).
   * form: file(사진), placeId / publicId / kakaoPlaceId(선택. 그 가게가 이미 서버에 있으면 읽은 메뉴를 바로 등록한다)
   * 아직 서버에 없는 가게(처음 기록하는 곳)는 앱이 기록을 저장할 때 place.menuBoard 로 함께 보낸다.
   */
  for (const kind of ['menu', 'receipt'] as const) app.post(`/api/v1/vision/${kind}`, async (c) => {
    let form: FormData
    try { form = await c.req.formData() } catch { throw new ApiError(400, 'INVALID_FILE', '이미지 파일이 필요합니다.') }
    const file = form.get('file')
    if (!(file instanceof File)) throw invalid('이미지 파일이 필요합니다.')
    if (!TYPES.includes(file.type)) throw invalid('jpg, png, webp 이미지만 읽을 수 있습니다.')
    if (file.size > MAX_BYTES) throw new ApiError(413, 'FILE_TOO_LARGE', '읽을 사진은 2MB 이하여야 합니다.')
    if (!c.env.AI) throw new ApiError(503, 'AI_UNAVAILABLE', '사진 읽기를 지금 사용할 수 없습니다.')

    // 하루 사용량. 무료 한도를 넘지 않게 사용자별 · 전체 횟수를 함께 본다.
    const userId = c.get('userId')
    const db = c.env.DB
    const used = await db
      .prepare("SELECT coalesce(sum(count), 0) AS total, coalesce(sum(CASE WHEN user_id = ? THEN count END), 0) AS mine FROM ai_usage WHERE day = date('now')")
      .bind(userId).first<Row>()
    if (Number(used?.total) >= MENU_LIMITS.readsPerDay || Number(used?.mine) >= MENU_LIMITS.readsPerUserPerDay) {
      throw new ApiError(429, 'AI_RATE_LIMIT', '오늘 사진 읽기(메뉴판·영수증) 횟수를 모두 썼습니다. 내일 다시 하거나 메뉴를 직접 입력해 주세요.')
    }
    // 읽기에 실패해도 횟수는 센다(실패를 반복시켜 한도를 넘기는 것을 막는다). 지난 기록은 함께 지운다.
    await db.batch([
      db.prepare("INSERT INTO ai_usage(user_id, day, count) VALUES(?, date('now'), 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1").bind(userId),
      db.prepare("DELETE FROM ai_usage WHERE day < date('now', '-7 day')"),
    ])

    let reply: unknown
    try {
      const image = `data:${file.type};base64,${toBase64(new Uint8Array(await file.arrayBuffer()))}`
      const result = await (c.env.AI as any).run(MODEL, {
        messages: [{ role: 'user', content: [{ type: 'text', text: PROMPTS[kind] }, { type: 'image_url', image_url: { url: image } }] }],
        max_tokens: 1500,
        temperature: 0,
      })
      reply = result?.response ?? result
      // 사용량 확인용(observability 로그). 한도(MENU_LIMITS)를 조정할 때 본다.
      console.log(`vision/${kind} usage`, JSON.stringify(result?.usage ?? null))
    } catch (error) {
      console.error(`vision/${kind} failed`, error)
      throw new ApiError(503, 'AI_UNAVAILABLE', kind === 'receipt' ? '영수증을 읽지 못했습니다. 잠시 뒤 다시 해 주세요.' : '메뉴판을 읽지 못했습니다. 잠시 뒤 다시 해 주세요.')
    }

    const read = cleanMenuNames(parseModelReply(reply)?.menus)
    if (kind === 'receipt') return c.json(ok({ read: read.slice(0, 20) }))
    const placeId = await findPlaceId(db, readIds((key) => form.get(key)))
    if (placeId && read.length) await addPlaceMenus(db, placeId, userId, read)
    return c.json(ok({ read, menus: placeId ? await menusOf(db, placeId) : read, saved: !!placeId && read.length > 0 }))
  })
}
