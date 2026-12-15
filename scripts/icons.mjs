import { chromium } from 'playwright'
import sharp from 'sharp'
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const page = await b.newPage({ viewport: { width: 1133, height: 744 }, hasTouch: true })
page.on('pageerror', console.log)
await page.goto('http://localhost:5173/')
await page.waitForSelector('.brand svg')
const svg = await page.locator('.brand svg').evaluate((el) => el.outerHTML)
for (const [name, width] of [
  ['icon', 512],
  ['small', 192],
  ['apple', 180],
])
  await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140" width="' +
        width +
        '" height="' +
        width +
        '"><rect width="140" height="140" fill="#ffdc67"/>' +
        svg.replace('<svg ', '<svg x="10" y="10" width="120" height="120" ') +
        '</svg>',
    ),
  )
    .png()
    .toFile('public/' + name + '.png')
await b.close()
