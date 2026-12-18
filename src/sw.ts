/// <reference lib="webworker" />
import { get, set, update, keys, del } from 'idb-keyval'
import {
  asset,
  clearPack,
  collect,
  ensure,
  fetchManifest,
  fill,
  inventory,
  manifest,
  missingFiles,
  store,
} from './updates/files'
import {
  gameCache,
  latest,
  validRelease,
  selectedFiles,
  type Command,
  type Prepared,
  type Policy,
  type Manifest,
} from './updates/protocol'

const worker = self as unknown as ServiceWorkerGlobalScope
const windows = () => worker.clients.matchAll({ type: 'window', includeUncontrolled: true })
type Trial = { id: string; token: string; owner: string; deadline: number; client?: string }
type Legacy = { name: string; games: string[] }
type Launch = {
  active: string
  previous?: string
  candidate?: string
  failed?: string
  trial?: Trial
  legacy?: Legacy
}
const state = () => get<Launch>('launch', store)
const change = (fn: (s: Launch) => Launch) =>
  update<Launch>(
    'launch',
    (s) => {
      if (!s) throw Error('启动信息不可用')
      return fn(s)
    },
    store,
  )
async function pinned(s: Launch) {
  const ids = [s.active, s.previous, s.candidate, s.trial?.id].filter((id): id is string => !!id)
  return Promise.all([...new Set(ids)].map(manifest))
}
async function announce(type: string, details: object = {}) {
  for (const client of await windows()) client.postMessage({ type, ...details })
}
async function install() {
  if (await state()) return
  const release = await latest()
  if (release.protocol > 1) throw Error('更新器版本过低')
  const m = await fetchManifest(release)
  await fill(m, [], true, true, () => true)
  const name = (await caches.keys()).find(
    (key) => key.startsWith('workbox-precache-') && key.endsWith(worker.registration.scope),
  )
  let legacy: Legacy | undefined
  if (name) {
    // Keep the complete Workbox installation usable during the first migration.
    // A half downloaded pack never counted as an offline game.
    const old = await legacyResponse(name, '/packs.json')
    const packs: Manifest['games'] = (await old?.json().catch(() => ({}))) || {}
    const urls = new Set(
      (await (await caches.open('forest-packs-v2')).keys()).map((req) => new URL(req.url).pathname),
    )
    legacy = {
      name,
      games: Object.keys(packs).filter(
        (id) => m.games[id] && packs[id].files.every((file) => urls.has(file.url)),
      ),
    }
  }
  await set('launch', { active: m.id, legacy }, store)
}
worker.addEventListener('install', (e) => e.waitUntil(install()))
worker.addEventListener('activate', (e) => e.waitUntil(worker.clients.claim()))

// A missing answer (including a frozen tab or a client from before this protocol)
// never counts as permission to replace a live document.
type Answer = { safe: boolean; id: string; required: string[] }
async function ask(client: WindowClient, lock: boolean): Promise<Answer | undefined> {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const done = (data?: Answer) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(data)
    }
    const timer = setTimeout(() => done(), 1200)
    channel.port1.onmessage = (e) => done(e.data)
    client.postMessage({ type: 'forest-query', lock }, [channel.port2])
  })
}
async function inspect(lock = false) {
  const list = await windows()
  const answers = await Promise.all(list.map((client) => ask(client, lock)))
  return { list, answers, ok: answers.every((reply) => reply?.safe) }
}
async function finishLegacy(s: Launch, m: Manifest, games: string[], excluded: string[] = []) {
  const legacy = s.legacy
  if (!legacy || s.active !== m.id || s.trial) return
  if (legacy.games.some((id) => m.games[id] && !excluded.includes(id) && !games.includes(id))) return
  const { answers } = await inspect()
  if (answers.some((a) => !a?.id)) return
  await change((now) => ({ ...now, legacy: undefined }))
  await caches.delete(legacy.name)
  await caches.delete('forest-packs-v2')
}
async function cleanup(s: Launch) {
  const keep = await pinned(s)
  const { answers } = await inspect()
  if (answers.some((a) => !a || !keep.some((m) => m.id === a.id))) return
  await collect(keep)
  for (const key of await keys(store)) {
    if (
      typeof key === 'string' &&
      key.startsWith('build:') &&
      !keep.some((m) => 'build:' + m.id === key)
    )
      await del(key, store)
  }
}
async function available() {
  const s = await state()
  if (!s?.trial) return s
  const { client, token, deadline } = s.trial
  if (client === undefined && deadline < Date.now()) await cancel(token)
  else if (client && !(await worker.clients.get(client)) && deadline < Date.now()) await reject(token)
  else if (client === '' && deadline < Date.now()) await reject(token)
  else return
  return state()
}
async function stage(msg: Extract<Command, { type: 'prepare' }>): Promise<Prepared> {
  const { release: r, policy, retry } = msg
  if (!validRelease(r) || r.protocol > 1) throw Error('等待新版更新器')
  const s = await available()
  if (!s || s.trial) return { status: 'busy' }
  if (r.id === s.active) {
    if (s.candidate) await change((now) => ({ ...now, candidate: undefined }))
    return { status: 'current' }
  }
  if (s.failed === r.id && !retry)
    return { status: 'failed', reason: '新版启动失败，已保留上次可用版本' }
  if (policy.onlineRoom) return { status: 'hold', reason: '联机结束后再准备' }
  const m = await fetchManifest(r)
  await change((now) => ({ ...now, candidate: r.id, failed: retry ? undefined : now.failed }))
  const { answers } = await inspect()
  const ids = [...new Set([...policy.required, ...answers.flatMap((a) => a?.required || [])])]
  const progress = (percent: number) => {
    void announce('forest-progress', { id: r.id, percent })
    return desired === r.id && !interrupted
  }
  const reason = await fill(m, ids, policy.auto, !policy.playing, progress)
  return reason ? { status: 'hold', reason } : { status: 'ready' }
}
async function arm(id: string, policy: Policy, owner: string): Promise<Prepared & { token?: string }> {
  const busy: Prepared = { status: 'busy', reason: '等待其他窗口退出游戏或完成编辑' }
  const launch = await available()
  if (!launch || launch.trial) return busy
  if (launch.active === id) return { status: 'current' }
  if (id !== launch.candidate || launch.failed === id) return { status: 'hold' }
  // A prior game start only interrupted its own download. Recheck the
  // durable candidate even if the browser has restarted the worker.
  interrupted = false
  desired = id
  const m = await manifest(id)
  if (
    (await missingFiles(m.shell, false)).length ||
    (await missingFiles(selectedFiles(m, policy.required), true)).length
  )
    return { status: 'hold', reason: '正在补齐缺少的文件' }
  if ((await latest()).id !== id) return { status: 'hold', reason: '服务器发布版本已变化' }
  const { list, answers, ok } = await inspect(true)
  let armed = false
  try {
    if (!ok || (await windows()).some((c) => !list.some((w) => w.id === c.id))) return busy
    const ids = answers.flatMap((a) => a?.required || []).filter((g) => !policy.required.includes(g))
    if (ids.length && (await missingFiles(selectedFiles(m, ids), true)).length) return { status: 'hold' }
    if (interrupted || desired !== id) return busy
    const token = crypto.randomUUID()
    await change((s) => {
      if (s.trial || s.candidate !== id) throw Error('另一个窗口正在更新')
      return { ...s, trial: { id, token, owner, deadline: Date.now() + 60000 } }
    })
    armed = true
    return { status: 'ready', token }
  } finally {
    if (!armed) await announce('forest-unlock')
  }
}
async function cancel(token: string, owner?: string) {
  await change((s) =>
    s.trial?.token === token && s.trial.client === undefined && (!owner || s.trial.owner === owner)
      ? { ...s, trial: undefined }
      : s,
  )
  await announce('forest-unlock')
}
async function reject(token: string) {
  await change((s) =>
    s.trial?.token === token ? { ...s, failed: s.trial.id, trial: undefined, candidate: undefined } : s,
  )
  await announce('forest-unlock')
}
async function confirm(id: string, token: string, client: string) {
  await manifest(id)
  await change((s) => {
    if (
      s.trial?.token !== token ||
      s.trial.id !== id ||
      s.trial.client === undefined ||
      (s.trial.client && s.trial.client !== client)
    )
      throw Error('试启动已失效')
    return { active: id, previous: s.active, legacy: s.legacy }
  })
  await announce('forest-committed', { id })
  return true
}

// The active worker is the sole download writer. The durable trial and token
// fence stale pages even after the browser terminates and restarts this worker.
let queue = Promise.resolve()
let desired = '',
  interrupted = false
let preparing: { id: string; task: Promise<Prepared> } | undefined
function serialize<T>(fn: () => Promise<T>) {
  const task = queue.then(fn)
  queue = task.then(
    () => {},
    () => {},
  )
  return task
}
async function command(msg: Command, client: string) {
  if (msg.type === 'cancel') return cancel(msg.token, client)
  if (msg.type === 'confirm') return confirm(msg.id, msg.token, client)
  if (msg.type === 'wake') {
    const { ok } = await inspect()
    if (ok) await worker.skipWaiting()
    return ok
  }
  if (msg.type === 'prepare') {
    desired = msg.release.id
    if (preparing?.id === desired) return preparing.task
    const task = serialize(async () => {
      interrupted = false
      try {
        return await stage(msg)
      } catch (e) {
        if ((e as Error).name === 'QuotaExceededError') {
          const s = await state()
          if (s) await cleanup(s)
          throw Error(
            (e as Error).message.includes('剩余文件')
              ? (e as Error).message
              : '本机空间不足，请在设备设置中释放空间',
          )
        }
        throw e
      }
    })
    preparing = { id: desired, task }
    try {
      return await task
    } finally {
      if (preparing?.task === task) preparing = undefined
    }
  }
  if (msg.type === 'switch') return serialize(() => arm(msg.id, msg.policy, client))
  return serialize(async () => {
    if (msg.type === 'inventory' && !(await state())) await install()
    const m = await manifest(msg.id)
    if (msg.type === 'inventory') {
      const result = await inventory(m, true)
      const s = await state()
      if (s && !s.trial && s.active === m.id) {
        await finishLegacy(s, m, result.games, msg.excluded)
        await cleanup(s)
      }
      return result
    }
    const launch = await state()
    const pack = m.games[msg.game]
    if (!pack) throw Error('找不到游戏')
    if (msg.type === 'remove') {
      await clearPack(
        m,
        msg.game,
        msg.keep || [],
        launch ? (await pinned(launch)).filter((p) => p.id !== m.id) : [],
      )
    }
    if (msg.type === 'download') {
      const cache = await caches.open(gameCache)
      for (const file of await missingFiles(pack.files, true)) {
        for (let attempt = 1; ; attempt++) {
          try {
            await ensure(m.id, file, cache)
            break
          } catch (e) {
            if (attempt === 3) throw e
          }
        }
      }
    }
    const result = await inventory(m)
    if (launch?.legacy)
      await finishLegacy(launch, m, result.games, msg.type === 'remove' ? [msg.game] : [])
    return result
  })
}
worker.addEventListener('message', (event) => {
  const data = event.data
  if (data?.type === 'SKIP_WAITING') {
    // The old Workbox "安装新版本" button uses this one-time bridge.
    event.waitUntil(state().then((s) => (s?.legacy ? worker.skipWaiting() : undefined)))
    return
  }
  if (data?.type === 'forest-interrupt') {
    interrupted = true
    return
  }
  const port = event.ports[0]
  if (!port || !data?.command || !event.source || !('id' in event.source)) return
  event.waitUntil(
    command(data.command, event.source.id).then(
      async (result) => {
        port.postMessage({ result })
        if (data.command.type === 'confirm')
          await serialize(async () => {
            const s = await state()
            if (s && !s.trial) await cleanup(s)
          }).catch(() => {})
      },
      (e) => port.postMessage({ error: e instanceof Error ? e.message : '更新失败' }),
    ),
  )
})
async function legacyResponse(name: string, path: string) {
  const old = await caches.open(name)
  return (
    (await old.match(path, { ignoreSearch: true })) || (await caches.open('forest-packs-v2')).match(path)
  )
}
async function navigate(url: URL, client: string) {
  const s = await state()
  if (!s) return
  const token = url.searchParams.get('forestTrial')
  const trial = s.trial
  if (trial && token === trial.token && trial.client === undefined && Date.now() < trial.deadline) {
    await change((now) => {
      if (now.trial?.token !== token || now.trial.client !== undefined) throw Error('试启动已取消')
      return { ...now, trial: { ...now.trial, client } }
    })
    try {
      const m = await manifest(trial.id)
      const response = await asset(m, '/index.html')
      if (response) return response
    } catch {
      /* Keep serving the known-good shell. */
    }
    await reject(trial.token)
  } else if (
    trial &&
    (url.searchParams.get('forestBack') === trial.token ||
      (trial.client && !(await worker.clients.get(trial.client))) ||
      (!trial.client && trial.deadline < Date.now()))
  ) {
    if (trial.client === undefined) await cancel(trial.token)
    else await reject(trial.token)
  }
  if (s.legacy && !worker.navigator.onLine) {
    const old = await legacyResponse(s.legacy.name, '/index.html')
    if (old) return old
  }
  return asset(await manifest(s.active), '/index.html')
}
async function serve(event: FetchEvent, url: URL) {
  const path = url.pathname
  if (event.request.mode === 'navigate') return navigate(url, event.resultingClientId || '')
  const parts = path.match(/^\/releases\/(\d{14}-[a-f0-9]{8})(\/.*)$/)
  if (parts) {
    const m = await manifest(parts[1]).catch(() => undefined)
    if (!m) return
    // A failed integrity check must not fall through to an unchecked fetch.
    return asset(m, parts[2]).catch(() => Response.error())
  }
  const s = await state()
  if (!s) return
  if (s.legacy) {
    const response = await legacyResponse(s.legacy.name, path)
    if (response) return response
  }
  return asset(await manifest(s.active), path)
}
worker.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (
    event.request.method !== 'GET' ||
    url.origin !== worker.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sw.js'
  )
    return
  event.respondWith(
    serve(event, url)
      .catch(() => undefined)
      .then((r) => r || fetch(event.request)),
  )
})
