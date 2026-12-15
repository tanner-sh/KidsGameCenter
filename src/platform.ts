import { rules } from './rules'
import { reactive, ref } from 'vue'
import { get, set, del } from 'idb-keyval'
import { request, live, dateKey } from './client'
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
  return dateKey(d).split('-').map(Number).join('-')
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
    age: '未设置',
    study: 0,
    fun: 0,
    denyNew: false,
    known: games.map((g) => g.id),
    options: {} as Record<string, { minutes: number; level: number }>,
    plays: {} as Record<string, Record<string, number>>,
    custom: false,
    week: Array.from({ length: 7 }, (_, i) => ({
      minutes: i === 0 || i === 6 ? 45 : 30,
      windows: ['00:00-00:00'],
    })),
    rev: 0,
    archived: false,
    protected: false,
    stars: 0,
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
export const profile = reactive<Child>(defaults())
export const animals = ['fox', 'bunny', 'bear', 'cat', 'chick', 'panda', 'frog', 'pig']
export function save() {
  if (state.value !== 'ready') return
  localStorage[cacheKey()] = JSON.stringify(profile)
}
export function totals(date = day()) {
  return Object.values(usageFor(date)).reduce((a, b) => a + b, 0)
}
export const colors = ['#ff777b', '#ffa53b', '#f2cd28', '#68c568', '#35bfe8', '#7089ee', '#be79e7']
export type PlayProps = { paused: boolean; level: number }
export function usageFor(key = day()) {
  const row = { ...profile.usage[key] }
  for (const [id, n] of Object.entries(profile.others[key] || {})) row[id] = (row[id] || 0) + n
  return row
}

export const state = ref('loading'),
  offline = ref(false),
  mode = ref(''),
  message = ref(''),
  playing = ref(''),
  opened = ref('')
export const choices = ref<(Child & { left: number })[]>([]),
  badges = ref<string[]>([]),
  stars = ref(0),
  shop = ref<{ id: string; name: string; cost: number }[]>([])
let device = '',
  busy = false,
  retry = false,
  connect: (() => void) | undefined
const cacheKey = () => 'forest:' + device + ':' + profile.id
export const difficulty = (id: string) => profile.options[id]?.level || profile.level
export function progressKey(id: string) {
  return 'play-' + profile.id + '-' + id + '-' + difficulty(id)
}
export const slots = [
  'prefs',
  'skills',
  ...['puzzle', 'memory', 'draw', 'blocks', 'fruit', 'bubble', 'mole'].flatMap((g) =>
    [1, 2].map((n) => g + '-' + n + (['fruit', 'bubble', 'mole'].includes(g) ? '-best' : '')),
  ),
]
export async function slotValue(p: Child, slot: string) {
  const key = 'play-' + p.id + '-' + slot
  if (slot === 'prefs') return JSON.stringify({ favorites: p.favorites, recent: p.recent })
  if (slot.startsWith('draw')) {
    const value = await get(key)
    return value ? JSON.stringify(value) : null
  }
  return localStorage.getItem(key)
}
export function highScore(id: string, n: number) {
  const key = progressKey(id) + '-best'
  if (n > Number(localStorage.getItem(key) || 0)) localStorage.setItem(key, String(n))
}
export function badge(label: string) {
  const key = 'play-' + profile.id + '-skills'
  const skills = new Set<string>(JSON.parse(localStorage[key] || '[]'))
  skills.add(label)
  localStorage[key] = JSON.stringify([...skills])
}
type Slot = { slot: string; rev: number; value: string | null }
let versions: Record<string, number> = {},
  baseline: Record<string, string | null> = {}
async function receive(data: any, sent: Slot[]) {
  mode.value = data.mode
  choices.value = data.choices || []
  if (data.state !== 'ready') {
    state.value = data.state
    localStorage.removeItem('forest-offline')
    return
  }
  const changed = profile.id !== data.profile.id || device !== data.device
  device = data.device
  if (changed) {
    Object.assign(
      profile,
      defaults(),
      JSON.parse(localStorage['forest:' + device + ':' + data.profile.id] || '{}'),
    )
    versions = JSON.parse(localStorage['rev:' + data.profile.id] || '{}')
    baseline = (await get('base:' + data.profile.id)) || {}
  }
  Object.assign(profile, data.profile, { others: data.others })
  for (const row of data.own || []) {
    const date = row.date.split('-').map(Number).join('-')
    const usage = (profile.usage[date] ??= {})
    const plays = (profile.plays[date] ??= {})
    usage[row.game] = Math.max(usage[row.game] || 0, row.seconds)
    plays[row.game] = Math.max(plays[row.game] || 0, row.plays)
  }
  stars.value = data.stars
  badges.value = data.badges
  shop.value = data.shop
  let dirty = false
  for (const s of data.saves as Slot[]) {
    const key = 'play-' + profile.id + '-' + s.slot
    const current = await slotValue(profile, s.slot)
    if (s.rev === versions[s.slot] && !sent.length && (current !== null || baseline[s.slot] === null))
      continue
    const outgoing = sent.find((x) => x.slot === s.slot)
    if (outgoing && outgoing.value !== s.value && current !== s.value) {
      await set('conflict:' + key + ':' + Date.now(), current)
      message.value = '另一台设备也保存了进度，本机副本已备份'
    }
    const updated = outgoing && current !== outgoing.value
    if (
      !updated &&
      current !== s.value &&
      !(s.slot.endsWith('-best') && s.value !== null && Number(current) > Number(s.value))
    ) {
      if (!outgoing && current !== null && current !== (baseline[s.slot] ?? null))
        await set('conflict:' + key + ':' + Date.now(), current)
      if (s.slot === 'prefs' && s.value) {
        const prefs = JSON.parse(s.value)
        profile.favorites = prefs.favorites
        profile.recent = prefs.recent
      } else if (s.slot.startsWith('draw')) {
        if (s.value === null) await del(key)
        else await set(key, JSON.parse(s.value))
      } else if (s.value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, s.value)
      if (opened.value && s.slot.startsWith(opened.value + '-')) resetRound.value++
    }
    versions[s.slot] = s.rev
    baseline[s.slot] = s.value
    dirty = true
  }
  if (dirty) {
    localStorage['rev:' + profile.id] = JSON.stringify(versions)
    await set('base:' + profile.id, baseline)
  }
  state.value = 'ready'
  if (data.offline)
    localStorage['forest-offline'] = JSON.stringify({
      device,
      id: profile.id,
      until: Date.now() + 86400000,
    })
  else localStorage.removeItem('forest-offline')
  save()
  if (!connect)
    connect = live(false, () => {
      if (state.value !== 'select') void sync()
    })
  else connect()
}
export const resetRound = ref(0)
export async function sync(op = 'play', extra: Record<string, unknown> = {}): Promise<void> {
  if (busy) {
    if (op === 'play') {
      retry = true
      return
    }
    await new Promise((r) => setTimeout(r, 80))
    return sync(op, extra)
  }
  busy = true
  const sent: Slot[] = []
  try {
    const ready = state.value === 'ready' && op === 'play'
    if (ready) {
      for (const date of Object.keys(profile.usage)) {
        if (new Date(date.replaceAll('-', '/')).getTime() < Date.now() - 35 * 86400000) {
          delete profile.usage[date]
          delete profile.plays[date]
        }
      }
      for (const slot of slots) {
        const value = await slotValue(profile, slot)
        if (value && value.length > 2000000) {
          message.value = '画作较大，仅保存在本机'
          continue
        }
        if (value !== (baseline[slot] ?? null)) sent.push({ slot, value, rev: versions[slot] || 0 })
      }
    }
    const data = await request(op, {
      ...extra,
      ...(ready
        ? {
            id: profile.id,
            game: playing.value,
            usage: profile.usage,
            plays: profile.plays,
            saves: sent,
            revs: versions,
          }
        : {}),
    })
    offline.value = false
    await receive(data, sent)
  } catch (e: any) {
    if (e.status && op === 'play' && sent.length) {
      try {
        const data = await request('play', {
          id: profile.id,
          revs: versions,
          game: playing.value,
          usage: profile.usage,
          plays: profile.plays,
        })
        await receive(data, [])
      } catch {
        state.value = 'offline'
      }
    }
    if (e.status) {
      message.value = e.message
      if (op === 'play' && state.value === 'loading') state.value = 'unbound'
    } else {
      offline.value = true
      const grant = JSON.parse(localStorage['forest-offline'] || 'null')
      if (grant && grant.until > Date.now() && localStorage['forest:' + grant.device + ':' + grant.id]) {
        if (state.value !== 'ready') {
          device = grant.device
          Object.assign(
            profile,
            defaults(),
            JSON.parse(localStorage['forest:' + device + ':' + grant.id]),
          )
          versions = JSON.parse(localStorage['rev:' + profile.id] || '{}')
          baseline = (await get('base:' + profile.id)) || {}
          mode.value = 'single'
          state.value = 'ready'
        }
      } else state.value = 'offline'
    }
  } finally {
    busy = false
    if (retry) {
      retry = false
      void sync()
    }
  }
}
export function gameLimit(id: string, date = day()) {
  const row = usageFor(date),
    p = profile
  const study = (g: string) => games.find((x) => x.id === g)?.category === '动动脑'
  const group = study(id) ? p.study : p.fun
  const cap = p.options[id]?.minutes || 0
  const used = Object.entries(row).reduce((n, [g, v]) => n + (study(g) === study(id) ? v : 0), 0)
  return Math.min(group ? group * 60 - used : Infinity, cap ? cap * 60 - (row[id] || 0) : Infinity)
}
export const allowed = (id: string) =>
  !profile.hidden.includes(id) && (!profile.denyNew || profile.known.includes(id))
