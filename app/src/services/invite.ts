// 초대 링크·문구 만들기와 공유.
//
// 링크는 메신저에서 눌리도록 항상 https(또는 http) 주소로 만든다.
//  - 웹(브라우저): 지금 주소의 /join/코드 → 누르면 바로 참여된다.
//  - 앱(안드로이드): 서버(Worker)의 /join/코드 → 그 페이지가 앱을 열어 참여시킨다(worker/src/routes/invite.ts).
//  - VITE_INVITE_BASE_URL 을 넣으면 그 주소를 쓴다(따로 웹을 배포했을 때).
import { Capacitor } from '@capacitor/core'
import { API_BASE_URL } from '@/api/client'
import type { Group } from '@/types'

const BASE = (import.meta.env.VITE_INVITE_BASE_URL as string | undefined)?.replace(/\/+$/, '')

const serverOrigin = () => {
  try { return new URL(API_BASE_URL).origin } catch { return null }
}

export const inviteLink = (group: Group): string | null => {
  const base = BASE || (Capacitor.isNativePlatform() ? serverOrigin() : window.location.origin)
  return base ? `${base}/join/${group.inviteCode}` : null
}

export const inviteText = (group: Group) => {
  const code = `${group.inviteCode.slice(0, 4)}-${group.inviteCode.slice(4)}`
  const link = inviteLink(group)
  return [
    `모두의 먹지도 “${group.name}” 그룹에 초대합니다.`,
    link ? `아래 링크에서 ① 앱을 설치한 뒤 ② “그룹에 참여하기”를 누르면 들어옵니다.\n${link}` : null,
    `${link ? '링크가 안 열리면 ' : ''}앱의 그룹 탭 → “코드로 참여”에 초대 코드 ${code} 를 넣어 주세요.`,
  ].filter(Boolean).join('\n')
}

/** 기기의 공유 창을 띄운다. 공유 창이 없으면(대부분의 PC 브라우저) 문구를 복사한다. */
export async function shareInvite(group: Group): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const text = inviteText(group)
  if (navigator.share) {
    try {
      await navigator.share({ title: '모두의 먹지도 초대', text })
      return 'shared'
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
