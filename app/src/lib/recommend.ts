// 오늘의 추천: 기기에 받아 둔 기록만으로 "오늘 뭐 먹지"에 한마디 건넨다. 서버로 가는 것은 없다.
//
//  1) 음식과 관련된 날(복날, 동지, 삼겹살데이 …): 그 음식을 먹은 기록이 있으면 어디서 먹었는지 함께 알려 준다.
//  2) 날씨(비·눈·더운 날·추운 날): 같은 날씨에 유난히 자주 먹은 메뉴. 그만큼 기록이 없으면 흔히 찾는 음식을 권한다.
//  3) 요일 습관: 최근 12주 동안 오늘과 같은 요일에 여러 번 먹은 메뉴(메뉴가 없으면 자주 간 곳).
//  4) 쏠림: 최근 30일 동안 너무 자주 먹은 메뉴 → 전에 먹어 봤지만 요즘 안 먹은 다른 메뉴를 권한다.
//
// 횟수가 적으면 말하지 않는다(몇 번 안 되는 기록으로 단정하면 틀린다).
import type { Eat, LatLng, Place } from '@/types'
import { tooFar } from '@/lib/instantPick'
import { weatherKind, type DayWeather, type WeatherKind } from '@/lib/weather'

/** 날씨를 아는 만큼만 넘긴다. 없으면 날씨 추천은 나오지 않는다. */
export interface WeatherInput { today: DayWeather | null; of: (eat: Eat) => DayWeather | null }

export type SuggestionKind = 'day' | 'weather' | 'weekday' | 'often'
export interface Suggestion {
  kind: SuggestionKind
  text: string
  /** 덧붙이는 말(어디서 먹었는지 등). */
  sub: string | null
  /** 권하는 음식(메뉴 이름). "담에먹자"에 올리거나 기록할 때 쓴다. 가게만 말할 때는 null. */
  menu: string | null
  /** 어느 그룹의 기록으로 만든 추천인지(그룹별로 추천할 때). */
  groupId?: string
  groupName?: string
  /** 관련된 곳. 있으면 눌러서 그곳의 기록을 보거나, 바로 "먹었어요"로 기록할 수 있다. */
  place: Place | null
}

export const RECOMMEND_LIMITS = {
  weekdayWeeks: 12,
  /** 같은 요일에 이만큼은 먹어야 습관으로 본다. */
  weekdayMin: 2,
  /** 같은 날씨에 이만큼은 먹어야 하고, 평소보다 이 배수만큼은 더 자주 먹어야 "그 날씨의 음식"으로 본다. */
  weatherMin: 3,
  weatherLift: 1.3,
  oftenDays: 30,
  /** 최근 30일에 이만큼은 먹어야 "자주"로 본다. */
  oftenMin: 4,
  /** 대신 권할 메뉴는 이 기간 동안 안 먹은 것이어야 한다. */
  restDays: 14,
}

const DAY = 86400000
const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일']
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const md = (d: Date) => `${d.getMonth() + 1}-${d.getDate()}`

/** 같은 음식을 다르게 적는 말. 왼쪽으로 적은 것을 오른쪽과 같은 것으로 본다. */
const SAME_MENU: [RegExp, string][] = [
  [/찌게/g, '찌개'], [/자장/g, '짜장'], [/돈가스|돈까쓰|돈카츠|돈가츠/g, '돈까스'], [/떡볶기|떡뽁이|떡복이/g, '떡볶이'],
  [/육계장/g, '육개장'], [/쭈꾸미/g, '주꾸미'], [/순대국/g, '순댓국'], [/^아아$/, '아이스아메리카노'], [/^뜨아$/, '아메리카노'],
  [/아이스아메리카노|아메리카노아이스/g, '아이스아메리카노'], [/까페/g, '카페'], [/스파게티/g, '파스타'], [/곱배기/g, '곱빼기'],
]
/** 양·크기·묶음처럼 음식 자체가 아닌 말. 끝에 붙어 있으면 뗀다. */
const SIZE_TAIL = /(곱빼기|특대|특|대|중|소|보통|정식|세트|한그릇|[0-9]+인분|[0-9]+인|[0-9]+개|[0-9]+p|[0-9]+조각)$/

/**
 * 메뉴 이름을 같은 것끼리 묶는 열쇠.
 * 괄호 안의 말·띄어쓰기·기호를 없애고, 자주 다르게 적는 말을 하나로 맞추고, 끝에 붙은 양·크기(곱빼기, 대, 2인분)를 뗀다.
 */
export function menuKey(name: string): string {
  let key = name.toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[^0-9a-z가-힣]/g, '')
  for (const [from, to] of SAME_MENU) key = key.replace(from, to)
  for (let i = 0; i < 2; i++) { const cut = key.replace(SIZE_TAIL, ''); if (cut.length >= 2) key = cut }
  return key || name.trim().toLowerCase()
}

/**
 * 더 큰 묶음 찾기: "차돌된장찌개"·"해물된장찌개"는 "된장찌개"와 같은 음식으로 센다.
 * 다른 메뉴 이름으로 끝나는 메뉴는 그 메뉴(세 글자 이상, 가장 짧은 것)에 묶는다. 묶을 곳이 없으면 그대로.
 */
export function menuBases(keys: Iterable<string>): (key: string) => string {
  const all = [...new Set(keys)].filter((k) => k.length >= 3).sort((a, b) => a.length - b.length)
  const base = new Map<string, string>()
  return (key) => {
    if (!base.has(key)) base.set(key, all.find((k) => k.length < key.length && key.endsWith(k)) ?? key)
    return base.get(key)!
  }
}

/** 받침이 있으면 앞의 것, 없으면 뒤의 것. 한글이 아니면 뒤의 것. */
function josa(word: string, withFinal: string, withoutFinal: string): string {
  const code = word.charCodeAt(word.length - 1)
  if (code < 0xac00 || code > 0xd7a3) return withoutFinal
  return (code - 0xac00) % 28 ? withFinal : withoutFinal
}
const eul = (word: string) => `${word}${josa(word, '을', '를')}`
const eun = (word: string) => `${word}${josa(word, '은', '는')}`

// ── 음식과 관련된 날 ──
export interface FoodDay { name: string; food: string; keywords: string[] }

const SAMGYE = { food: '삼계탕', keywords: ['삼계탕', '백숙', '닭한마리', '닭곰탕'] }
/** 해마다 같은 날(월-일). */
const FIXED_DAYS: Record<string, FoodDay> = {
  '3-3': { name: '삼겹살데이', food: '삼겹살', keywords: ['삼겹', '오겹'] },
  '4-14': { name: '블랙데이', food: '짜장면', keywords: ['짜장', '자장'] },
  '9-9': { name: '구구데이', food: '치킨', keywords: ['치킨', '닭', '통닭'] },
  '11-1': { name: '한우데이', food: '한우', keywords: ['한우', '소고기', '등심', '갈비살'] },
  '11-11': { name: '가래떡데이', food: '떡볶이', keywords: ['떡볶이', '가래떡', '떡국'] },
}
/** 해마다 날짜가 달라지는 날. 복날은 경일(庚日)로, 동지는 절기로 정해진다. */
const YEAR_DAYS: Record<string, FoodDay> = {}

// 동지: 서울 시각 기준(천문 자료로 확인한 날짜). 표에 없는 해에는 말하지 않는다.
const DONGJI_21 = [2028, 2029, 2032, 2033, 2036, 2037, 2040]
for (let year = 2026; year <= 2040; year++) YEAR_DAYS[`${year}-12-${DONGJI_21.includes(year) ? 21 : 22}`] = { name: '동지', food: '팥죽', keywords: ['팥죽', '팥칼국수'] }

// 복날: 초복 = 하지 뒤 세 번째 경일, 중복 = 네 번째 경일, 말복 = 입추 뒤 첫 경일. (2024~2026년 달력과 맞는 것을 확인했다)
// 날짜의 천간은 율리우스일로 센다. 하지는 6월 21일, 입추는 8월 7일로 본다(하루 어긋나는 해가 있어도 경일이 그날에 걸릴 때만 달라진다).
const julianDay = (y: number, m: number, d: number) => {
  const a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045
}
const isGyeong = (d: Date) => (julianDay(d.getFullYear(), d.getMonth() + 1, d.getDate()) + 9) % 10 === 6
const nextGyeong = (from: Date) => { const d = new Date(from); while (!isGyeong(d)) d.setDate(d.getDate() + 1); return d }
const plusDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
/** 그해의 초복·중복·말복. */
export function bokDays(year: number): [Date, Date, Date] {
  const chobok = plusDays(nextGyeong(new Date(year, 5, 21)), 20)
  return [chobok, plusDays(chobok, 10), nextGyeong(new Date(year, 7, 7))]
}
function bokOn(date: Date): FoodDay | null {
  const i = bokDays(date.getFullYear()).findIndex((d) => ymd(d) === ymd(date))
  return i < 0 ? null : { name: ['초복', '중복', '말복'][i], ...SAMGYE }
}

// 음력으로 쇠는 날. 기기의 음력 달력(dangi)으로 그날의 음력 날짜를 본다. 음력을 모르는 기기에서는 말하지 않는다.
const LUNAR_DAYS: Record<string, FoodDay> = {
  '1-1': { name: '설날', food: '떡국', keywords: ['떡국', '떡만둣국', '만둣국', '만두국'] },
  '1-15': { name: '정월대보름', food: '오곡밥', keywords: ['오곡밥', '나물', '약밥', '부럼'] },
  '8-15': { name: '추석', food: '송편', keywords: ['송편', '갈비찜', '토란'] },
}
let lunarFormat: Intl.DateTimeFormat | null | undefined
/** 음력 "월-일". 윤달이거나 음력을 모르면 null. */
export function lunarDay(date: Date): string | null {
  if (lunarFormat === undefined) {
    try {
      const f = new Intl.DateTimeFormat('en-u-ca-dangi', { month: 'numeric', day: 'numeric' })
      lunarFormat = f.resolvedOptions().calendar === 'dangi' ? f : null
    } catch { lunarFormat = null }
  }
  if (!lunarFormat) return null
  const parts = Object.fromEntries(lunarFormat.formatToParts(date).map((p) => [p.type, p.value]))
  const month = String(parts.month ?? ''), day = String(parts.day ?? '')
  return /^[0-9]+$/.test(month) && /^[0-9]+$/.test(day) ? `${Number(month)}-${Number(day)}` : null
}

/** 그날이 음식과 관련된 날이면 알려 준다. */
export const foodDayOn = (date: Date): FoodDay | null =>
  LUNAR_DAYS[lunarDay(date) ?? ''] ?? bokOn(date) ?? YEAR_DAYS[ymd(date)] ?? FIXED_DAYS[md(date)] ?? null

// ── 세기 ──
interface Tally { name: string; count: number; lastAt: number; place: Place; places: Map<string, { place: Place; count: number }> }

/** 지금 계산에 쓰는 메뉴 묶음(recommend 가 전체 기록으로 정해 둔다). 부분만 세어도 같은 묶음으로 센다. */
let baseOf: (key: string) => string = (key) => key
let baseName = new Map<string, string>()
const groupKey = (menu: string) => baseOf(menuKey(menu))

/** 메뉴별 횟수(같은 음식끼리 묶어서). 이름은 묶음의 대표 이름을 쓴다. (eats 는 최신순) */
function tallyMenus(eats: Eat[]): Map<string, Tally> {
  const tally = new Map<string, Tally>()
  for (const eat of eats) {
    for (const key of new Set(eat.menus.map(groupKey))) {
      const name = baseName.get(key) ?? eat.menus.find((m) => groupKey(m) === key)!
      let t = tally.get(key)
      if (!t) { t = { name, count: 0, lastAt: Date.parse(eat.eatenAt), place: eat.place, places: new Map() }; tally.set(key, t) }
      t.count++
      const p = t.places.get(eat.place.id)
      if (p) p.count++
      else t.places.set(eat.place.id, { place: eat.place, count: 1 })
    }
  }
  return tally
}
function tallyPlaces(eats: Eat[]): { place: Place; count: number }[] {
  const tally = new Map<string, { place: Place; count: number }>()
  for (const eat of eats) {
    const t = tally.get(eat.place.id)
    if (t) t.count++
    else tally.set(eat.place.id, { place: eat.place, count: 1 })
  }
  return [...tally.values()].sort((a, b) => b.count - a.count)
}
const top = (tally: Map<string, Tally>) => [...tally.values()].sort((a, b) => b.count - a.count || b.lastAt - a.lastAt)
const favoritePlace = (t: Tally) => [...t.places.values()].sort((a, b) => b.count - a.count)[0]

// ── 추천 ──
function daySuggestion(eats: Eat[], now: Date): Suggestion | null {
  const today = foodDayOn(now)
  const tomorrow = today ? null : foodDayOn(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
  const day = today ?? tomorrow
  if (!day) return null
  const when = today ? '오늘은' : '내일은'
  const mine = top(tallyMenus(eats.filter((e) => e.menus.some((m) => day.keywords.some((k) => m.includes(k))))))
    .filter((t) => day.keywords.some((k) => t.name.includes(k)))[0]
  if (!mine) return { kind: 'day', text: `${when} ${day.name}${josa(day.name, '이에요', '예요')}. ${day.food} 어떠세요?`, sub: null, menu: day.food, place: null }
  const fav = favoritePlace(mine)
  return {
    kind: 'day',
    text: `${when} ${day.name}${josa(day.name, '이에요', '예요')}. ${mine.name} 어떠세요?`,
    sub: `${fav.place.name}에서 ${fav.count}번 드셨어요.`,
    menu: mine.name,
    place: fav.place,
  }
}

const WEATHER_TEXT: Record<WeatherKind, { today: string; days: string; because: string; food: string; keywords: string[] }> = {
  rain: { today: '오늘은 비가 와요.', days: '비 오는 날', because: '오늘은 비가 오니', food: '칼국수', keywords: ['칼국수', '수제비', '파전', '부침개', '짬뽕', '우동'] },
  snow: { today: '오늘은 눈이 와요.', days: '눈 오는 날', because: '오늘은 눈이 오니', food: '우동', keywords: ['우동', '전골', '샤브', '칼국수', '국밥', '어묵'] },
  hot: { today: '오늘은 더워요.', days: '더운 날', because: '오늘은 더우니', food: '냉면', keywords: ['냉면', '콩국수', '물회', '막국수', '소바', '빙수'] },
  cold: { today: '오늘은 추워요.', days: '추운 날', because: '오늘은 추우니', food: '국밥', keywords: ['국밥', '찌개', '찌게', '전골', '곰탕', '설렁탕', '갈비탕', '감자탕', '해장국', '칼국수'] },
}

function weatherSuggestion(eats: Eat[], now: Date, weather?: WeatherInput): Suggestion | null {
  const kind = weatherKind(weather?.today)
  if (!weather || !kind) return null
  const words = WEATHER_TEXT[kind]
  const today = startOfDay(now).getTime()
  const past = eats.filter((e) => Date.parse(e.eatenAt) < today)
  const same = past.filter((e) => weatherKind(weather.of(e)) === kind)
  // 같은 날씨에 유난히 자주 먹은 메뉴: 평소에도 늘 먹는 메뉴는 날씨 탓이 아니므로 뺀다.
  const all = tallyMenus(past)
  const mine = top(tallyMenus(same)).find((t) => {
    const usual = (all.get(groupKey(t.name))?.count ?? t.count) / past.length
    return t.count >= RECOMMEND_LIMITS.weatherMin && t.count / same.length >= usual * RECOMMEND_LIMITS.weatherLift
  })
  if (mine) {
    const fav = favoritePlace(mine)
    return { kind: 'weather', text: `${words.today} ${words.days}에 ${eul(mine.name)} ${mine.count}번 드셨네요. 오늘도 어떠세요?`, sub: `주로 ${fav.place.name}에서 드셨어요.`, menu: mine.name, place: fav.place }
  }
  // 기록이 모자라면 흔히 찾는 음식을 권한다. 그런 음식을 먹은 기록이 있으면 내가 먹은 이름과 곳으로 말한다.
  const eaten = top(all).find((t) => words.keywords.some((k) => t.name.includes(k)))
  if (eaten) {
    const fav = favoritePlace(eaten)
    return { kind: 'weather', text: `${words.because} ${eaten.name}${josa(eaten.name, '이', '가')} 딱이네요.`, sub: `${fav.place.name}에서 ${fav.count}번 드셨어요.`, menu: eaten.name, place: fav.place }
  }
  return { kind: 'weather', text: `${words.because} ${words.food}${josa(words.food, '이', '가')} 딱이네요.`, sub: null, menu: words.food, place: null }
}

function weekdaySuggestion(eats: Eat[], now: Date): Suggestion | null {
  const from = startOfDay(now).getTime() - RECOMMEND_LIMITS.weekdayWeeks * 7 * DAY
  const today = startOfDay(now).getTime()
  // 오늘 이미 적은 기록은 뺀다(방금 먹은 것을 또 권하지 않게).
  const same = eats.filter((e) => { const at = Date.parse(e.eatenAt); return at >= from && at < today && new Date(at).getDay() === now.getDay() })
  const weekday = WEEKDAYS[now.getDay()]
  const menu = top(tallyMenus(same))[0]
  if (menu && menu.count >= RECOMMEND_LIMITS.weekdayMin) {
    const fav = favoritePlace(menu)
    return { kind: 'weekday', text: `최근 ${weekday}에 ${eul(menu.name)} ${menu.count}번 드셨네요. 오늘도 드실 건가요?`, sub: `주로 ${fav.place.name}에서 드셨어요.`, menu: menu.name, place: fav.place }
  }
  const place = tallyPlaces(same)[0]
  if (place && place.count >= RECOMMEND_LIMITS.weekdayMin) {
    return { kind: 'weekday', text: `최근 ${weekday}에 ${place.place.name}에 ${place.count}번 가셨네요. 오늘도 가실 건가요?`, sub: null, menu: null, place: place.place }
  }
  return null
}

function oftenSuggestion(eats: Eat[], now: Date): Suggestion | null {
  const nowAt = now.getTime()
  const recent = eats.filter((e) => Date.parse(e.eatenAt) >= nowAt - RECOMMEND_LIMITS.oftenDays * DAY)
  const menu = top(tallyMenus(recent))[0]
  if (menu && menu.count >= RECOMMEND_LIMITS.oftenMin) {
    // 대신 권할 것: 두 번 이상 먹어 본 메뉴 가운데 요즘(14일) 안 먹은 것. 많이 먹은 것이 앞.
    const rested = nowAt - RECOMMEND_LIMITS.restDays * DAY
    const other = top(tallyMenus(eats)).find((t) => groupKey(t.name) !== groupKey(menu.name) && t.count >= 2 && t.lastAt < rested)
    if (other) {
      const fav = favoritePlace(other)
      return { kind: 'often', text: `최근 한 달간 ${eul(menu.name)} ${menu.count}번 드셨어요. 오늘은 ${eun(other.name)} 어떠세요?`, sub: `${fav.place.name}에서 ${fav.count}번 드셨어요.`, menu: other.name, place: fav.place }
    }
    return { kind: 'often', text: `최근 한 달간 ${eul(menu.name)} ${menu.count}번 드셨어요. 오늘은 다른 음식은 어떠세요?`, sub: null, menu: null, place: null }
  }
  const place = tallyPlaces(recent)[0]
  if (place && place.count >= RECOMMEND_LIMITS.oftenMin) {
    return { kind: 'often', text: `최근 한 달간 ${place.place.name}에 ${place.count}번 가셨어요. 오늘은 다른 곳은 어떠세요?`, sub: null, menu: null, place: null }
  }
  return null
}

/** 오늘 건넬 말. 음식 관련 날 → 날씨 → 요일 습관 → 쏠림 순. 건넬 말이 없으면 빈 목록. */
/**
 * near(지금 있는 곳, 모르면 요즘 주로 먹는 동네)가 있으면 거기서 30km 안의 기록으로만 추천한다
 * (서울에 있는데 제주에서 먹은 것을 권하지 않는다). 좌표를 모르는 곳의 기록은 그대로 쓴다.
 */
export function recommend(eats: Eat[], now: Date, weather?: WeatherInput, near: LatLng | null = null): Suggestion[] {
  // 추천은 음식점 기록으로만 한다(카페·시장·편의점은 "오늘 뭐 먹지"의 답이 아니다).
  const sorted = eats.filter((e) => e.place.type === 'restaurant' && !tooFar(near, e.place.lat, e.place.lng)).sort((a, b) => Date.parse(b.eatenAt) - Date.parse(a.eatenAt))
  // 메뉴 묶음과 대표 이름(묶음과 열쇠가 같은 이름 가운데 가장 짧은 것, 같으면 최근에 적은 것)을 전체 기록으로 정한다.
  const names = sorted.flatMap((e) => e.menus)
  baseOf = menuBases(names.map(menuKey))
  baseName = new Map()
  for (const name of names) { const key = menuKey(name); if (baseOf(key) === key && (!baseName.has(key) || name.trim().length < baseName.get(key)!.length)) baseName.set(key, name.trim()) }
  return [daySuggestion(sorted, now), weatherSuggestion(sorted, now, weather), weekdaySuggestion(sorted, now), oftenSuggestion(sorted, now)].filter((s): s is Suggestion => s !== null)
}

/**
 * 그룹별 추천: 그룹마다 그 그룹의 기록으로 따로 추천한다(다른 그룹의 기록과 섞어 세지 않는다).
 * 지금 추천을 받기로 한 그룹만(active) 대상이고, 그룹을 돌아가며 하나씩 뽑아 limit 개까지 고른다. 같은 말은 한 번만 한다.
 */
export function recommendByGroup(
  groups: { id: string; name: string }[], eats: Eat[], now: Date, weather: WeatherInput | undefined,
  active: (groupId: string) => boolean, limit = 3, near: LatLng | null = null,
): Suggestion[] {
  const lists = groups.filter((g) => active(g.id)).map((g) =>
    recommend(eats.filter((e) => e.groupId === g.id), now, weather, near).map((s) => ({ ...s, groupId: g.id, groupName: g.name })))
  const out: Suggestion[] = []
  const said = new Set<string>()
  for (let round = 0; out.length < limit && lists.some((l) => l.length > round); round++) {
    for (const list of lists) {
      const s = list[round]
      if (!s || said.has(s.text) || out.length >= limit) continue
      said.add(s.text)
      out.push(s)
    }
  }
  return out
}
