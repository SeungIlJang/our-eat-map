// 그룹 소식 푸시: 같은 그룹의 다른 사람에게 보낸다. 그 그룹을 숨긴 사람과 알림을 끈 기기(토큰 없음)에는 보내지 않는다.
import type { Bindings, Row } from '../types.ts'
import { parseServiceAccount, sendPush, type PushMessage, type ServiceAccount } from './fcm.ts'
import { monthsFromText } from './wishes.ts'

const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1) + '…' : text)

/** 먹자에 올렸을 때의 알림 문구. */
export function wishPush(input: { groupId: string; groupName: string; userName: string; title: string; placeName: string | null; kind: string }): PushMessage {
  const what = input.placeName ? `${input.title} · ${input.placeName}` : input.title
  return {
    title: `${clip(input.groupName, 20)} · ${input.kind === 'season' ? '시즌먹자' : '담에먹자'}`,
    body: `${clip(input.userName, 12)}님이 올렸어요: ${clip(what, 60)}`,
    data: { open: 'wish', groupId: input.groupId, tab: input.kind === 'season' ? 'season' : 'later' },
  }
}

/** 여러 기기에 보낸다. 더는 없는 토큰은 지운다. */
async function sendToTokens(env: Bindings, account: ServiceAccount, tokens: string[], message: PushMessage): Promise<number> {
  let sent = 0
  for (const token of tokens) {
    const result = await sendPush(account, token, message)
    if (result === 'sent') sent++
    else if (result === 'gone') await env.DB.prepare('DELETE FROM push_tokens WHERE token = ?').bind(token).run()
  }
  return sent
}

/** 그룹의 다른 구성원 기기에 보낸다. 실패해도 던지지 않는다(알림 때문에 저장이 실패하면 안 된다). */
export async function pushToGroup(env: Bindings, groupId: string, exceptUserId: number, message: PushMessage): Promise<number> {
  try {
    const account = parseServiceAccount(env.FCM_SERVICE_ACCOUNT)
    if (!account) return 0
    const { results } = await env.DB.prepare(`SELECT t.token FROM push_tokens t JOIN group_members m ON m.user_id = t.user_id
      WHERE m.group_id = ? AND m.user_id != ? AND COALESCE(m.hidden, 0) = 0`).bind(groupId, exceptUserId).all<Row>()
    return await sendToTokens(env, account, results.map((r) => String(r.token)), message)
  } catch (error) {
    console.warn('push: failed', error)
    return 0
  }
}

// ── 시즌 알림: 철이 시작하는 달 1일 오전 10시(한국 시간)에 "이번 달부터 먹을 철"을 알린다 ──
// 앱의 예약 알림(app/src/lib/wishes.ts 의 seasonAlerts)과 같은 규칙이다: 철의 첫 달에만, 1년 내내인 것은 빼고, 한 사람에게 알림 하나로 묶는다.

const prevMonth = (m: number) => (m === 1 ? 12 : m - 1)
/** 이 달이 철의 첫 달인가. */
export const seasonStartsIn = (months: number[], month: number) => {
  const set = new Set(months)
  return set.size > 0 && set.size < 12 && set.has(month) && !set.has(prevMonth(month))
}

/** 사람마다 이번 달에 철이 시작하는 것의 이름(겹치는 이름은 한 번만). */
export function seasonPlan(rows: { userId: number; title: string; months: number[] }[], month: number): Map<number, string[]> {
  const plan = new Map<number, string[]>()
  for (const row of rows) {
    if (!seasonStartsIn(row.months, month)) continue
    const titles = plan.get(row.userId) ?? []
    if (!titles.includes(row.title)) titles.push(row.title)
    plan.set(row.userId, titles)
  }
  return plan
}

/** 알림 문구: "방어회, 굴 먹을 철이에요" / 많으면 "방어회, 굴, 과메기 외 2개". */
export function seasonPush(month: number, titles: string[]): PushMessage {
  const rest = titles.length - 3
  return { title: `${month}월, 시즌먹자`, body: `${titles.slice(0, 3).join(', ')}${rest > 0 ? ` 외 ${rest}개` : ''} 먹을 철이에요`, data: { open: 'wish', tab: 'season' } }
}

/** 한국 시간으로 몇 월인가. */
export const koreaMonth = (at: Date) => new Date(at.getTime() + 9 * 3600_000).getUTCMonth() + 1

/** 매달 1일에 도는 예약 작업. 시즌 알림을 켠 기기에만, 숨기지 않은 그룹의 시즌먹자를 알린다. */
export async function sendSeasonPushes(env: Bindings, at: Date): Promise<number> {
  try {
    const account = parseServiceAccount(env.FCM_SERVICE_ACCOUNT)
    if (!account) return 0
    const month = koreaMonth(at)
    const { results } = await env.DB.prepare(`SELECT DISTINCT m.user_id, w.id, w.title, w.months FROM wishes w
      JOIN group_members m ON m.group_id = w.group_id AND COALESCE(m.hidden, 0) = 0
      WHERE w.kind = 'season' AND w.deleted_at IS NULL
        AND m.user_id IN (SELECT user_id FROM push_tokens WHERE season = 1)`).all<Row>()
    const plan = seasonPlan(results.map((r) => ({ userId: Number(r.user_id), title: String(r.title), months: monthsFromText(r.months) })), month)
    let sent = 0
    for (const [userId, titles] of plan) {
      const tokens = await env.DB.prepare('SELECT token FROM push_tokens WHERE user_id = ? AND season = 1').bind(userId).all<Row>()
      sent += await sendToTokens(env, account, tokens.results.map((r) => String(r.token)), seasonPush(month, titles))
    }
    console.log('season push', JSON.stringify({ month, users: plan.size, sent }))
    return sent
  } catch (error) {
    console.warn('season push: failed', error)
    return 0
  }
}
