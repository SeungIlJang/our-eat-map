// 화면 확인용: 다른 사람(민지) 역할을 대신 한다. `node scripts/demo-friend.mjs <초대코드>`
// 1) 받은 코드로 그룹에 참여해 기록을 두 건 남기고  2) 자기 그룹 "우리 집"을 만들어 그 초대 코드를 출력한다.
// `node scripts/demo-friend.mjs --cleanup` 은 이 계정을 탈퇴시킨다.
import { randomUUID } from 'node:crypto'

const BASE = process.env.API ?? 'http://localhost:8787/api/v1'
const call = async (method, path, body, token) => (await fetch(BASE + path, {
  method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined,
})).json()

const token = (await call('POST', '/auth/dev-login', { name: '민지' })).data.token
if (process.argv[2] === '--cleanup') {
  console.log((await call('DELETE', '/users/me', null, token)).message)
  process.exit(0)
}
const joined = await call('POST', '/groups/join', { code: process.argv[2] }, token)
if (!joined.success) { console.log('참여 실패:', joined.message); process.exit(1) }
const place = { id: randomUUID(), name: '을지로 골목 칼국수', type: 'restaurant', lat: 37.5662, lng: 126.9912 }
for (const [i, menus] of [['칼국수', '만두'], ['칼국수']].entries()) {
  await call('PUT', '/eats/' + randomUUID(), {
    groupId: joined.data.id, eatenAt: new Date(Date.now() - i * 86400000).toISOString(), rating: 4.5 - i, memo: null, menus, source: 'manual',
    place: i === 0 ? place : { id: place.id, name: place.name, type: place.type },
  }, token)
}
const home = (await call('GET', '/groups', null, token)).data.find((g) => g.name === '우리 집') ?? (await call('POST', '/groups', { name: '우리 집' }, token)).data
console.log(`참여: ${joined.data.name} (${joined.data.members.length}명) / 내 그룹 "${home.name}" 초대 코드: ${home.inviteCode}`)
