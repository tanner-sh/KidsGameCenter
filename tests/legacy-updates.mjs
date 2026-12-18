// Run with the dist folder extracted from the last pre-updater container.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  renameSync,
  readFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { player } from './player.mjs'

const root = process.cwd()
const previous = resolve(process.argv[2] || 'release/updates/legacy')
const work = mkdtempSync(join(tmpdir(), 'forest-legacy-'))
let session
try {
  for (const path of ['src', 'shared', 'backend', 'package.json'])
    cpSync(path, join(work, path), { recursive: true })
  symlinkSync(join(root, 'node_modules'), join(work, 'node_modules'), 'junction')
  writeFileSync(join(work, 'server.mjs'), execFileSync('git', ['show', '5b69ac1:server.mjs']))
  cpSync(previous, join(work, 'dist'), { recursive: true })
  process.chdir(work)
  session = await player(process.argv.includes('--webkit') ? 'webkit' : 'chrome')
  const { page, click, restart, errors } = session
  const allCached = () =>
    page.waitForFunction(() => document.querySelectorAll('.pack-state.cached').length === 5, null, {
      timeout: 30000,
    })
  const oldCaches = () =>
    page.evaluate(async () =>
      (await caches.keys()).filter(
        (name) => name.startsWith('workbox-precache-') || name === 'forest-packs-v2',
      ),
    )
  await click('进入游戏')
  await allCached()
  assert.equal((await oldCaches()).length, 2)
  assert.equal(await page.evaluate(() => document.documentElement.dataset.release), undefined)
  await page.getByText('我的奖励', { exact: true }).click()
  renameSync('dist', 'old')
  cpSync(join(root, 'dist'), 'dist', { recursive: true })
  cpSync(join(root, 'server.mjs'), 'server.mjs')
  await restart()
  await page.evaluate(async () => await (await navigator.serviceWorker.getRegistration()).update())
  await page.getByRole('button', { name: '安装新版本' }).waitFor()
  await page.context().setOffline(true)
  await click('安装新版本')
  await page.waitForFunction(() => !document.querySelector('.veil') && document.querySelector('.tile'))
  await page.getByText('离线游玩').waitFor()
  await allCached()
  await click('去开车')
  await page.waitForSelector('.kart')
  await click('回到大厅')
  console.log('Old Workbox client still launches offline during first migration')
  await page.context().setOffline(false)
  await page.reload()
  const current = JSON.parse(readFileSync('dist/release.json', 'utf8'))
  await page.waitForFunction((id) => document.documentElement.dataset.release === id, current.id)
  await allCached()
  await page.waitForFunction(async () => !(await caches.has('forest-packs-v2')))
  assert.deepEqual(await oldCaches(), [])
  await page.context().setOffline(true)
  await page.reload()
  await allCached()
  assert.equal(await page.evaluate(() => document.documentElement.dataset.release), current.id)
  await page.getByText('离线游玩').waitFor()
  await click('去开车')
  await page.waitForSelector('.kart')
  assert.deepEqual(errors, [])
  console.log('Workbox install button, five offline packs, new cold launch and cleanup OK')
} catch (e) {
  if (session)
    console.error(
      await session.page
        .evaluate(async () => [
          document.documentElement.dataset.release,
          await caches.keys(),
          document.body.innerText.slice(0, 310),
        ])
        .catch(() => '-'),
    )
  throw e
} finally {
  await session?.close()
  process.chdir(root)
  rmSync(work, { recursive: true, force: true })
}
