import { player } from './player.mjs'
import { newRace, tick, cruise } from '../src/games/kart/race.ts'
import { kartSnapshot } from './kart-snapshot.mjs'
import assert from 'node:assert/strict'
const { admin, post, close, id, pair, page, url, errors, click: tap } = await player()
const shared = await page.context().browser().newPage()
shared.setDefaultTimeout(12000)
shared.on('pageerror', (error) => errors.push(error.message))
const click = (name) => shared.getByRole('button', { name, exact: true }).first().click()
async function choose(name) {
  await shared.locator('.people button').filter({ hasText: name }).click()
  await click('去开车')
  await shared.waitForSelector('.game-host[data-load-ms]')
}
async function switchPlayer() {
  await click('返回')
  await click('回到大厅')
  await shared.locator('button.player').click()
  await click('切换玩家')
}
try {
  const child = (await post(admin, 'dashboard')).children[0]
  await post(admin, 'child', { profile: { ...child, name: '第二位车手' } })
  const race = newRace({ level: 1, race: false, assist: true, splash: true, track: 'grove' }, 2, 2)
  for (let i = 0; i < 400; i++) tick(race, cruise)
  const save = { mode: 'practice', id: 'only-first', legs: [], race, seconds: 7, waiting: false }
  await post(page, 'play', {
    id,
    saves: [
      { slot: 'kart-1-practice', value: JSON.stringify(save), rev: 0 },
      { slot: 'skills', value: JSON.stringify(['溪谷小车手', '三铃齐响', '乘风出弯']), rev: 0 },
    ],
  })
  await pair(admin, shared, id, 'shared')
  await shared.goto(url)
  await choose(child.name)
  assert.equal(await shared.locator('.kart').getAttribute('data-track'), 'grove')
  await click('新一局')
  await click('保留进度')
  await shared.locator('.kart-continue').waitFor()
  await shared.locator('.kart-album').click()
  await click('松果溪谷车贴')
  await click('松果溪谷围巾')
  await switchPlayer()
  await choose('第二位车手')
  assert.equal(await shared.locator('.kart').getAttribute('data-track'), 'valley')
  assert.equal(await shared.locator('.kart-continue').count(), 0)
  await shared.locator('.kart-album').click()
  assert.equal(await shared.locator('.kart-pages .visited').count(), 0)
  assert.equal(await shared.locator('.kart-pages [aria-pressed="true"]').count(), 0)
  await switchPlayer()
  await choose(child.name)
  await shared.locator('.kart-continue').waitFor()
  await shared.locator('.kart-album').click()
  assert.equal(await shared.locator('.kart-pages [aria-pressed="true"]').count(), 2)
  await click('返回')
  await click('继续比赛')
  await shared.waitForSelector('.kart[data-track=grove][data-driver="2"][data-stage=drive]')
  console.log(
    'Shared A/B/A: separate saved race, legacy badges, outfits, cancel discard and continue OK',
  )

  await shared.close()
  // Keep seven seconds in the local play session, enough to launch and move before rest.
  await tap('进入游戏')
  await page.waitForSelector('[data-game="kart"] .pack-state.cached', { timeout: 30000 })
  await page.context().setOffline(true)
  await page.addInitScript(() => {
    const { device, id } = JSON.parse(localStorage['forest-offline'])
    const key = 'forest:' + device + ':' + id
    const profile = JSON.parse(localStorage[key])
    profile.last = Date.now()
    profile.spent = profile.session * 60 - 7
    localStorage[key] = JSON.stringify(profile)
  })
  await page.reload()
  await page.getByText('离线游玩').waitFor()
  await tap('亲子接力')
  await tap('去开车')
  await tap('出发')
  const kart = page.locator('.kart[data-stage=drive]')
  await kart.waitFor()
  await page.getByText(/再休息/).waitFor()
  const finish = Number(await kart.getAttribute('data-distance'))
  assert.ok(finish > 0)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
  assert.equal(Number(await kart.getAttribute('data-distance')), finish)
  const stopped = await kartSnapshot(page, id, 'kart-1-relay')
  assert.equal(stopped.mode, 'relay')
  assert.equal(Math.floor(stopped.race.cars[0].s), finish)
  assert.deepEqual(errors, [])
  console.log('Mandatory rest froze the offline relay and retained the active leg')
} catch (e) {
  console.log(await (shared.isClosed() ? page : shared).locator('body').innerText())
  throw e
} finally {
  await close()
}
