import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.oureatmap.app',
  appName: '우리의 먹지도',
  webDir: 'dist',
  // WebView 주소가 https://localhost 가 된다. Worker 의 CORS_ORIGINS 와 NCP 지도 키의 서비스 URL 에 같은 값이 있어야 한다.
  server: { androidScheme: 'https' },
  plugins: {
    // OTA 는 우리 서버(/ota)에서 직접 받는다(src/services/liveUpdate.ts). Capgo 클라우드는 쓰지 않는다.
    // autoUpdate 를 끄고, 기기 통계를 Capgo 로 보내지 않도록 statsUrl 을 비운다.
    CapacitorUpdater: { autoUpdate: false, statsUrl: '' },
  },
}

export default config
