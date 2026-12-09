// 로컬 Worker(npm run dev, APP_ENV=local)에 대고 먹자 목록 흐름을 확인한다. `node scripts/e2e-wishes.mjs`
// 테스트 계정 두 개를 만들고, 끝나면 탈퇴시켜 흔적을 지운다.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const BASE = process.env.API ?? 'http://localhost:8787/api/v1'
const call = async (method, path, body, token) => {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, ...(await res.json()) }
}
const login = async (name) => (await call('POST', '/auth/dev-login', { name })).data.token
const stamp = Date.now()
const [a, b] = await Promise.all([login('e2e-wA-' + stamp), login('e2e-wB-' + stamp)])
let steps = 0
const step = (name) => { steps += 1; console.log('ok -', name) }

try {
  const team = (await call('POST', '/groups', { name: '먹자 모임' }, a)).data

  const laterId = randomUUID()
  const later = (await call('PUT', '/wishes/' + laterId, { groupId: team.id, kind: 'later', title: ' 곱창 ', placeName: '을지로' }, a)).data
  assert.equal(later.title, '곱창')
  assert.equal(later.kind, 'later')
  assert.deepEqual(later.months, [])
  assert.equal(later.doneAt, null)
  step('담에먹자를 올린다(먹을 것만 있으면 된다)')

  const seasonId = randomUUID()
  const season = (await call('PUT', '/wishes/' + seasonId, { groupId: team.id, kind: 'season', title: '방어회', months: [12, 11, 1, 2] }, a)).data
  assert.deepEqual(season.months, [1, 2, 11, 12])
  assert.equal((await call('PUT', '/wishes/' + randomUUID(), { groupId: team.id, kind: 'season', title: '굴', months: [] }, a)).status, 422)
  assert.equal((await call('PUT', '/wishes/' + randomUUID(), { groupId: team.id, kind: 'later', title: '' }, a)).status, 422)
  step('시즌먹자는 먹는 달이 있어야 한다')

  assert.equal((await call('PUT', '/wishes/' + randomUUID(), { groupId: team.id, kind: 'later', title: '몰래' }, b)).errorCode, 'NOT_GROUP_MEMBER')
  assert.equal((await call('GET', '/wishes', null, b)).data.length, 0)
  assert.equal((await call('PUT', '/wishes/' + laterId, { kind: 'later', title: '가로채기' }, b)).errorCode, 'ID_CONFLICT')
  step('구성원이 아니면 올릴 수도 볼 수도 고칠 수도 없다')

  await call('POST', '/groups/join', { code: team.inviteCode }, b)
  const seen = (await call('GET', '/wishes', null, b)).data
  assert.deepEqual(seen.map((w) => w.title).sort(), ['곱창', '방어회'])
  assert.ok(seen.every((w) => w.userName === 'e2e-wA-' + stamp))
  step('그룹에 들어온 사람에게 목록이 보인다(올린 사람 이름과 함께)')

  const doneAt = new Date().toISOString()
  const eaten = (await call('PUT', '/wishes/' + laterId, { groupId: team.id, kind: 'later', title: '곱창', placeName: '을지로', doneAt }, b)).data
  assert.equal(eaten.doneAt, doneAt)
  assert.equal(eaten.userName, 'e2e-wA-' + stamp)
  step('다른 구성원이 "먹었어요"를 눌러도 올린 사람은 그대로다')

  assert.equal((await call('DELETE', '/wishes/' + seasonId, null, b)).status, 200)
  assert.equal((await call('DELETE', '/wishes/' + seasonId, null, b)).status, 200)
  assert.deepEqual((await call('GET', '/wishes', null, a)).data.map((w) => w.title), ['곱창'])
  await call('PUT', '/wishes/' + seasonId, { groupId: team.id, kind: 'season', title: '방어회', months: [11, 12, 1, 2] }, b)
  assert.equal((await call('GET', '/wishes', null, a)).data.length, 2)
  step('지우기는 여러 번 눌러도 같고, 같은 번호로 다시 올리면 되살아난다(실행 취소)')

  await call('DELETE', '/groups/' + team.id + '/members/me', null, b)
  assert.equal((await call('GET', '/wishes', null, b)).data.length, 0)
  assert.equal((await call('GET', '/wishes', null, a)).data.length, 2)
  step('그룹에서 나가면 그 그룹의 목록이 안 보이고, 목록은 그룹에 남는다')

  console.log(`${steps}단계 통과`)
} finally {
  await Promise.all([a, b].map((t) => call('DELETE', '/users/me', null, t)))
}
