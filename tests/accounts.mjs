import { chromium } from 'playwright'
import { fixture } from './fixture.mjs'
import assert from 'node:assert/strict'
const f = await fixture()
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 375, height: 820 } })
const url = f.url.replace('127.0.0.1', 'localhost')
const tap = (name) => page.getByRole('button', { name, exact: true }).first().click()
page.setDefaultTimeout(9000)
page.on('pageerror', (e) => console.error(e))
const cdp = await page.context().newCDPSession(page)
try {
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
  await page.goto(url + 'parent')
  await page.getByPlaceholder('家长用户名').fill('家长')
  await page.getByPlaceholder(/密码，/).fill(f.password)
  await page.getByPlaceholder('初始化码').fill(f.code)
  await tap('继续')
  await tap('我已保存')
  await tap('设置')
  await tap('添加通行密钥')
  await page.getByText(/已添加通行密钥/).waitFor()
  await tap('退出登录')
  await tap('使用通行密钥登录')
  await page.getByText('家庭设置', { exact: true }).waitFor()
  console.log('passkey registration and login OK')
  await page.evaluate(() => {
    const p = {
      id: crypto.randomUUID(),
      name: '旧宝贝',
      avatar: 'bear',
      words: ['苹果'],
      minutes: 30,
      weekend: 45,
      session: 15,
      rest: 10,
      level: 1,
      hidden: [],
      recent: ['fruit'],
      favorites: ['fruit'],
      from: '00:00',
      until: '00:00',
      bonus: 0,
      bonusDay: '',
      blocked: false,
      usage: { '2026-1-1': { fruit: 45 } },
    }
    localStorage.children = JSON.stringify([p])
    localStorage['play-' + p.id + '-fruit-1-best'] = '88'
  })
  await page.reload()
  page.on('dialog', (d) => d.accept())
  await tap('孩子')
  await page.getByText(/导入 旧宝贝/).click()
  await page.getByText(/已导入，/).waitFor()
  await page.getByText('游戏进度和存档').click()
  await page.getByText(/fruit-1-best 88/).waitFor()
  await tap('编辑')
  await tap('时间')
  await page.getByLabel('逐日设置').check()
  await tap('游戏')
  await page.getByLabel('缤纷切水果每日分钟').fill('5')
  await tap('保存档案')
  await page.getByText(/已保存/).waitFor()
  await tap('编辑')
  await tap('游戏')
  assert.equal(await page.getByLabel('缤纷切水果每日分钟').inputValue(), '5')
  await tap('进入游戏')
  await page.getByPlaceholder('六位配对码').waitFor()
  assert.equal(page.url(), url)
  await page.goto(url + 'parent')
  await page.getByText('家长登录').waitFor()
  console.log('legacy import, rules and lock OK')
} catch (e) {
  console.error(await page.locator('.alert').allTextContents())
  throw e
} finally {
  f.server.kill()
  await browser.close()
}
