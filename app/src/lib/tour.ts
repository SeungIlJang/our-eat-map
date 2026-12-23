// 따라 하기(화면 둘러보기): 실제 화면의 버튼을 하나씩 비추며 무엇을 하는 곳인지 알려 준다.
// 눌러 보게 하지는 않는다(연습하다가 가짜 기록이 생기지 않게). 화면에 그 요소가 없으면 설명만 가운데에 보여 준다.

export interface TourStep {
  id: string
  /** 이 화면으로 옮긴 뒤 보여 준다. */
  path: string
  /** 비출 요소. 화면에 없으면(예: 그룹이 하나라 칩이 없음) 설명만 보여 준다. */
  selector: string
  title: string
  body: string
}

export const TOUR_STEPS: TourStep[] = [
  { id: 'add', path: '/tabs/home', selector: '.fab', title: '① 먹은 것 기록하기',
    body: '이 ＋ 버튼이 시작이에요. 어느 탭에서든 오른쪽 아래에 있어요. 누르면 주변 가게가 나오고, 가게만 골라 “저장”을 누르면 끝이에요. 메뉴·별점은 나중에 채워도 돼요.' },
  { id: 'scope', path: '/tabs/home', selector: '.scope-chips', title: '② 그룹 골라 보기',
    body: '“전체”는 내 모든 기록, 그룹 이름을 누르면 그 그룹의 기록만 보여요. 홈·지도·기록·먹자가 함께 바뀌어요. 그룹이 하나뿐이면 이 줄은 나오지 않아요.' },
  { id: 'period', path: '/tabs/home', selector: '[aria-label="기간"]', title: '③ 기간과 종류',
    body: '이번 달·3개월·전체로 기간을 바꾸고, 음식점·카페처럼 종류를 골라요. 아래 순위와 통계가 여기에 맞춰 바뀌어요.' },
  { id: 'instant', path: '/tabs/home', selector: 'button.instant', title: '④ 지금 뭐 먹지?',
    body: '뭐 먹을지 모르겠으면 여기를 눌러요. 기록과 먹자 목록에서 하나 골라 드려요. “여기로 정했어요”를 누르면 홈 맨 위에 남고, 먹은 뒤 거기서 “먹었어요”를 누르면 기록돼요. 기록이 하나라도 있어야 나와요.' },
  { id: 'map', path: '/tabs/map', selector: '.map-wrap', title: '⑤ 지도',
    body: '간 곳이 핀으로 보여요. 숫자는 간 횟수예요. 핀을 누르면 그 가게의 기록이 나오고, 지도를 길게 누르면 그 자리에 바로 기록할 수 있어요.' },
  { id: 'wish', path: '/tabs/wish', selector: '[aria-label="먹자 종류"]', title: '⑥ 먹자',
    body: '가고 싶은 곳을 적어 두는 곳이에요. “담에먹자”는 다음에 먹을 것, “시즌먹자”는 제철 음식을 먹는 달과 함께 올려요. 먹고 나면 그 줄의 “먹었어요”를 눌러요.' },
  { id: 'timeline', path: '/tabs/timeline', selector: '#tab-button-timeline', title: '⑦ 기록',
    body: '먹은 기록이 날짜순으로 쌓여요. 기록을 누르면 메뉴·별점·메모를 고치거나 지울 수 있어요.' },
  { id: 'groups', path: '/tabs/groups', selector: '.card.group .actions', title: '⑧ 그룹',
    body: '“초대하기”로 링크를 보내면 가족·동료와 같이 기록하고 같이 봐요. “추천 설정”에서는 그 그룹의 추천을 받을 요일과 시간을 정해요.' },
  { id: 'alerts', path: '/tabs/home', selector: '.tour-bell', title: '⑨ 알림',
    body: '종을 누르면 앞으로 울릴 알림이 보여요. 추천 알림·식사 알림·시즌 알림은 설정에서 켜요. 처음에는 모두 꺼져 있어요.' },
  { id: 'settings', path: '/tabs/home', selector: '.tour-settings', title: '⑩ 설정과 사용법',
    body: '설정에서 위치·알림을 켜고 끄고, “사용법”에서 이 둘러보기와 상황별 안내를 다시 볼 수 있어요. 이제 ＋ 버튼으로 첫 기록을 남겨 보세요!' },
]

export interface Box { top: number; left: number; width: number; height: number }

/** 설명 카드가 들어가려면 필요한 높이(대략). 이보다 좁은 쪽에는 두지 않는다. */
export const CARD_ROOM = 270

/**
 * 설명 카드를 둘 자리: 비춘 요소의 위·아래 중 넓은 쪽에 둔다.
 * 요소가 화면을 거의 다 차지해(지도) 어느 쪽에도 자리가 없으면 요소 안쪽 아래에 겹쳐 둔다.
 * 요소가 없으면 화면 가운데. 돌려주는 값은 화면 위(top) 또는 아래(bottom)에서의 거리(px).
 */
export function cardPlace(target: Box | null, viewportHeight: number, gap = 14, room = CARD_ROOM): { top: number } | { bottom: number } | { center: true } {
  if (!target) return { center: true }
  const above = target.top
  const below = viewportHeight - (target.top + target.height)
  if (Math.max(above, below) < room) return { bottom: 96 } // 탭 막대 위
  return below >= above
    ? { top: Math.round(target.top + target.height + gap) }
    : { bottom: Math.round(viewportHeight - target.top + gap) }
}
