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

const ctxA = await b.newContext({ viewport: { width: 1133, height: 744 }, hasTouch: true })
const ctxB = await b.newContext({ viewport: { width: 744, height: 1133 }, hasTouch: true })
const pageA = await ctxA.newPage()
const pageB = await ctxB.newPage()
const errors = []
pageA.on('pageerror', (e) => errors.push('A:' + e.message))
pageB.on('pageerror', (e) => errors.push('B:' + e.message))
pageA.setDefaultTimeout(8000)
pageB.setDefaultTimeout(8000)

try {
  await pair(parent, pageA, childId)
  await pair(parent, pageB, childId)

  // 1. 本地亲子合作模式 + 选飞船/主题 + 掷骰子 + 存档恢复
  await pageA.goto(url)
  assert.ok(await pageA.evaluate(() => document.body.scrollWidth <= innerWidth))
  await pageA.getByRole('button', { name: /进入太空站/ }).click()
  await pageA.getByText('小飞船大冒险').waitFor()
  await pageA.getByRole('button', { name: /小飞碟/ }).click()
  await pageA.getByRole('button', { name: /糖果土星/ }).click()
  await pageA.getByRole('button', { name: /亲子合作/ }).click()
  await pageA.getByRole('button', { name: /发射出发/ }).click()
  await pageA.locator('.space-board').waitFor()
  assert.ok(await pageA.evaluate(() => document.body.scrollWidth <= innerWidth))
  await pageA.getByRole('button', { name: '掷骰子' }).click()
  await pageA.waitForTimeout(1400)
  // 退出再进应显示继续上次冒险
  await pageA.getByLabel('回到大厅', { exact: true }).first().click()
  await pageA.getByRole('button', { name: /进入太空站/ }).click()
  await pageA.getByRole('button', { name: /继续上次的太空冒险/ }).waitFor()

  // 2. 两台设备在线联机房间
  await pageA.getByRole('button', { name: /联机房间/ }).click()
  await pageA.getByRole('button', { name: /创建太空房间/ }).click()
  await pageA.locator('.room-code').waitFor()
  const roomCode = (await pageA.locator('.room-code').textContent()).trim()
  assert.match(roomCode, /^\d{4}$/)

  await pageB.goto(url)
  await pageB.getByRole('button', { name: /进入太空站/ }).click()
  await pageB.getByRole('button', { name: /联机房间/ }).click()
  await pageB.getByLabel('输入 4 位房间号').fill(roomCode)
  await pageB.getByRole('button', { name: '加入', exact: true }).click()
  await pageB.getByText('等待房主发射').waitFor()

  // 房主开始游戏，两台设备都进入太空棋盘
  await pageA.getByRole('button', { name: /开始发射/ }).click()
  await pageA.locator('.space-board').waitFor()
  await pageB.locator('.space-board').waitFor()
  assert.ok(await pageB.evaluate(() => document.body.scrollWidth <= innerWidth))

  // 房主掷骰子，设备 B 实时同步看到掷骰结果
  await pageA.getByRole('button', { name: '掷骰子' }).click()
  await pageB.getByText(/掷出了|起飞咯|轮到/).waitFor()

  assert.deepEqual(errors, [])
  console.log('Space Ludo solo/coop, autosave/resume, layout and 2-device online room OK')
} finally {
  server.kill()
  await ctxA.close()
  await ctxB.close()
  await b.close()
}
