import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { blocked, durable, hasFailure, lock, retryWrites, unlock } from './barrier'
import { latest, type Command, type Policy, type Prepared, type Release, type Reply } from './protocol'

const root = document.documentElement.dataset
export const buildId = root.release || ''
export const buildVersion = root.version || '开发版'
const params = new URLSearchParams(location.search)
const trial = params.get('forestTrial')
const resumeKey = 'forest-resume'
const intent = trial || params.get('forestBack') || params.get('forestResume')
export const updating = !!intent
// Only a navigation initiated by this tab may continue the server's active profile.
export const resuming = !!intent && sessionStorage.getItem(resumeKey) === intent
if (!trial) sessionStorage.removeItem(resumeKey)
export const scene = ref<'boot' | 'busy' | 'parent' | 'home' | 'game' | 'gate'>('boot')
export const checkedRelease = shallowRef<Release>()
export const info = reactive({
  target: '',
  phase: 'idle' as
    | 'idle'
    | 'checking'
    | 'preparing'
    | 'ready'
    | 'hold'
    | 'error'
    | 'failed'
    | 'latest'
    | 'switching'
    | 'unsupported',
  reason: '',
  progress: 0,
  checked: 0,
  success: false,
})
export const lobbyHint = computed(() => {
  if (info.success) return '已更新，快去试试吧'
  if (info.phase === 'preparing') return '正在准备更新 · ' + info.progress + '%'
  if (info.phase === 'ready' || info.phase === 'switching') return '新版已准备好'
  return ''
})
export const label = computed(
  () =>
    ({
      idle: '等待检查',
      checking: '正在检查',
      preparing: '正在下载 ' + info.progress + '%',
      ready: '等待安全切换',
      hold: '已暂停更新',
      error: '稍后自动重试',
      failed: '已回退',
      latest: '已经是最新版本',
      switching: '正在更新',
      unsupported: '仅支持在线刷新',
    })[info.phase],
)
const service = () => navigator.serviceWorker?.controller
let policy: () => Policy = () => ({ required: [], auto: false, playing: false, onlineRoom: false })
let canCheck = false,
  checking = false,
  switching = false,
  manual = false
let checkAt = 0,
  lastInput = Date.now(),
  attempts = 0,
  retryAt = 0
let target: Release | undefined,
  again = false,
  workerReg: ServiceWorkerRegistration | undefined
let held = false,
  lastNotice = ''
function idle() {
  return !held && Date.now() - lastInput >= 3000
}
function safe() {
  return (
    ['home', 'parent', 'gate'].includes(scene.value) &&
    durable() &&
    (manual || idle()) &&
    !document.querySelector('.game-host,.veil') &&
    !document.activeElement?.matches('input,textarea,select,[contenteditable=true]')
  )
}
export function send<T>(command: Command, sw = service(), timeout = 120000): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!sw) {
      reject(Error('更新服务尚未就绪'))
      return
    }
    const channel = new MessageChannel()
    const timer = setTimeout(() => {
      channel.port1.close()
      reject(Error('更新服务超时'))
    }, timeout)
    channel.port1.onmessage = ({ data }: { data: Reply<T> }) => {
      clearTimeout(timer)
      channel.port1.close()
      if ('error' in data) reject(Error(data.error))
      else resolve(data.result)
    }
    sw.postMessage({ command }, [channel.port2])
  })
}
function defer(e: unknown) {
  info.reason = e instanceof Error ? e.message : '请联网重试'
  if (/fetch|network|timeout|timed out/i.test(info.reason)) info.reason = '无法下载更新，请检查网络'
  info.phase = 'error'
  retryAt = Date.now() + [30000, 120000, 600000][Math.min(2, attempts++)] + Math.random() * 2000
}
async function prepare(r: Release, retry = false) {
  target = r
  info.target = r.version
  info.reason = ''
  if (r.protocol > 1) {
    await workerReg?.update()
    info.phase = 'hold'
    info.reason = '等待更新服务升级'
    return
  }
  info.phase = r.id === buildId ? 'checking' : 'preparing'
  info.progress = 0
  const result = await send<Prepared>({ type: 'prepare', release: r, policy: policy(), retry })
  if (result.status === 'current') {
    info.phase = r.id === buildId ? 'latest' : 'ready'
  } else if (result.status === 'busy') {
    info.phase = 'hold'
  } else info.phase = result.status
  info.reason = result.reason || ''
  if (info.phase === 'ready' && scene.value === 'parent') info.reason = '返回儿童大厅后自动切换'
  if (info.phase === 'hold' && !policy().playing && policy().auto) retryAt = Date.now() + 5000
}
async function check(force = false, retry = false) {
  if (!canCheck || document.hidden || trialPending || switching) return
  if (!navigator.onLine) {
    if (force) defer(Error('联网后自动继续'))
    return
  }
  if (checking) {
    if (force) again = true
    return
  }
  if (!force && (Date.now() - checkAt < 30000 || retryAt > Date.now())) return
  checking = true
  checkAt = Date.now()
  retryAt = 0
  try {
    const r = await latest()
    checkedRelease.value = r
    info.checked = Date.now()
    lastNotice = r.id
    if (r.id !== target?.id || retry || !['ready', 'failed', 'latest'].includes(info.phase))
      await prepare(r, retry)
    attempts = 0
  } catch (e) {
    defer(e)
  } finally {
    checking = false
    if (again) {
      again = false
      void check(true)
    }
  }
}
function navigate(key: string, token: string) {
  const view = scene.value === 'parent' ? 'parent' : 'play'
  if (scene.value === 'home') {
    try {
      sessionStorage.setItem(resumeKey, token)
    } catch {
      /* Gate will recheck the binding. */
    }
  }
  location.replace('/?view=' + view + '&' + key + '=' + token)
}
async function apply() {
  if (switching || checking || document.hidden || trialPending || !target || info.phase !== 'ready')
    return
  if (scene.value === 'parent' && !manual) return
  if (hasFailure()) {
    if (!['home', 'gate', 'parent'].includes(scene.value)) return
    try {
      await retryWrites()
    } catch {
      info.reason = '等待本机保存进度，请释放空间'
      retryAt = Date.now() + 5000
      return
    }
  }
  if (!safe() || blocked() || !navigator.onLine) return
  switching = true
  try {
    const result = await send<Prepared & { token?: string }>({
      type: 'switch',
      id: target.id,
      policy: policy(),
    })
    if (result.status === 'current') {
      if (document.hidden || !safe() || !lock()) return
      info.phase = 'switching'
      navigate('forestResume', crypto.randomUUID())
    } else if (result.token && !document.hidden && blocked() && safe()) {
      info.phase = 'switching'
      navigate('forestTrial', result.token)
    } else {
      unlock()
      if (result.token) await send({ type: 'cancel', token: result.token })
      info.reason = result.reason || '等待空闲窗口'
      retryAt = Date.now() + 3000
      if (result.status === 'hold') info.phase = 'hold'
    }
  } catch (e) {
    unlock()
    defer(e)
  } finally {
    if (info.phase !== 'switching') switching = false
    manual = false
  }
}
export async function checkNow(allowDownload = false) {
  if (!canCheck) {
    if (
      info.phase === 'unsupported' &&
      durable() &&
      !document.querySelector('.game-host') &&
      navigator.onLine &&
      (scene.value === 'parent' || document.querySelector('.veil .panel'))
    )
      location.reload()
    else await workerReg?.update().catch(defer)
    return
  }
  if (allowDownload) permitDownload = true
  try {
    await workerReg?.update().catch(() => {})
    await check(true, allowDownload && scene.value === 'parent')
  } finally {
    permitDownload = false
  }
}
export async function applyNow() {
  manual = true
  try {
    await apply()
  } finally {
    manual = false
  }
}
let permitDownload = false
let trialPending = !!trial
export async function appMounted() {
  if (!trial) return
  try {
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    if (!document.querySelector('#app > *')) throw Error('页面未就绪')
    await send({ type: 'confirm', id: buildId, token: trial }, service(), 5000)
    window.dispatchEvent(new Event('forest-boot-ok'))
    sessionStorage.removeItem(resumeKey)
    trialPending = false
    info.success = true
    setTimeout(() => (info.success = false), 4000)
    void check(true)
  } catch {
    window.dispatchEvent(new Event('forest-boot-failed'))
  }
}
export function startUpdater(readPolicy: () => Policy, open: () => Promise<void>) {
  policy = () => {
    const p = readPolicy()
    return { ...p, auto: p.auto || permitDownload }
  }
  if (!buildId || !navigator.serviceWorker || !window.caches || !window.indexedDB) {
    info.phase = 'unsupported'
    return
  }
  const sw = navigator.serviceWorker
  let controller: ServiceWorker | null = null
  let registering = false
  const connect = async () => {
    if (!sw.controller || controller === sw.controller) return
    controller = sw.controller
    canCheck = false
    try {
      await open()
      canCheck = true
      void check(true)
    } catch (e) {
      controller = null
      defer(e)
    }
  }
  const input = () => {
    lastInput = Date.now()
  }
  const pointers = new Set<number>()
  window.addEventListener(
    'pointerdown',
    (e) => {
      input()
      pointers.add(e.pointerId)
      held = true
    },
    true,
  )
  const release = (e: PointerEvent) => {
    input()
    pointers.delete(e.pointerId)
    held = !!pointers.size
  }
  window.addEventListener('pointerup', release, true)
  window.addEventListener('pointercancel', release, true)
  window.addEventListener('blur', () => {
    held = false
    pointers.clear()
  })
  for (const event of ['keydown', 'wheel', 'forest-pad']) window.addEventListener(event, input, true)
  sw.addEventListener('message', ({ data, ports }) => {
    if (data?.type === 'forest-query') {
      const ok = canCheck && safe() && (!data.lock || lock())
      ports[0]?.postMessage({ safe: ok, id: buildId, required: policy().required })
    } else if (data?.type === 'forest-progress' && data.id === target?.id) info.progress = data.percent
    else if (data?.type === 'forest-unlock') unlock()
    else if (data?.type === 'forest-committed') {
      unlock()
      if (data.id !== buildId && scene.value !== 'parent') {
        info.phase = 'idle'
        void check(true)
      }
    }
  })
  sw.addEventListener('controllerchange', () => void connect())
  const register = async () => {
    if (registering) return
    registering = true
    try {
      workerReg = await sw.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      if (!sw.controller) retryAt = Date.now() + 30000
      await connect()
    } catch (e) {
      if (!sw.controller) defer(e)
    } finally {
      registering = false
    }
  }
  void register()
  void connect()
  window.addEventListener('forest-release', (e) => {
    const id = (e as CustomEvent).detail
    if (id !== lastNotice && id !== (target?.id || buildId) && canCheck && !document.hidden) {
      lastNotice = id
      void check(true)
    }
  })
  window.addEventListener('online', () => (canCheck ? void check(true) : void register()))
  window.addEventListener('forest-pack-policy', () => void check(true))
  window.addEventListener('storage', (event) => {
    if (event.key === 'forest-auto-download' || event.key?.startsWith('forest-skip-pack:'))
      void check(true)
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      unlock()
      input()
      void check(true)
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      input()
      void check(true)
    }
  })
  watch(scene, (next, prev) => {
    input()
    if (next === 'game') service()?.postMessage({ type: 'forest-interrupt' })
    if (
      next === 'home' &&
      prev !== 'boot' &&
      (prev === 'game' || info.phase === 'hold' || info.phase === 'error')
    )
      void check(true)
  })
  setInterval(() => {
    if (document.hidden || trialPending || !navigator.onLine || switching || checking) return
    if (!canCheck) {
      if (retryAt && retryAt <= Date.now() && !controller) void register()
      return
    }
    if (retryAt && Date.now() < retryAt) return
    if (workerReg?.waiting && safe() && scene.value !== 'parent') {
      void send({ type: 'wake' }, workerReg.waiting).catch(() => {})
    }
    if (info.phase === 'ready') void apply()
    else if (retryAt || Date.now() - checkAt > 600000) void check()
  }, 1000)
}
