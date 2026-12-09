// 앱 아이콘을 만든다. 그림은 이 파일 안의 SVG 가 원본이다.
//
//   cd app
//   node scripts/make-icons.mjs
//
// 만드는 것
//   assets/icon-only.png        1024  런처 아이콘(구형), 스토어용 원본
//   assets/icon-foreground.png  1024  적응형 아이콘 앞면(투명 바탕)
//   assets/icon-background.png  1024  적응형 아이콘 뒷면
//   assets/play-store-512.png    512  Play Console 등록용
//   public/favicon.svg                웹 탭 아이콘
// 안드로이드 크기별 파일은 `npx @capacitor/assets generate --android` 가 assets/ 에서 만든다.
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const SIZE = 1024

const defs = `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ff9a57"/>
      <stop offset="1" stop-color="#d9480f"/>
    </linearGradient>
  </defs>`

const background = `<rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>`

// 흰 지도 핀 안에 숟가락과 젓가락. 적응형 아이콘의 안전 영역(가운데 약 61%) 안에 들어간다.
const foreground = `
  <ellipse cx="512" cy="784" rx="78" ry="15" fill="#8f2d06" opacity="0.28"/>
  <path d="M512 777 C512 777 322 592 322 437 A190 190 0 1 1 702 437 C702 592 512 777 512 777 Z" fill="#ffffff"/>
  <g fill="#e8590c">
    <ellipse cx="462" cy="392" rx="41" ry="55"/>
    <rect x="449" y="425" width="26" height="124" rx="13"/>
    <rect x="537" y="339" width="21" height="210" rx="10.5"/>
    <rect x="577" y="339" width="21" height="210" rx="10.5"/>
  </g>`

const svg = (body, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}"${extra}>${defs}${body}\n</svg>\n`

const files = {
  'icon-only': svg(background + foreground),
  'icon-foreground': svg(foreground),
  'icon-background': svg(background),
}

mkdirSync('assets', { recursive: true })
mkdirSync('public', { recursive: true })

for (const [name, source] of Object.entries(files)) {
  await sharp(Buffer.from(source)).resize(SIZE, SIZE).png().toFile(`assets/${name}.png`)
}
// Play Console 은 투명 없는 512 PNG 를 받는다.
await sharp(Buffer.from(files['icon-only'])).resize(512, 512).flatten({ background: '#d9480f' }).png().toFile('assets/play-store-512.png')

// 웹 탭 아이콘은 모서리를 둥글게 한다.
const rounded = `<clipPath id="r"><rect width="${SIZE}" height="${SIZE}" rx="224"/></clipPath><g clip-path="url(#r)">${background}${foreground}</g>`
writeFileSync('public/favicon.svg', svg(rounded))

console.log('만들었습니다:', [...Object.keys(files).map((n) => `assets/${n}.png`), 'assets/play-store-512.png', 'public/favicon.svg'].join(', '))
