import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const url = process.env.URL || 'http://localhost:18084/'
const key = process.env.TEST_KEY
if (!key || !['localhost', '127.0.0.1'].includes(new URL(url).hostname))
  throw Error('Use a clean localhost test server with TEST_KEY')
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const [a, c] = await Promise.all([b.newPage(), b.newPage()])
  async function parents(page, first = false) {
    await page.getByRole('button', { name: '家长中心' }).last().click()
    for (const n of first ? '12341234' : '1234')
      await page.locator('.pad').getByText(n, { exact: true }).click()
    await page.getByText('暂停所有游戏').waitFor()
  }
  async function close(page) {
    await page.getByText('保存并退出').click()
  }
  for (const page of [a, c]) {
    page.setDefaultTimeout(15000)
    page.on('pageerror', console.log)
    await page.goto(url)
    await page.waitForFunction(() => navigator.serviceWorker.controller != null)
    await parents(page, true)
    await page.getByText('家庭', { exact: true }).click()
    if (page === a) {
      await page.getByText('添加孩子').click()
      await page.getByLabel('昵称').fill('测试兔')
    }
    await page.getByPlaceholder('服务器家庭密钥').fill(key)
    await page.getByText('配对这台设备').click()
    await page.getByText(/已同步/).waitFor()
    if (page === c) {
      await page.getByLabel('当前孩子').selectOption({ label: '测试兔' })
      await page.getByText('设备', { exact: true }).click()
      await page.getByText('全部下载').click()
      await page.getByText('下载完成').waitFor()
    }
    await close(page)
  }
  await c.locator('.tile').first().click()
  await c.waitForTimeout(2200)
  await parents(a)
  await a.getByText('暂停所有游戏').click()
  await close(a)
  await c.getByText('家长暂停了游戏').waitFor()
  console.log('remote pause ok')
  await parents(a)
  await a.getByText('暂停所有游戏').click()
  await close(a)
  await c.getByText('继续玩').waitFor()
  await c.getByLabel('回到大厅').last().click()
  await a.reload()
  await a.waitForFunction(() =>
    JSON.stringify(JSON.parse(localStorage.children)[1].others).includes('bubble'),
  )
  console.log('remote usage ok')
  await c.context().setOffline(true)
  await c.reload()
  await c.waitForSelector('.tile')
  assert.equal(await c.locator('.tile').count(), 12)
  for (const tile of await c.locator('.tile').all()) {
    await tile.click()
    await c.waitForSelector('.stage > *')
    await c.getByText('正在打开…').waitFor({ state: 'hidden' })
    assert.ok(!(await c.getByText(/请联网下载/).count()))
    await c.getByLabel('回到大厅').first().click()
  }
  console.log('12 offline games ok')
} finally {
  await b.close()
}
