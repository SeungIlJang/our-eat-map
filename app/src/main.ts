import { createApp } from 'vue'
import { holdCopy } from '@/services/holdCopy'
import { createPinia } from 'pinia'
import { IonicVue } from '@ionic/vue'
import App from './App.vue'
import router from './router'
import { checkForUpdate, confirmBundleReady, reportLaunch, startUpdateDemo } from './services/liveUpdate'

import '@ionic/vue/css/core.css'
import '@ionic/vue/css/normalize.css'
import '@ionic/vue/css/structure.css'
import '@ionic/vue/css/typography.css'
import '@ionic/vue/css/padding.css'
import '@ionic/vue/css/flex-utils.css'
import '@ionic/vue/css/palettes/dark.system.css'
import './theme/variables.css'

const app = createApp(App).use(IonicVue).use(createPinia()).use(router)
// v-hold-copy: 가게 이름을 길게 누르면 복사한다.
app.directive('hold-copy', holdCopy)
router.isReady().then(() => app.mount('#app'))

// OTA: 묶음이 정상적으로 떴다고 먼저 알리고(늦으면 이전 묶음으로 되돌려진다), 그 다음 새 묶음을 확인한다.
// 켤 때 새 묶음이 있으면 업데이트 화면을 보이고 바로 적용한다.
// 준비 알림이 끝나지 않아도 3초 뒤에는 업데이트 확인으로 넘어간다(알림이 멈추면 업데이트를 영영 못 받는다).
reportLaunch()
void Promise.race([confirmBundleReady(), new Promise((resolve) => setTimeout(resolve, 3000))]).then(() => checkForUpdate('now'))
startUpdateDemo()
// 앱으로 돌아올 때도 확인한다. 받은 묶음은 그다음에 뒤로 가거나 다시 켤 때 적용된다.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void checkForUpdate('later') })
