// 오늘 먹기로 한 곳: 추천을 보고 "여기로 정했어요"를 누른 것.
// 추천은 먹기 전에 보는 것이라 그 자리에서 기록하지 않고, 정해 두었다가 먹은 뒤에 "먹었어요"로 기록한다.
import type { Candidate, Place } from '@/types'

export interface TodayPick {
  /** 정한 날(기기 시각의 날짜). 날이 바뀌면 사라진다. */
  day: string
  title: string
  groupId: string
  /** 가게를 정했으면 그 가게. 없으면 먹을 것만 정한 것(음식 관련 날의 추천, 장소 없는 먹자). */
  place: Place | null
  /** 아직 가 본 적 없는 가게를 정했으면 그 후보(2차 추천). 먹었어요를 누르면 이 가게로 기록 화면을 연다. */
  candidate?: Candidate | null
  menu: string | null
  /** 먹자 목록에서 고른 것이면 그 항목. 먹었어요를 누르면 먹음으로 표시한다. */
  wishId: string | null
}

export const dayKey = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`

/** 저장해 둔 글자열을 읽는다. 오늘 정한 것이 아니거나 깨졌으면 null. */
export function readTodayPick(raw: string | null, now: Date): TodayPick | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<TodayPick> | null
    if (!v || v.day !== dayKey(now) || typeof v.title !== 'string' || !v.title) return null
    const place = v.place && typeof v.place === 'object' && typeof v.place.id === 'string' && typeof v.place.name === 'string' ? v.place : null
    const candidate = !place && v.candidate && typeof v.candidate === 'object' && typeof v.candidate.name === 'string' && typeof v.candidate.source === 'string' ? v.candidate : null
    return {
      day: v.day, title: v.title, groupId: typeof v.groupId === 'string' ? v.groupId : '', place, candidate,
      menu: typeof v.menu === 'string' && v.menu ? v.menu : null, wishId: typeof v.wishId === 'string' && v.wishId ? v.wishId : null,
    }
  } catch { return null }
}
