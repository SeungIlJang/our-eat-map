import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fcmBody, parseServiceAccount, serviceJwt } from '../src/lib/fcm.ts'
import { koreaMonth, seasonPlan, seasonPush, seasonStartsIn, wishPush } from '../src/lib/push.ts'

test('서비스 계정 읽기: 모양이 맞지 않으면 null', () => {
  assert.equal(parseServiceAccount(undefined), null)
  assert.equal(parseServiceAccount('not json'), null)
  assert.equal(parseServiceAccount('{"project_id":"p"}'), null)
  assert.deepEqual(parseServiceAccount('{"project_id":"p","client_email":"e","private_key":"k"}'), { projectId: 'p', clientEmail: 'e', privateKey: 'k' })
})

test('구글에 낼 서명: 검증되는 RS256 JWT', async () => {
  // 테스트용으로 그 자리에서 만든 키(실제 키가 아니다).
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64')
  const pem = `-----BEGIN PRIVATE KEY-----\\n${der.match(/.{1,64}/g).join('\\n')}\\n-----END PRIVATE KEY-----\\n` // secret 에 \n 글자로 들어간 꼴
  const jwt = await serviceJwt({ projectId: 'p', clientEmail: 'svc@example.test', privateKey: pem }, 1_700_000_000)
  const [head, body, sig] = jwt.split('.')
  const claims = JSON.parse(Buffer.from(body, 'base64url').toString())
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url').toString()), { alg: 'RS256', typ: 'JWT' })
  assert.equal(claims.iss, 'svc@example.test')
  assert.equal(claims.aud, 'https://oauth2.googleapis.com/token')
  assert.equal(claims.exp - claims.iat, 3600)
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pair.publicKey, Buffer.from(sig, 'base64url'), new TextEncoder().encode(`${head}.${body}`)))
})

test('먹자 올림 알림 문구와 눌렀을 때 갈 곳', () => {
  const later = wishPush({ groupId: 'g1', groupName: '페르소나', userName: '미아', title: '마라탕', placeName: '탕화쿵푸', kind: 'later' })
  assert.deepEqual(later, { title: '페르소나 · 담에먹자', body: '미아님이 올렸어요: 마라탕 · 탕화쿵푸', data: { open: 'wish', groupId: 'g1', tab: 'later' } })
  const season = wishPush({ groupId: 'g1', groupName: '페르소나', userName: '미아', title: '주꾸미', placeName: null, kind: 'season' })
  assert.equal(season.title, '페르소나 · 시즌먹자')
  assert.equal(season.body, '미아님이 올렸어요: 주꾸미')
  assert.equal(wishPush({ groupId: 'g', groupName: 'g', userName: 'u', title: '가'.repeat(100), placeName: null, kind: 'later' }).body.length, 'u님이 올렸어요: '.length + 60)
})

test('FCM 요청 본문', () => {
  assert.deepEqual(fcmBody('tok', { title: 't', body: 'b', data: { open: 'wish' } }),
    { message: { token: 'tok', notification: { title: 't', body: 'b' }, data: { open: 'wish' }, android: { priority: 'HIGH' } } })
})

test('시즌 푸시: 철의 첫 달에만, 사람마다 하나로 묶는다', () => {
  assert.equal(seasonStartsIn([11, 12, 1, 2], 11), true)
  assert.equal(seasonStartsIn([11, 12, 1, 2], 12), false) // 이어지는 달
  assert.equal(seasonStartsIn([11, 12, 1, 2], 1), false) // 해를 넘겨 이어지는 달
  assert.equal(seasonStartsIn([3, 4, 9], 9), true)
  assert.equal(seasonStartsIn([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 1), false) // 1년 내내
  assert.equal(seasonStartsIn([], 1), false)
  const rows = [
    { userId: 1, title: '방어회', months: [11, 12, 1] },
    { userId: 1, title: '굴', months: [11, 12] },
    { userId: 1, title: '굴', months: [11] }, // 다른 그룹에 같은 이름
    { userId: 1, title: '주꾸미', months: [3, 4] },
    { userId: 2, title: '방어회', months: [11, 12, 1] },
  ]
  assert.deepEqual([...seasonPlan(rows, 11)], [[1, ['방어회', '굴']], [2, ['방어회']]])
  assert.equal(seasonPlan(rows, 12).size, 0)
  assert.deepEqual(seasonPush(11, ['방어회', '굴']), { title: '11월, 시즌먹자', body: '방어회, 굴 먹을 철이에요', data: { open: 'wish', tab: 'season' } })
  assert.equal(seasonPush(3, ['가', '나', '다', '라', '마']).body, '가, 나, 다 외 2개 먹을 철이에요')
})

test('시즌 푸시: 예약 시각(UTC)을 한국 달로 읽는다', () => {
  assert.equal(koreaMonth(new Date('2027-01-01T01:00:00Z')), 1)
  assert.equal(koreaMonth(new Date('2026-12-31T16:00:00Z')), 1) // 한국은 이미 1월 1일
})
