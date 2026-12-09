import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import pkg from './package.json' with { type: 'json' }

// 화면 묶음을 빌드한 시각(UTC, yyyymmddHHMMSS). OTA 가 새 묶음인지 가릴 때 쓴다.
// scripts/publish-ota.mjs 는 VITE_BUILD_ID 로 같은 값을 넘긴다.
const buildId = process.env.VITE_BUILD_ID || new Date().toISOString().replace(/\D/g, '').slice(0, 14)

export default defineConfig({
  plugins: [vue()],
  define: { __BUILD_ID__: JSON.stringify(buildId), __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5173, strictPort: true },
})
