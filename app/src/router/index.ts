import { createRouter, createWebHistory } from '@ionic/vue-router'
import type { RouteRecordRaw } from 'vue-router'
import { getToken } from '@/api/client'
import { setPendingInvite } from '@/stores/groups'
import { WEB_CALLBACK_PATH } from '@/services/socialAuth'
import TabsPage from '@/pages/TabsPage.vue'

const routes: RouteRecordRaw[] = [
  { path: '/', redirect: '/tabs/home' },
  { path: '/login', component: () => import('@/pages/LoginPage.vue'), meta: { public: true } },
  { path: WEB_CALLBACK_PATH, component: () => import('@/pages/AuthCallbackPage.vue'), meta: { public: true, callback: true } },
  {
    path: '/tabs/',
    component: TabsPage,
    children: [
      { path: '', redirect: '/tabs/home' },
      { path: 'home', component: () => import('@/pages/HomePage.vue') },
      { path: 'map', component: () => import('@/pages/MapPage.vue') },
      { path: 'wish', component: () => import('@/pages/WishPage.vue') },
      { path: 'timeline', component: () => import('@/pages/TimelinePage.vue') },
      { path: 'groups', component: () => import('@/pages/GroupsPage.vue') },
    ],
  },
  // 초대 링크. 코드를 기억해 두고(로그인 전이면 로그인 뒤에) 그룹 탭에서 참여 처리한다.
  { path: '/join/:code', redirect: (to) => { setPendingInvite(String(to.params.code)); return '/tabs/groups' } },
  { path: '/settings', component: () => import('@/pages/SettingsPage.vue') },
  { path: '/guide', component: () => import('@/pages/GuidePage.vue') },
]

const router = createRouter({ history: createWebHistory(), routes })

router.beforeEach((to) => {
  if (to.meta.callback) return true
  const loggedIn = !!getToken()
  if (!loggedIn && !to.meta.public) return '/login'
  if (loggedIn && to.meta.public) return '/tabs/home'
  return true
})

export default router
