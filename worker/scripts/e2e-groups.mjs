// 로컬 Worker(npm run dev, APP_ENV=local)에 대고 그룹 흐름을 끝까지 확인한다. `node scripts/e2e-groups.mjs`
// 테스트 계정 세 개를 만들고, 끝나면 탈퇴시켜 흔적을 지운다.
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
const eat = (groupId, name, extra = {}) => ({
  groupId, eatenAt: new Date().toISOString(), rating: 4, memo: null, menus: ['국밥'], source: 'manual',
  place: { id: randomUUID(), name, type: 'restaurant', lat: 37.5, lng: 127.0 }, ...extra,
})

const stamp = Date.now()
const [a, b, c] = await Promise.all([login('e2e-A-' + stamp), login('e2e-B-' + stamp), login('e2e-C-' + stamp)])
const steps = []
const step = (name) => { steps.push(name); console.log('ok -', name) }

try {
  // 가입하면 혼자 쓰는 그룹이 하나 있다.
  const mine = (await call('GET', '/groups', null, a)).data
  assert.equal(mine.length, 1)
  assert.equal(mine[0].members.length, 1)
  step('새 사용자에게 혼자 쓰는 그룹이 자동으로 생긴다')

  // 그룹 만들기(이름만) → 초대 코드
  const team = (await call('POST', '/groups', { name: '점심 모임' }, a)).data
  assert.match(team.inviteCode, /^[A-Z2-9]{8}$/)
  step('이름만으로 그룹을 만들면 초대 코드가 나온다')

  // 구성원이 아닌 사람은 기록할 수도 볼 수도 없다.
  const id1 = randomUUID()
  assert.equal((await call('PUT', '/eats/' + id1, eat(team.id, 'e2e 국밥집'), b)).errorCode, 'NOT_GROUP_MEMBER')
  step('구성원이 아니면 그 그룹에 기록할 수 없다')

  // B 가 코드로 참여(소문자·하이픈으로 적어도 된다). 두 번 눌러도 한 번만 들어간다.
  const typed = team.inviteCode.toLowerCase().replace(/(.{4})/, '$1-')
  const joined = (await call('POST', '/groups/join', { code: typed }, b)).data
  assert.equal(joined.id, team.id)
  assert.equal((await call('POST', '/groups/join', { code: team.inviteCode }, b)).data.members.length, 2)
  assert.equal((await call('POST', '/groups/join', { code: 'ZZZZZZZZ' }, b)).errorCode, 'INVITE_NOT_FOUND')
  step('초대 코드로 참여한다(중복 참여 없음, 틀린 코드는 안내)')

  // A 가 그룹에 기록 → B 에게 보인다(기록한 사람 이름 포함). C 에게는 안 보인다.
  const saved = (await call('PUT', '/eats/' + id1, eat(team.id, 'e2e 국밥집'), a)).data
  assert.equal(saved.groupId, team.id)
  const seenByB = (await call('GET', '/eats', null, b)).data.find((e) => e.id === id1)
  assert.equal(seenByB.userName, 'e2e-A-' + stamp)
  assert.equal((await call('GET', '/eats', null, c)).data.some((e) => e.id === id1), false)
  step('그룹 기록은 구성원 모두에게 보이고, 다른 사람에게는 안 보인다')

  // B 가 같은 장소에 "또 갔어요" → 그룹 기록 2건, 같은 장소 한 곳.
  const id2 = randomUUID()
  await call('PUT', '/eats/' + id2, { ...eat(team.id, 'e2e 국밥집'), place: { id: saved.place.id, name: saved.place.name, type: 'restaurant' } }, b)
  const teamEats = (await call('GET', '/eats', null, a)).data.filter((e) => e.groupId === team.id)
  assert.equal(teamEats.length, 2)
  assert.equal(new Set(teamEats.map((e) => e.place.id)).size, 1)
  step('다른 구성원이 같은 곳을 기록하면 같은 장소로 합산된다')

  // 구성원이면 남의 기록도 고치고 지울 수 있다. C 는 못 한다.
  const edited = (await call('PUT', '/eats/' + id1, { ...eat(team.id, 'e2e 국밥집'), rating: 2.5, place: { id: saved.place.id, name: saved.place.name, type: 'restaurant' } }, b)).data
  assert.equal(edited.rating, 2.5)
  assert.equal(edited.userName, 'e2e-A-' + stamp) // 기록한 사람은 그대로
  assert.equal((await call('PUT', '/eats/' + id1, eat((await call('GET', '/groups', null, c)).data[0].id, 'x'), c)).errorCode, 'ID_CONFLICT')
  await call('DELETE', '/eats/' + id1, null, c)
  assert.equal((await call('GET', '/eats', null, a)).data.some((e) => e.id === id1), true)
  step('구성원은 그룹 기록을 고칠 수 있고, 외부인은 고치거나 지울 수 없다')

  // 직접 등록한 장소는 같은 그룹 구성원에게 후보로 나온다.
  const found = (await call('GET', '/places/search?q=' + encodeURIComponent('e2e 국밥'), null, b)).data.candidates
  assert.ok(found.some((p) => p.placeId === saved.place.id))
  const notFound = (await call('GET', '/places/search?q=' + encodeURIComponent('e2e 국밥'), null, c))
  assert.ok(!(notFound.data?.candidates ?? []).some((p) => p.placeId === saved.place.id))
  step('직접 등록한 장소는 그룹 구성원에게만 후보로 나온다')

  // 위치 없이 기록된 곳에 구성원이 지도에서 위치를 지정한다. 외부인은 못 한다.
  const id3 = randomUUID()
  const noPin = (await call('PUT', '/eats/' + id3, { ...eat(team.id, 'e2e 위치없는집'), place: { id: randomUUID(), name: 'e2e 위치없는집', type: 'etc' } }, a)).data
  assert.equal(noPin.place.lat, null)
  assert.equal((await call('PUT', '/places/' + noPin.place.id + '/location', { lat: 37.51, lng: 127.01 }, c)).status, 404)
  assert.equal((await call('PUT', '/places/' + noPin.place.id + '/location', { lat: 999, lng: 1 }, b)).status, 422)
  assert.equal((await call('PUT', '/places/' + noPin.place.id + '/location', { lat: 37.51, lng: 127.01 }, b)).data.lat, 37.51)
  assert.equal((await call('GET', '/eats', null, a)).data.find((e) => e.id === id3).place.lng, 127.01)
  step('위치 없는 곳에 구성원이 지도에서 위치를 지정할 수 있다')

  // 이름 바꾸기, 초대 코드 다시 만들기(예전 코드는 못 쓴다).
  assert.equal((await call('PUT', '/groups/' + team.id, { name: '점심 원정대' }, b)).data.name, '점심 원정대')
  const renewed = (await call('POST', `/groups/${team.id}/invite-code`, null, a)).data
  assert.notEqual(renewed.inviteCode, team.inviteCode)
  assert.equal((await call('POST', '/groups/join', { code: team.inviteCode }, c)).errorCode, 'INVITE_NOT_FOUND')
  step('이름을 바꾸고 초대 코드를 새로 만들 수 있다')

  // B 가 나가면 B 에게는 안 보이고, 기록은 그룹에 남는다.
  await call('DELETE', `/groups/${team.id}/members/me`, null, b)
  assert.equal((await call('GET', '/eats', null, b)).data.some((e) => e.groupId === team.id), false)
  assert.equal((await call('GET', '/eats', null, a)).data.filter((e) => e.groupId === team.id).length, 3)
  step('나간 사람에게는 안 보이고, 기록은 그룹에 남는다')

  // 마지막 한 명이 나가면 그룹이 사라지고, 그룹이 하나도 없으면 새로 생긴다.
  const only = (await call('GET', '/groups', null, c)).data[0]
  const after = (await call('DELETE', `/groups/${only.id}/members/me`, null, c)).data
  assert.equal(after.length, 1)
  assert.notEqual(after[0].id, only.id)
  step('그룹을 모두 나가도 혼자 쓰는 그룹이 다시 생긴다')
} finally {
  for (const token of [a, b, c]) await call('DELETE', '/users/me', null, token)
}
console.log(`\n${steps.length}단계 통과`)
