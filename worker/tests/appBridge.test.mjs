import test from 'node:test'
import assert from 'node:assert/strict'
import { androidIntentUrl, appBridgeHtml } from '../src/lib/appBridge.ts'

const link = 'com.oureatmap.app://auth?state=abc&token=x.y.z'

test('안드로이드 intent 주소', () => {
  assert.equal(androidIntentUrl(link), 'intent://auth?state=abc&token=x.y.z#Intent;scheme=com.oureatmap.app;package=com.oureatmap.app;end')
})

test('안드로이드에서는 버튼이 intent 주소, 그 밖에서는 앱 주소를 연다', () => {
  const android = appBridgeHtml(link, 'Mozilla/5.0 (Linux; Android 14) Chrome/130', false)
  assert.ok(android.includes('href="intent://auth?state=abc&#38;token=x.y.z#Intent;scheme=com.oureatmap.app;package=com.oureatmap.app;end"'))
  assert.ok(android.includes('window.location.replace("com.oureatmap.app://auth?state=abc&token=x.y.z")'))
  assert.ok(android.includes('로그인됐어요'))
  const other = appBridgeHtml(link, 'Mozilla/5.0 (iPhone)', true)
  assert.ok(other.includes('href="com.oureatmap.app://auth?state=abc&#38;token=x.y.z"'))
  assert.ok(other.includes('로그인을 마치지 못했어요'))
})

test('주소에 섞인 태그는 화면을 깨지 못한다', () => {
  const html = appBridgeHtml('com.oureatmap.app://auth?error=%3C/script%3E"><b>', 'Android', true)
  assert.ok(!html.includes('"><b>'))
  assert.ok(!/<\/script>"/.test(html))
})
