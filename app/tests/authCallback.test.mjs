import test from 'node:test'
import assert from 'node:assert/strict'
import { callbackParams } from '../src/lib/authCallback.ts'

const WEB = 'https://eat.example.com'
const PATH = '/auth/callback'
const read = (url) => callbackParams(url, WEB, PATH)

test('앱 딥링크에서 값을 꺼낸다', () => {
  const p = read('com.oureatmap.app://auth?state=abc&token=x.y.z')
  assert.equal(p.get('state'), 'abc')
  assert.equal(p.get('token'), 'x.y.z')
  assert.equal(read('com.oureatmap.app://auth/?state=abc&error=ACCESS_DENIED').get('error'), 'ACCESS_DENIED')
  assert.equal(read('com.oureatmap.app://auth#state=abc&token=t').get('token'), 't')
  assert.equal(read('COM.OUREATMAP.APP://auth?state=a').get('state'), 'a')
  assert.equal([...read('com.oureatmap.app://auth')].length, 0)
})

test('URL 객체가 앱 전용 주소를 다르게 읽어도 결과가 같다', () => {
  // 오래된 WebView 는 host 를 '' 로, 경로를 '//auth' 로 읽는다. 여기서는 URL 객체를 쓰지 않으므로 영향이 없다.
  const original = globalThis.URL
  globalThis.URL = class { constructor() { throw new Error('URL 을 쓰면 안 된다') } }
  try {
    assert.equal(read('com.oureatmap.app://auth?state=abc&token=x.y.z').get('token'), 'x.y.z')
    assert.equal(read(`${WEB}${PATH}#state=abc&token=w`).get('token'), 'w')
  } finally {
    globalThis.URL = original
  }
})

test('로그인 결과가 아닌 주소는 받지 않는다', () => {
  assert.equal(read('com.oureatmap.app://join?code=ABCD1234'), null)
  assert.equal(read('com.oureatmap.app://authx?token=t'), null)
  assert.equal(read('com.oureatmap.app://auth/extra?token=t'), null)
  assert.equal(read('com.other.app://auth?token=t'), null)
  assert.equal(read('https://evil.example.com/auth/callback#token=t'), null)
  assert.equal(read(`${WEB}/other#token=t`), null)
  assert.equal(read(`${WEB}.evil.com${PATH}#token=t`), null)
  assert.equal(callbackParams(`${WEB}${PATH}#token=t`, null, PATH), null)
})

test('웹 복귀 주소에서 값을 꺼낸다', () => {
  assert.equal(read(`${WEB}${PATH}#state=abc&token=w`).get('token'), 'w')
  assert.equal(read(`${WEB}${PATH}?state=abc&error=LOGIN_FAILED`).get('error'), 'LOGIN_FAILED')
})
