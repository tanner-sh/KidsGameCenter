import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'

const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const { server, url, post, password, code, pair } = await fixture()
const parent = await b.newPage()
await post(parent, 'setup', { name: 'admin', code, password })
const page = await b.newPage({ viewport: { width: 1133, height: 744 }, hasTouch: true })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(6000)

try {
  await parent.goto(url + 'parent')
  await parent.getByText('添加第一个孩子').click()
  await parent.getByText('保存档案').click()
  await parent.getByText('已保存', { exact: false }).first().waitFor()
  const { children } = await post(parent, 'dashboard')
  await pair(parent, page, children[0].id)

  await page.goto(url)
  await page.getByRole('button', { name: '潜入海底乐园' }).click()
  await page.waitForSelector('.fish-root .ocean-canvas')

  // Fire several bubble shots across the ocean canvas
  const box = await page.locator('.ocean-canvas').boundingBox()
  assert.ok(box && box.width > 300 && box.height > 300)
  for (const ratio of [0.3, 0.5, 0.7]) {
    await page.mouse.click(box.x + box.width * ratio, box.y + box.height * 0.45)
    await page.waitForTimeout(220)
  }

  // Upgrade cannon tier
  await page.getByRole('button', { name: '增大泡泡网' }).click()
  await page.getByText('Lv.2').waitFor()

  // Open & close Ocean Encyclopedia
  await page.getByRole('button', { name: '海洋图鉴' }).click()
  await page.getByText('返回海洋').click()

  // Switch to Ocean Missions mode
  await page.getByRole('button', { name: '切换模式' }).click()
  await page.getByText('海洋探索').click()
  await page.waitForSelector('.timer-pill')

  // Return to lobby
  await page.getByRole('button', { name: '回到大厅' }).click()
  await page.getByRole('button', { name: '潜入海底乐园' }).waitFor()

  assert.deepEqual(errors, [])
  console.log('fish gameplay, cannon tiers, encyclopedia, modes and lobby return OK')
} finally {
  await b.close()
  server.kill()
}
