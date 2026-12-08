// 카카오 결과와 공공데이터의 짝 맞추기 비율을 실제 데이터로 재 본다(결과는 화면에만 찍고 저장하지 않는다).
// `node --import tsx scripts/match-lab.mjs [verbose]`  — 키는 .dev.vars 에서 읽는다.
import { readFileSync } from 'node:fs'
import { kakaoCategory, publicInRadius, findPublicMatch, distanceMeters, normalizeName } from '../src/lib/places.ts'

const vars = Object.fromEntries(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').split(/\r?\n/)
  .filter((l) => l.includes('=') && !l.trim().startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]))
const verbose = process.argv.includes('verbose')
const spots = [['강남역', 37.4979, 127.0276], ['홍대입구', 37.5572, 126.9245], ['시청', 37.5657, 126.9769], ['판교역', 37.3948, 127.1112], ['부산 서면', 35.1577, 129.0592]]
const radius = 200
let total = 0
let matched = 0
for (const [label, lat, lng] of spots) {
  const [pub, ...kakaoLists] = await Promise.all([
    publicInRadius(vars.PUBLIC_DATA_SERVICE_KEY, lat, lng, radius + 150),
    ...['FD6', 'CE7', 'CS2'].map((code) => kakaoCategory(vars.KAKAO_REST_API_KEY, code, lat, lng, radius)),
  ])
  const kakao = kakaoLists.flat()
  const used = new Set()
  let hit = 0
  const misses = []
  for (const k of kakao) {
    const m = findPublicMatch(k.name, k.lat, k.lng, pub.filter((p) => !used.has(p.publicId)))
    if (m) { used.add(m.publicId); hit += 1; if (verbose) console.log(`  ✓ ${k.name}  ←  ${m.name} (${Math.round(distanceMeters(k.lat, k.lng, m.lat, m.lng))}m)`) } else misses.push(k)
  }
  total += kakao.length
  matched += hit
  console.log(`${label}: 카카오 ${kakao.length}곳 중 ${hit}곳 짝 맞음 (공공 ${pub.length}건)`)
  if (verbose) {
    for (const k of misses) {
      // 이름 앞 두 글자가 같은 가까운 공공데이터 항목을 후보로 보여 준다(왜 안 맞았는지 보려고).
      const head = normalizeName(k.name).slice(0, 2)
      const near = pub.map((p) => ({ p, d: Math.round(distanceMeters(k.lat, k.lng, p.lat, p.lng)) }))
        .filter(({ p, d }) => d <= 150 && normalizeName(p.name).includes(head)).sort((a, b) => a.d - b.d).slice(0, 2)
      console.log(`  ✗ ${k.name}` + (near.length ? '  ?  ' + near.map(({ p, d }) => `${p.name} (${d}m)`).join(' | ') : ''))
    }
  }
}
console.log(`합계: ${total}곳 중 ${matched}곳 (${Math.round(matched / total * 100)}%)`)
