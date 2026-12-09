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
//   assets/feature-graphic.png  1024x500  Play 스토어 그래픽 이미지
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

// Play 스토어 그래픽 이미지(1024x500, 투명 없음). 왼쪽에 핀, 오른쪽에 이름과 한 줄 소개.
const pin = (x, y, scale, opacity) =>
  `<g transform="translate(${x} ${y}) scale(${scale})" opacity="${opacity}"><path d="M0 170 C0 170 -95 77 -95 0 A95 95 0 1 1 95 0 C95 77 0 170 0 170 Z" fill="#ffffff"/><circle r="34" fill="#e8590c"/></g>`
const feature = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 500" width="1024" height="500">${defs}
  <rect width="1024" height="500" fill="url(#bg)"/>
  <g stroke="#ffffff" stroke-opacity="0.13" stroke-width="18" stroke-linecap="round" fill="none">
    <path d="M-20 400 C200 330 330 470 560 380 S900 300 1060 360"/>
    <path d="M640 -20 C600 120 760 200 720 330 S780 480 760 540"/>
    <path d="M-20 120 C140 150 260 70 420 110"/>
  </g>
  ${pin(952, 62, 0.34, 0.45)}${pin(610, 400, 0.3, 0.4)}${pin(900, 392, 0.4, 0.4)}
  <g transform="translate(-46 -22) scale(0.53)">${foreground}</g>
  <g fill="#ffffff" font-family="Malgun Gothic, 'Noto Sans KR', sans-serif">
    <text x="410" y="232" font-size="84" font-weight="700" letter-spacing="-2">모두의 먹지도</text>
    <text x="414" y="296" font-size="36" opacity="0.95">우리가 먹은 곳이 지도에 쌓여요</text>
  </g>
</svg>`
await sharp(Buffer.from(feature)).resize(1024, 500).flatten({ background: '#d9480f' }).png().toFile('assets/feature-graphic.png')

console.log('만들었습니다:', [...Object.keys(files).map((n) => `assets/${n}.png`), 'assets/play-store-512.png', 'assets/feature-graphic.png', 'public/favicon.svg'].join(', '))
