import { rules } from '../rules'
import { reactive, ref } from 'vue'
import { dateKey } from '../client'
import { games, byId } from './registry'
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

export const difficulty = (id: string) => {
  const level = profile.options[id]?.level || profile.level
  const levels = byId.get(id)?.difficulty || [1, 2]
  return levels.includes(level) ? level : levels[0]
}
export function gameLimit(id: string, date = day()) {
  const row = usageFor(date),
    p = profile
  const study = (g: string) => byId.get(g)?.category === '动动脑'
  const group = study(id) ? p.study : p.fun
  const cap = p.options[id]?.minutes || 0
  const used = Object.entries(row).reduce((n, [g, v]) => n + (study(g) === study(id) ? v : 0), 0)
  return Math.min(group ? group * 60 - used : Infinity, cap ? cap * 60 - (row[id] || 0) : Infinity)
}
export const allowed = (id: string) =>
  !profile.hidden.includes(id) && (!profile.denyNew || profile.known.includes(id))
