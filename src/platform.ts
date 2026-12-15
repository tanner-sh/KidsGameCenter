import { rules } from './rules'
import { reactive, ref } from 'vue'
export interface Game {
  id: string
  name: string
  kind: string
  category: string
  bg: string
  order: number
  hint: string
}
export const games = Object.values(
  import.meta.glob<Game>('./games/*/info.ts', { eager: true, import: 'default' }),
).sort((a, b) => a.order - b.order)
export const sound = ref(localStorage.mute !== 'yes')
let audio: AudioContext | undefined
export function note(freq = 520, duration = 0.14) {
  if (!sound.value || !window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
  const osc = audio.createOscillator(),
    gain = audio.createGain(),
    t = audio.currentTime
  osc.type = 'triangle'
  osc.frequency.value = freq
  osc.connect(gain).connect(audio.destination)
  gain.gain.setValueAtTime(0.001, t)
  gain.gain.linearRampToValueAtTime(0.22, t + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration)
  osc.start()
  osc.stop(t + duration)
}
export function speak(text: string) {
  if (!sound.value || !window.speechSynthesis) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'zh-CN'
  u.rate = 0.9
  speechSynthesis.speak(u)
}
export function day(d = new Date()) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-')
}
export function defaults() {
  return {
    ...rules(),
    id: unique(),
    words: ['苹果', '小猫', '太阳', '月亮'],
    others: {} as Record<string, Record<string, number>>,
    name: '小宝贝',
    avatar: 'fox',
    minutes: 30,
    hidden: [] as string[],
    recent: [] as string[],
    favorites: [] as string[],
    usage: {} as Record<string, Record<string, number>>,
    level: 1,
  }
}
function unique() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return [...bytes]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
}
export type Child = ReturnType<typeof defaults>
export const family = reactive<Child[]>(
  (JSON.parse(localStorage.children || 'null') || [defaults()]).map((child: Child) =>
    Object.assign(defaults(), child),
  ),
)
export const profile = reactive<Child>({
  ...(family.find((c) => c.id === localStorage.child) || family[0]),
})
export function save() {
  Object.assign(
    family.find((c) => c.id === profile.id)!,
    profile,
  )
  localStorage.children = JSON.stringify(family)
  localStorage.child = profile.id
}
export function select(id: string) {
  save()
  Object.assign(
    profile,
    family.find((c) => c.id === id),
  )
  save()
}
export function add() {
  const child = defaults()
  child.name = '宝贝 ' + (family.length + 1)
  child.avatar = animals[family.length % 8]
  family.push(child)
  select(child.id)
}
export function totals(date = day()) {
  return Object.values(usageFor(date)).reduce((a, b) => a + b, 0)
}
export const animals = ['fox', 'bunny', 'bear', 'cat', 'chick', 'panda', 'frog', 'pig']
export const colors = ['#ff777b', '#ffa53b', '#f2cd28', '#68c568', '#35bfe8', '#7089ee', '#be79e7']
export type PlayProps = { paused: boolean; level: number }
export function usageFor(key = day()) {
  const row = { ...profile.usage[key] }
  for (const [id, n] of Object.entries(profile.others[key] || {})) row[id] = (row[id] || 0) + n
  return row
}

export const paired = ref(localStorage.paired === 'yes')
export const syncText = ref(paired.value ? '等待同步' : '仅本机使用')
const device = (localStorage.device ||= unique())
function config() {
  save()
  return family.map(
    ({ recent, favorites, spent, last, breakUntil, usage, others, ...settings }) => settings,
  )
}
async function api(path: string, data: unknown) {
  const res = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forest': '1' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok)
    throw new Error(
      (
        {
          401: '密钥错误或已过期，请重新配对',
          409: '另一台设备已修改设置，请重新配对以获取最新设置',
          503: '服务器尚未配置家庭密钥',
        } as Record<number, string>
      )[res.status] || '同步失败，请检查设置或服务器',
    )
  return res.json()
}
function receive(data: {
  rev: number
  profiles: Partial<Child>[]
  others?: Record<string, Child['usage']>
}) {
  save()
  const rows = data.profiles.map((row) =>
    Object.assign(
      defaults(),
      family.find((c) => c.id === row.id),
      row,
      { others: data.others?.[row.id!] || {} },
    ),
  )
  family.splice(0, family.length, ...rows)
  Object.assign(profile, family.find((c) => c.id === profile.id) || family[0])
  localStorage.rev = data.rev
  localStorage.sent = JSON.stringify(config())
  syncText.value = '已同步 · ' + new Date().toLocaleTimeString()
}
let syncing = false
export async function sync() {
  if (!paired.value || syncing) return
  syncing = true
  const profiles = config(),
    sent = JSON.stringify(profiles)
  try {
    const cutoff = Date.now() - 35 * 86400000
    const usage = Object.fromEntries(
      family.map((c) => [
        c.id,
        Object.fromEntries(
          Object.entries(c.usage).filter(([k]) => new Date(k.replaceAll('-', '/')).getTime() >= cutoff),
        ),
      ]),
    )
    const data = await api('sync', {
      device,
      rev: Number(localStorage.rev),
      usage,
      profiles: sent !== localStorage.sent ? profiles : undefined,
    })
    if (JSON.stringify(config()) === sent) receive(data)
    else if (sent !== localStorage.sent) {
      localStorage.rev = data.rev
      localStorage.sent = sent
    }
  } catch (e) {
    syncText.value = e instanceof TypeError ? '当前离线，稍后重试' : (e as Error).message
  } finally {
    syncing = false
  }
}
export async function pair(key: string) {
  try {
    const data = await api('pair', { key })
    if (data.profiles.length) {
      save()
      localStorage.beforePair = JSON.stringify(family)
      receive(data)
    } else {
      localStorage.rev = 0
      localStorage.sent = ''
    }
    localStorage.paired = 'yes'
    paired.value = true
    await sync()
  } catch (e) {
    syncText.value = (e as Error).message
  }
}
export async function disconnect() {
  try {
    await api('logout', {})
    localStorage.paired = 'no'
    paired.value = false
    syncText.value = '仅本机使用'
  } catch {
    syncText.value = '请联网后解除配对'
  }
}
save()

export function progressKey(id: string) {
  return ['play', profile.id, id, profile.level].join('-')
}
