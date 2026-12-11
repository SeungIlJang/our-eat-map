import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { AppleAuthError, appleClientSecret, canCallApple, verifyAppleIdentityToken } from '../src/lib/apple.ts'
import { b64url, fromB64url } from '../src/lib/jwt.ts'

const subtle = webcrypto.subtle
const AUD = 'com.oureatmap.app'
const NOW = 1_800_000_000
const RAW_NONCE = 'a'.repeat(64)

const sha256Hex = async (value) => Buffer.from(await subtle.digest('SHA-256', new TextEncoder().encode(value))).toString('hex')

// Apple 대신 서명할 키 한 쌍. 공개 키는 Apple 이 내려 주는 모양(JWK)으로 넘긴다.
const pair = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
const publicJwk = await subtle.exportKey('jwk', pair.publicKey)
const KEYS = [{ kid: 'test-key', kty: 'RSA', alg: 'RS256', n: publicJwk.n, e: publicJwk.e }]

async function makeToken(claims = {}, header = {}) {
  const body = `${b64url(JSON.stringify({ alg: 'RS256', kid: 'test-key', ...header }))}.${b64url(JSON.stringify({
    iss: 'https://appleid.apple.com', aud: AUD, sub: '001234.abcd.5678', iat: NOW - 5, exp: NOW + 600,
    nonce: await sha256Hex(RAW_NONCE), email: 'someone@privaterelay.appleid.com', email_verified: 'true', ...claims,
  }))}`
  const signature = await subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(body))
  return `${body}.${b64url(signature)}`
}

const verify = (token, options = {}) => verifyAppleIdentityToken(token, { audience: AUD, rawNonce: RAW_NONCE, keys: KEYS, now: NOW, ...options })

test('바른 토큰이면 Apple 계정 식별 값과 이메일을 돌려준다', async () => {
  assert.deepEqual(await verify(await makeToken()), { sub: '001234.abcd.5678', email: 'someone@privaterelay.appleid.com' })
})

test('확인되지 않은 이메일은 쓰지 않는다', async () => {
  assert.equal((await verify(await makeToken({ email_verified: 'false' }))).email, null)
  assert.equal((await verify(await makeToken({ email: undefined }))).email, null)
  assert.equal((await verify(await makeToken({ email_verified: true }))).email, 'someone@privaterelay.appleid.com')
})

test('다른 앱이 받은 토큰은 받지 않는다', async () => {
  await assert.rejects(verify(await makeToken({ aud: 'com.other.app' })), /wrong audience/)
  await assert.rejects(verify(await makeToken(), { audience: '' }), /wrong audience/)
})

test('발급자·만료·발급 시각을 확인한다', async () => {
  await assert.rejects(verify(await makeToken({ iss: 'https://evil.example' })), /wrong issuer/)
  await assert.rejects(verify(await makeToken({ exp: NOW - 1 })), /expired/)
  await assert.rejects(verify(await makeToken({ iat: NOW - 3600 })), /stale token/)
})

test('이번 로그인 요청의 nonce 가 아니면 받지 않는다(다시 쓰기 방지)', async () => {
  await assert.rejects(verify(await makeToken(), { rawNonce: 'b'.repeat(64) }), /nonce mismatch/)
  await assert.rejects(verify(await makeToken({ nonce: undefined })), /nonce mismatch/)
})

test('서명이 틀리거나 내용이 바뀐 토큰은 받지 않는다', async () => {
  const token = await makeToken()
  const [h, , s] = token.split('.')
  const forged = `${h}.${b64url(JSON.stringify({ iss: 'https://appleid.apple.com', aud: AUD, sub: 'someone-else', iat: NOW, exp: NOW + 600, nonce: await sha256Hex(RAW_NONCE) }))}.${s}`
  await assert.rejects(verify(forged), /bad signature/)
  await assert.rejects(verify('not-a-token'), AppleAuthError)
})

test('서명 없는 토큰(alg none)·모르는 키는 받지 않는다', async () => {
  await assert.rejects(verify(await makeToken({}, { alg: 'none' })), /unexpected algorithm/)
  await assert.rejects(verify(await makeToken({}, { alg: 'HS256' })), /unexpected algorithm/)
  await assert.rejects(verify(await makeToken({}, { kid: 'unknown' })), /unknown key/)
})

test('client secret: Apple 키로 서명한 5분짜리 ES256 JWT', async () => {
  const ec = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const der = Buffer.from(await subtle.exportKey('pkcs8', ec.privateKey)).toString('base64')
  // wrangler secret 에 줄바꿈이 \n 글자로 들어간 경우까지 읽는지 본다.
  const pem = `-----BEGIN PRIVATE KEY-----\\n${der.match(/.{1,64}/g).join('\\n')}\\n-----END PRIVATE KEY-----`
  const cfg = { clientId: AUD, teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey: pem }
  assert.equal(canCallApple(cfg), true)
  assert.equal(canCallApple({ clientId: AUD }), false)

  const secret = await appleClientSecret(cfg, NOW)
  const [h, p, s] = secret.split('.')
  assert.deepEqual(JSON.parse(Buffer.from(fromB64url(h)).toString()), { alg: 'ES256', kid: 'KEY1234567', typ: 'JWT' })
  assert.deepEqual(JSON.parse(Buffer.from(fromB64url(p)).toString()), { iss: 'TEAM123456', iat: NOW, exp: NOW + 300, aud: 'https://appleid.apple.com', sub: AUD })
  assert.equal(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, ec.publicKey, fromB64url(s), new TextEncoder().encode(`${h}.${p}`)), true)
})
