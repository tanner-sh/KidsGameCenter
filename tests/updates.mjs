import assert from 'node:assert/strict'
import {
  cpSync,
  mkdtempSync,
  symlinkSync,
  readFileSync,
  writeFileSync,
  rmSync,
  renameSync,
} from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { player } from './player.mjs'

const root = process.cwd()
const work = mkdtempSync(join(tmpdir(), 'forest-updates-'))
const read = (p) => readFileSync(p, 'utf8')
const info = (folder) => JSON.parse(read(folder + '/release.json'))
let session
try {
  for (const path of [
    'src',
    'public',
    'backend',
    'shared',
    'scripts',
    'templates',
    'server.mjs',
    'vite.config.ts',
    'tsconfig.json',
    'index.html',
    'package.json',
    'package-lock.json',
    'CHANGELOG.md',
    'dist',
  ]) {
    cpSync(path, join(work, path), { recursive: true })
  }
  symlinkSync(join(root, 'node_modules'), join(work, 'node_modules'), 'junction')
  process.chdir(work)
  process.env.RELEASE_DIR = join(work, 'archive')
  const build = (name) => {
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { stdio: 'pipe' })
    execFileSync(process.execPath, ['scripts/release.mjs'])
    renameSync('dist', name)
  }
  renameSync('dist', 'A')
  execFileSync(process.execPath, ['scripts/new-game.mjs', 'star-tap', '星光试飞'])
  execFileSync(process.execPath, ['scripts/version.mjs', 'game', 'fish', 'patch', '测试版捕鱼更新'])
  execFileSync(process.execPath, ['scripts/version.mjs', 'app', 'minor', '新增星光试飞'])
  const kart = 'src/games/kart/Game.vue'
  writeFileSync(kart, read(kart).replace('向日葵号', '晨曦号'))
  build('B')
  const main = read('src/main.ts')
  writeFileSync(
    'src/main.ts',
    main.replace(
      'async function boot() {',
      'async function boot() { if (location.href) throw Error("test bad release")',
    ),
  )
  build('C')
  writeFileSync('src/main.ts', main)
  writeFileSync('index.html', read('index.html').replace('<title>', '<title>新版 · '))
  build('D')
  assert.equal(read('A/sw.js'), read('B/sw.js'), 'ordinary content builds must not churn the worker')
  symlinkSync('A', 'dist')
  session = await player(process.argv.includes('--webkit') ? 'webkit' : 'chrome')
  const { page, click, post, admin, id, url, restart, errors } = session
  page.setDefaultTimeout(18000)
  const deployed = () => page.evaluate(() => document.documentElement.dataset.release)
  const waitForBuild = async (name) => {
    await page.waitForFunction((id) => document.documentElement.dataset.release === id, info(name).id)
    await page.waitForSelector('[data-game="kart"] .pack-state.cached')
    await page.waitForFunction(() => !location.search)
  }
  const publish = async (name) => {
    symlinkSync(name, 'next')
    renameSync('next', 'dist')
    await restart()
    assert.equal((await (await fetch(url + 'api/release')).json()).id, info(name).id)
  }
  const cached = () =>
    page.evaluate(async () => (await (await caches.open('forest-games-v3')).keys()).map((r) => r.url))
  const navigations = []
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url())
  })
  await admin.goto(url + 'parent')
  await admin.getByRole('button', { name: '设备', exact: true }).click()
  await admin.getByText('逐款管理').click()
  await admin.getByText('服务器版本 v' + info('A').appVersion).waitFor()
  await click('进入游戏')
  await waitForBuild('A')
  const old = await cached()
  const targetKart = JSON.parse(read('B/packs.json')).kart.files.find(
    (f) => !old.some((key) => key.endsWith(f.hash)),
  )
  assert.ok(targetKart, 'test needs a changed kart file')
  await click('去开车')
  await click('出发')
  await page.waitForSelector('.kart[data-stage=drive]')
  await click('暂停')
  const frozen = await page.locator('.kart').getAttribute('data-distance')
  await page.evaluate(() => (localStorage['forest-auto-download'] = 'off'))
  await publish('B')
  await admin.getByRole('button', { name: '立即检查' }).click()
  await admin.getByText('服务器版本 v' + info('B').appVersion).waitFor()
  await admin.getByText(/服务器新增 v/).waitFor()
  const row = admin.locator('[data-version-game="fish"]')
  const versions = (name) => JSON.parse(read(name + '/packs.json')).fish.version
  const text = await row.locator('.line').innerText()
  assert.ok(text.includes(versions('A')) && text.includes(versions('B')))
  await row.locator('summary').click()
  await row.getByText('测试版捕鱼更新').waitFor()
  assert.equal(await admin.evaluate(() => document.documentElement.dataset.release), info('A').id)
  await admin.goto('about:blank')
  const stagedHash = JSON.parse(read('B/release-manifest.json')).shell.find(
    (f) => f.url === '/index.html',
  ).hash
  await page.waitForFunction(
    async (hash) => !!(await (await caches.open('forest-shell-v3')).match('/__forest/' + hash)),
    stagedHash,
  )
  await page.waitForTimeout(3400)
  assert.equal(await deployed(), info('A').id)
  assert.equal(await page.locator('.kart').getAttribute('data-distance'), frozen)
  assert.ok(!(await cached()).some((key) => key.endsWith(targetKart.hash)))
  await page.evaluate(() => {
    localStorage['forest-auto-download'] = 'on'
    dispatchEvent(new Event('online'))
  })
  await page.getByText('回到大厅后自动更新').waitFor()
  assert.equal((await fetch(url + 'releases/' + info('A').id + '/packs.json')).status, 200)
  const before = navigations.length
  await page.getByRole('button', { name: '回到大厅', exact: true }).last().click()
  await waitForBuild('B')
  await page.waitForSelector('[data-game="star-tap"] .pack-state.cached')
  assert.ok((await cached()).length >= old.length)
  assert.equal(navigations.slice(before).filter((s) => s.includes('forestTrial')).length, 1)
  await page.context().setOffline(true)
  await page.reload()
  await page.getByText('离线游玩').waitFor()
  await click('去开车')
  await page.getByText('继续比赛', { exact: true }).waitFor()
  await page.getByText(/晨曦号/).waitFor()
  await page.getByRole('button', { name: '回到大厅', exact: true }).last().click()
  await page.context().setOffline(false)
  await page.getByText('离线游玩').waitFor({ state: 'detached' })
  console.log('A → B: pause protected, one reload, new game, offline kart save and old URLs OK')
  await publish('C')
  await page.waitForURL(/forestBack=/, { waitUntil: 'commit' }).catch(() => {})
  await waitForBuild('B')
  await page.waitForTimeout(4000)
  assert.equal(await deployed(), info('B').id)
  assert.equal(navigations.filter((s) => s.includes('forestBack')).length, 1)
  await page.getByText('我的奖励', { exact: true }).click()
  await page.getByText(/已回退/).waitFor()
  await click('回到大厅')
  console.log('Broken C: guard restored B and quarantined the bad build')
  const second = await page.context().newPage()
  await second.goto(url)
  await second.locator('[data-game="kart"] .tile').click()
  await second.waitForSelector('.kart')
  await page.context().setOffline(true)
  await publish('D')
  const entry = join(work, 'archive', info('D').id, 'index.html')
  const original = read(entry)
  writeFileSync(entry, 'broken')
  await page.context().setOffline(false)
  await page.getByText('我的奖励', { exact: true }).click()
  await page.getByText(/稍后自动重试/).waitFor()
  assert.equal(await deployed(), info('B').id)
  writeFileSync(entry, original)
  await click('检查更新')
  await page.getByText(/等待安全切换/).waitFor()
  await click('回到大厅')
  await page.waitForTimeout(6700)
  assert.equal(await deployed(), info('B').id)
  await second.close()
  await waitForBuild('D')
  assert.equal(
    (await post(admin, 'dashboard')).children.some((p) => p.id === id),
    true,
  )
  await publish('B')
  await waitForBuild('B')
  assert.deepEqual(errors, [])
  console.log(
    'Download policy, checksum rejection, multi-window veto, server rollback and family identity OK',
  )
} catch (e) {
  if (session)
    console.error(
      session.page.url(),
      (
        await session.page
          .locator('body')
          .innerText()
          .catch(() => '-')
      ).slice(0, 420),
      session.errors,
    )
  throw e
} finally {
  if (session) await session.close()
  process.chdir(root)
  rmSync(work, { recursive: true, force: true })
}
