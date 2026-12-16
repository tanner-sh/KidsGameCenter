import assert from 'node:assert/strict'
import { player } from './player.mjs'
import { games } from '../backend/catalog.mjs'
import { readFileSync } from 'node:fs'
const packs = JSON.parse(readFileSync('dist/packs.json'))
const { page, click, close, errors, start, post, id } = await player()
const names = (id) => packs[id].files.map((f) => f.url)
const cache = () =>
  page.evaluate(async () =>
    (await (await caches.open('forest-packs-v2')).keys()).map((r) => new URL(r.url).pathname),
  )
try {
  await click('设备')
  await page.getByText('逐款管理').click()
  const manage = (name, button) =>
    page.locator('details .line').filter({ hasText: name }).getByRole('button', { name: button })
  const download = async (name) => {
    await manage(name, '下载').click()
    await manage(name, '清除缓存').waitFor()
  }
  await download('戳泡泡')
  assert.deepEqual((await cache()).sort(), names('bubble').sort())
  const build = JSON.parse(readFileSync('dist/.vite/manifest.json'))
  for (const [entry, chunk] of Object.entries(build)) {
    if (/^src\/games\/(?!bubble\/)[^/]+\/(Game\.vue|index\.ts)$/.test(entry))
      assert.ok(!names('bubble').includes('/' + chunk.file))
  }
  assert.ok(
    !packs.blocks.files.some((file) => file.bytes > 500000 && names('bubble').includes(file.url)),
  )
  await download('缤纷切水果')
  await manage('戳泡泡', '清除缓存').click()
  await manage('戳泡泡', '下载').waitFor()
  assert.deepEqual((await cache()).sort(), names('fruit').sort())
  await page.evaluate(
    async (url) => (await caches.open('forest-packs-v2')).put(url, new Response('corrupt')),
    names('fruit')[0],
  )
  await page.reload()
  await click('设备')
  await page.getByText('逐款管理').click()
  await page.getByText(/已校验 0 款/).waitFor()
  await click('全部下载')
  await page.getByText('游戏已全部下载到本机').waitFor()
  await page.getByText(new RegExp('已校验 ' + games.filter((g) => g.offline).length + ' 款')).waitFor()
  console.log('single pack, shared engine retention, hash recovery and bulk download OK')
  await page.evaluate((id) => localStorage.setItem('play-' + id + '-mole-1-best', '31'), id)
  await click('进入游戏')
  await page.waitForSelector('.tile')
  assert.equal(
    await page.evaluate((id) => localStorage.getItem('play-' + id + '-mole-1-best'), id),
    '31',
  )
  await post(page, 'play', { id, saves: [{ slot: 'unknown-1', rev: 0, value: '1' }] }, 400)
  await post(page, 'play', { id, saves: [{ slot: 'fruit-9-best', rev: 0, value: '1' }] }, 400)
  await page.context().setOffline(true)
  await page.reload()
  await page.waitForSelector('.tile')
  for (const g of games.filter((g) => g.offline)) {
    await start(g.name)
    if (g.engine === 'pixi') {
      await page.waitForSelector('canvas[data-renderer="pixi"]')
      await page.waitForTimeout(250)
      if (g.id === 'fruit') {
        await page
          .locator('canvas[data-renderer]')
          .evaluate((el) => el.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))
        await page.waitForSelector('canvas[data-renderer="canvas"]')
        await page.locator('.orchard').tap()
      }
    }
    if (g.id === 'draw') {
      const canvas = page.locator('.stage canvas')
      const nonempty = () =>
        canvas.evaluate((c) => c.getContext('2d').getImageData(900, 550, 1, 1).data[3] > 0)
      await canvas.tap()
      await click('切换画作')
      await page.getByText('2/3', { exact: true }).waitFor()
      assert.ok(!(await nonempty()))
      await click('切换画作')
      await page.getByText('3/3', { exact: true }).waitFor()
      await click('切换画作')
      await page.getByText('1/3', { exact: true }).waitFor()
      assert.ok(await nonempty())
    }
    if (g.id === 'bubble') {
      await page.getByLabel('泡泡', { exact: true }).first().tap()
      await page.getByText('★ 1', { exact: true }).waitFor()
      await click('暂停')
      await page.waitForTimeout(800)
      await click('继续玩')
      await page.getByLabel('泡泡', { exact: true }).first().tap()
      assert.match(await page.locator('.points').innerText(), /1/)
      await click('暂停')
      await click('重新开始')
      await page.getByText('★ 0', { exact: true }).waitFor()
    }
    await click('回到大厅')
  }
  await page.context().setOffline(false)
  await page.waitForFunction(async () => {
    const r = await fetch('/api/play', { method: 'POST', headers: { 'X-Forest': '1' }, body: '{}' })
    return (await r.json()).saves?.some((s) => s.slot === 'bubble-1-best' && s.value === '1')
  })
  assert.deepEqual(errors, [])
  console.log('offline launch, pause, restart, reconnect and score upload OK')
} finally {
  await close()
}
