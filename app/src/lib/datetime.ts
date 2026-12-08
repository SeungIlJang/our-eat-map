const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** 오늘·어제·N일 전·M월 D일 (해가 다르면 연도까지). */
export function relativeDay(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const days = Math.round((startOfDay(now).getTime() - startOfDay(d).getTime()) / 86400000)
  if (days <= 0) return '오늘'
  if (days === 1) return '어제'
  if (days < 7) return `${days}일 전`
  const md = `${d.getMonth() + 1}월 ${d.getDate()}일`
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}년 ${md}`
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']
/** 타임라인 날짜 머리글: "12월 8일 (화) · 오늘" */
export function dayHeading(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const base = `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAY[d.getDay()]})`
  const rel = relativeDay(iso, now)
  const year = d.getFullYear() === now.getFullYear() ? '' : `${d.getFullYear()}년 `
  return rel === '오늘' || rel === '어제' ? `${year}${base} · ${rel}` : `${year}${base}`
}

export function timeOfDay(iso: string): string {
  const d = new Date(iso)
  const h = d.getHours()
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`
}

export const dayKey = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export interface QuickTime { label: string; at: Date }

/** 먹은 시각 빠른 선택. 아직 오지 않았거나 "지금"과 한 시간도 차이 나지 않는 끼니는 내놓지 않는다. */
export function quickTimes(now = new Date()): QuickTime[] {
  const at = (dayOffset: number, h: number, m: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, h, m)
  const options: QuickTime[] = [{ label: '지금', at: now }]
  const lunch = at(0, 12, 30)
  const dinner = at(0, 19, 0)
  if (now.getTime() - lunch.getTime() > 3600000) options.push({ label: '오늘 점심', at: lunch })
  if (now.getTime() - dinner.getTime() > 3600000) options.push({ label: '오늘 저녁', at: dinner })
  options.push({ label: '어제 점심', at: at(-1, 12, 30) }, { label: '어제 저녁', at: at(-1, 19, 0) })
  return options
}

/** <input type="datetime-local"> 값으로 바꾼다. */
export const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
