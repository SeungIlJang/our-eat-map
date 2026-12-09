import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { trace } from '@/services/loginTrace'
import { api } from '@/api'
import { clearToken, getToken, setToken } from '@/api/client'
import { markLoginSucceeded, signInWith, type SocialProvider } from '@/services/socialAuth'
import type { User } from '@/types'

const USER_KEY = 'oem_user'
const readUser = (): User | null => {
  try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null') } catch { return null }
}

export const useAuthStore = defineStore('auth', () => {
  const token = ref(getToken())
  // 사용자 정보는 기기에도 남겨 둔다. 오프라인으로 앱을 켜도 내 기록(사용자별로 저장)을 찾을 수 있다.
  const user = ref<User | null>(token.value ? readUser() : null)
  const isAuthenticated = computed(() => !!token.value)

  async function fetchMe() {
    user.value = await api.me()
    localStorage.setItem(USER_KEY, JSON.stringify(user.value))
  }

  async function applyToken(value: string) {
    setToken(value)
    token.value = value
    try {
      trace('내 정보 요청')
      await fetchMe()
      trace('내 정보 받음 → 로그인 완료')
      markLoginSucceeded()
    } catch (error) {
      trace('내 정보 요청 실패', error)
      logout()
      throw error
    }
  }

  const loginWith = async (provider: SocialProvider) => applyToken(await signInWith(provider))
  const devLogin = async (name: string) => applyToken((await api.devLogin(name)).token)

  function logout() {
    clearToken()
    localStorage.removeItem(USER_KEY)
    token.value = null
    user.value = null
  }

  return { user, isAuthenticated, fetchMe, applyToken, loginWith, devLogin, logout }
})
