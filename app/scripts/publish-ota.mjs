// OTA 묶음을 만든다. 스토어를 거치지 않고 앱 화면(HTML·JS·CSS)만 새로 내보낼 때 쓴다.
//
//   cd app
//   node scripts/publish-ota.mjs                 묶음 만들기
//   node scripts/publish-ota.mjs --min-native=3  versionCode 3 이상인 설치본만 받게 하기
//   cd ../worker && npm run deploy               서버에 올리기(이때부터 폰이 받는다)
//
// 하는 일
//   1) 운영용으로 빌드한다(.env 의 VITE_API_BASE_URL 사용). 빌드 시각이 묶음 번호(buildId)가 된다.
//   2) dist/ 를 zip 으로 묶어 worker/public/ota/bundle-<buildId>.zip 에 둔다. 예전 묶음은 지운다.
//   3) worker/public/ota/latest.json 에 묶음 번호·파일 이름·sha256 을 적는다.
//
// 주의
//   - 새 플러그인·권한처럼 네이티브가 바뀌는 변경은 OTA 로 못 보낸다. AAB 를 새로 올리고,
//     그 화면 묶음이 새 네이티브를 요구하면 --min-native 로 예전 설치본을 막는다.
//   - worker/public/ota/ 는 git 에 올리지 않는다. 이 PC 에서 만든 묶음이 이 PC 의 배포에 실린다.
//     다른 PC 에서 서버를 배포하면 묶음이 빠지므로, 그 PC 에서 이 스크립트를 먼저 돌린다.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import AdmZip from 'adm-zip'

const appDir = fileURLToPath(new URL('..', import.meta.url))
const otaDir = fileURLToPath(new URL('../../worker/public/ota/', import.meta.url))
const minArg = process.argv.find((a) => a.startsWith('--min-native='))
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const minNativeBuild = Number(minArg ? minArg.split('=')[1] : pkg.otaMinNativeBuild ?? 1)
if (!Number.isInteger(minNativeBuild) || minNativeBuild < 1) throw new Error('--min-native 는 1 이상의 정수여야 합니다.')

const env = readFileSync(new URL('../.env', import.meta.url), 'utf8')
if (!/^VITE_API_BASE_URL=https:\/\/\S+/m.test(env)) throw new Error('app/.env 의 VITE_API_BASE_URL 이 https 운영 주소가 아닙니다.')

const buildId = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
const build = spawnSync('npm', ['run', 'build'], { cwd: appDir, stdio: 'inherit', shell: true, env: { ...process.env, VITE_BUILD_ID: buildId } })
if (build.status !== 0) throw new Error('빌드에 실패했습니다.')
if (!existsSync(appDir + 'dist/index.html')) throw new Error('dist/index.html 이 없습니다.')

mkdirSync(otaDir, { recursive: true })
for (const name of readdirSync(otaDir)) if (/^bundle-\d{14}\.zip$/.test(name)) unlinkSync(otaDir + name)

const file = `bundle-${buildId}.zip`
const zip = new AdmZip()
zip.addLocalFolder(appDir + 'dist')
if (zip.getEntries().some((e) => e.entryName.includes(String.fromCharCode(92)))) throw new Error('zip 경로에 역슬래시가 있습니다. 안드로이드에서 풀리지 않습니다.')
if (!zip.getEntry('index.html')) throw new Error('zip 최상위에 index.html 이 없습니다.')
zip.writeZip(otaDir + file)

const checksum = createHash('sha256').update(readFileSync(otaDir + file)).digest('hex')
writeFileSync(otaDir + 'latest.json', JSON.stringify({ buildId, version: pkg.version, file, checksum, minNativeBuild }, null, 2) + '\n')

const kb = Math.round(readFileSync(otaDir + file).length / 1024)
console.log(`\nOTA 묶음을 만들었습니다: ${file} (${kb} KB), 필요한 설치본 versionCode ${minNativeBuild} 이상`)
console.log('서버에 올리려면: cd ../worker && npm run deploy')
