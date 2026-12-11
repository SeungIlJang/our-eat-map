// 먹자 목록(담에먹자·시즌먹자) 입력 검증. DB 와 떨어져 있어 그대로 테스트한다.
import type { Row } from '../types.ts'
import { invalid } from './http.ts'

export type WishKind = 'later' | 'season'
export type WishInput = {
  kind: WishKind
  title: string
  placeName: string | null
  memo: string | null
  months: number[] // season 만. 1~12, 겹치지 않게, 작은 달부터
  doneAt: string | null
  /** 지도 위치. undefined = 보내지 않음(예전 앱) → 있던 값을 그대로 둔다. null = 위치 없음. */
  spot: { lat: number; lng: number } | null | undefined
}

const text = (value: unknown, max: number, what: string) => {
  const s = typeof value === 'string' ? value.trim() : ''
  if (s.length > max) throw invalid(`${what}은(는) ${max}자 이내로 적어 주세요.`)
  return s
}

export const parseWish = (body: Row): WishInput => {
  const kind: WishKind = body.kind === 'season' ? 'season' : 'later'
  const title = text(body.title, 40, '먹을 것')
  if (!title) throw invalid('먹을 것을 적어 주세요.')

  let months: number[] = []
  if (kind === 'season') {
    if (!Array.isArray(body.months)) throw invalid('먹는 달을 골라 주세요.')
    const picked = new Set<number>()
    for (const m of body.months as unknown[]) {
      if (!Number.isInteger(m) || (m as number) < 1 || (m as number) > 12) throw invalid('먹는 달이 올바르지 않습니다.')
      picked.add(m as number)
    }
    months = [...picked].sort((a, b) => a - b)
    if (!months.length) throw invalid('먹는 달을 하나 이상 골라 주세요.')
  }

  let doneAt: string | null = null
  if (body.doneAt !== null && body.doneAt !== undefined && body.doneAt !== '') {
    const time = Date.parse(String(body.doneAt))
    if (!Number.isFinite(time)) throw invalid('먹은 날이 올바르지 않습니다.')
    if (time > Date.now() + 24 * 3600 * 1000) throw invalid('먹은 날이 미래입니다.')
    doneAt = new Date(time).toISOString()
  }

  // 지도 위치(선택): 둘 다 올바른 좌표일 때만 받는다. lat 을 아예 보내지 않았으면 건드리지 않는다.
  let spot: WishInput['spot'] = undefined
  if ('lat' in body || 'lng' in body) {
    const lat = body.lat, lng = body.lng
    if (lat === null || lat === undefined || lng === null || lng === undefined) spot = null
    else if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) spot = { lat, lng }
    else throw invalid('지도 위치가 올바르지 않습니다.')
  }

  return { spot, kind, title, placeName: text(body.placeName, 60, '장소') || null, memo: text(body.memo, 200, '메모') || null, months, doneAt }
}

export const monthsToText = (months: number[]) => (months.length ? months.join(',') : null)
export const monthsFromText = (value: unknown): number[] =>
  String(value ?? '').split(',').map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
