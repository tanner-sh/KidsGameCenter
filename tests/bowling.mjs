import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'

const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const { server, url, post, password, code, pair } = await fixture()
const parent = await b.newPage()
await post(parent, 'setup', { name: 'admin', code, password })
await parent.goto(url + 'parent')
await parent.getByText('添加第一个孩子').click()
await parent.getByText('保存档案').click()
await parent.getByText('已保存', { exact: false }).first().waitFor()
const { children } = await post(parent, 'dashboard')
const childId = children[0].id

const ctx = await b.newContext({ viewport: { width: 1133, height: 744 }, hasTouch: true })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(10000)

try {
  await pair(parent, page, childId)
  await page.goto(url)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))

  // 进入星际保龄球
  await page.getByRole('button', { name: /进入霓虹球道/ }).click()
  await page.getByText('挑选能量球皮肤').waitFor()
  await page.getByRole('button', { name: /星云紫/ }).click()
  await page.getByRole('button', { name: /开始开球/ }).click()
  await page.locator('.lane-canvas').waitFor()
  await page.getByText('护栏已开启', { exact: true }).waitFor()
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))

  // 触发一次投球，等待计分更新与自动存档
  await page.getByRole('button', { name: /向上划球/ }).click()
  await page.getByText(/第 1\/5 轮 · 第 2 投|第 2\/5 轮 · 第 1 投/).waitFor({ timeout: 12000 })
  await page.waitForTimeout(200)

  // 验证 WebGL context lost 降级到 2D 仍无报错
  await page
    .locator('.lane-canvas')
    .evaluate((el) => el.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))
  await page.waitForTimeout(300)

  // 返回大厅再进入，应出现继续上次星际挑战按钮
  await page.getByLabel('回到大厅', { exact: true }).first().click()
  await page.getByRole('button', { name: /进入霓虹球道/ }).click()
  await page.getByRole('button', { name: /继续上次星际挑战/ }).waitFor()

  // 切换到标准球道 + 两步轻点并测试竖屏无溢出
  await page.setViewportSize({ width: 412, height: 892 })
  await page.getByRole('button', { name: /标准球道/ }).click()
  await page.getByRole('button', { name: /两步轻点/ }).click()
  await page.getByRole('button', { name: /开始开球/ }).click()
  await page.locator('.lane-canvas').waitFor()
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))

  await page.getByRole('button', { name: '定方向！' }).click()
  await page.getByRole('button', { name: '发射投球！' }).click()
  await page.waitForTimeout(1600)

  assert.deepEqual(errors, [])
  console.log('Neon Space Bowling sprout/standard, swipe/tap, WebGL fallback, autosave/resume and layout OK')
} finally {
  server.kill()
  await ctx.close()
  await b.close()
}
