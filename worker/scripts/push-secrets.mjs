// 운영 Worker 에 시크릿을 넣는다. 값은 화면에 출력하지 않는다.
//
//   cd worker
//   node scripts/push-secrets.mjs
//
// - 구글·카카오·공공데이터 키는 .dev.vars 에서 읽는다.
// - JWT_SECRET_KEY 는 운영용으로 새로 만든다(개발용과 다르게). 다시 실행하면 새 값으로 바뀌어 기존 로그인이 풀린다.
//   그래서 이미 있으면 그대로 두고, 바꾸려면 --new-jwt 를 붙인다.
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'

const KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'KAKAO_REST_API_KEY', 'KAKAO_CLIENT_SECRET', 'PUBLIC_DATA_SERVICE_KEY']

const vars = {}
for (const line of readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
  if (m) vars[m[1]] = m[2].replace(/^["']|["']$/g, '')
}

const secrets = {}
const missing = []
for (const key of KEYS) (vars[key] ? (secrets[key] = vars[key]) : missing.push(key))

const run = (args, input) => spawnSync('npx', ['wrangler', ...args], { input, encoding: 'utf8', shell: true })

const list = run(['secret', 'list', '--format', 'json'])
const existing = (() => { try { return JSON.parse(list.stdout).map((s) => s.name) } catch { return [] } })()
if (!existing.includes('JWT_SECRET_KEY') || process.argv.includes('--new-jwt')) {
  secrets.JWT_SECRET_KEY = randomBytes(48).toString('base64url')
}

const result = run(['secret', 'bulk'], JSON.stringify(secrets))
const ok = result.status === 0
console.log(ok ? '시크릿을 넣었습니다:' : '시크릿을 넣지 못했습니다:', Object.keys(secrets).join(', '))
if (!ok) console.log((result.stderr || result.stdout || '').replace(/[A-Za-z0-9_-]{24,}/g, '***').slice(-800))
if (missing.length) console.log('.dev.vars 에 값이 없어 건너뛴 것:', missing.join(', '))
process.exit(ok ? 0 : 1)
