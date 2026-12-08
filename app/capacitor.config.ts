import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.oureatmap.app',
  appName: '우리의 먹지도',
  webDir: 'dist',
  // WebView 주소가 https://localhost 가 된다. Worker 의 CORS_ORIGINS 와 NCP 지도 키의 서비스 URL 에 같은 값이 있어야 한다.
  server: { androidScheme: 'https' },
}

export default config
