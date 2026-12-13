// 아이폰 앱의 아이콘과 시작 화면을 만든다. 그림의 원본은 scripts/make-icons.mjs 가 만든 assets/icon-only.png 와 public/favicon.svg 다.
//
//   cd app
//   node scripts/make-icons.mjs        (그림을 고쳤을 때)
//   node scripts/make-ios-assets.mjs
//
// 만드는 것 (ios/App/App/Assets.xcassets)
//   AppIcon.appiconset/AppIcon-512@2x.png   1024  App Store 는 투명 없는 아이콘만 받는다.
//   Splash.imageset/splash-2732x2732*.png   2732  앱 바탕색 위에 둥근 아이콘.
import { readFileSync } from 'node:fs'
import sharp from 'sharp'

const ASSETS = 'ios/App/App/Assets.xcassets'
const APP_BACKGROUND = '#faf7f4' // src/theme/variables.css 의 --ion-background-color

await sharp('assets/icon-only.png').resize(1024, 1024).flatten({ background: '#d9480f' }).removeAlpha().png().toFile(`${ASSETS}/AppIcon.appiconset/AppIcon-512@2x.png`)

const SPLASH = 2732
const MARK = 420
const mark = await sharp(readFileSync('public/favicon.svg'), { density: 300 }).resize(MARK, MARK).png().toBuffer()
const splash = await sharp({ create: { width: SPLASH, height: SPLASH, channels: 3, background: APP_BACKGROUND } })
  .composite([{ input: mark, left: (SPLASH - MARK) / 2, top: (SPLASH - MARK) / 2 }])
  .png().toBuffer()
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await sharp(splash).toFile(`${ASSETS}/Splash.imageset/${name}`)
}
console.log('iOS 아이콘과 시작 화면을 만들었습니다.')
