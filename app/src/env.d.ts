/// <reference types="vite/client" />
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}

// vite.config.ts 의 define 으로 들어온다.
declare const __BUILD_ID__: string
declare const __APP_VERSION__: string
