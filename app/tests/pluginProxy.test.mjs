// Capacitor 플러그인 객체는 어떤 이름을 물어도 함수를 내주는 Proxy 다. 그래서 .then 도 있는 것처럼 보이고,
// async 함수가 이 객체를 그대로 돌려주면 await 가 끝나지 않는다(폰에서 OTA 와 로그인이 멈춘 원인).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { registerPlugin } from '@capacitor/core'

const settles = (promise, ms = 300) => Promise.race([promise.then(() => true), new Promise((r) => setTimeout(() => r(false), ms))])

test('플러그인 객체를 async 함수에서 그대로 돌려주면 끝나지 않는다', async () => {
  // 진짜 플러그인 객체도 .then 을 함수로 내준다(부르지는 않는다. 부르면 "웹에서는 구현되지 않음" 오류가 난다).
  assert.equal(typeof registerPlugin('OemProxyProbe').then, 'function')
  // 폰에서의 동작을 흉내 낸 객체: 어떤 이름이든 네이티브 호출 함수를 내주고, then 이라는 네이티브 메서드는 없으니 답이 오지 않는다.
  const plugin = new Proxy({}, { get: () => () => new Promise(() => {}) })
  assert.equal(await settles((async () => plugin)()), false)
  assert.equal(await settles((async () => ({ plugin }))()), true) // 다른 객체에 담아 돌려주면 끝난다
})

test('소스에 플러그인 객체를 그대로 돌려주는 불러오기가 없다', () => {
  const files = []
  const walk = (dir) => { for (const name of readdirSync(dir)) { const p = join(dir, name); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|vue)$/.test(name)) files.push(p) } }
  walk(new URL('../src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
  const bad = /=>\s*\(await import\(['"]@(capacitor|capgo|capacitor-community)[^)]*\)\)\.\w+\s*$/m
  assert.deepEqual(files.filter((p) => bad.test(readFileSync(p, 'utf8').replaceAll('\r', ''))), [])
})
