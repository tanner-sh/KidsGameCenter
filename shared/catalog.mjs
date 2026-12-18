import { validVersion } from './version.mjs'

const text = (s) => typeof s === 'string' && s.trim().length > 0 && s.length <= 120
const field = (s) =>
  typeof s === 'string' && /^[a-z][a-zA-Z0-9_]{0,31}$/.test(s) && !Object.hasOwn(Object.prototype, s)

function validatePlugin(g, counters, fail) {
  const { lobby, settings, metrics, assets = [], slotLabels = {} } = g
  if (
    !lobby ||
    !text(lobby.icon) ||
    !text(lobby.action) ||
    !['garden', 'space', 'neon', 'ocean'].includes(lobby.theme) ||
    !Array.isArray(lobby.tags) ||
    !lobby.tags.every(text) ||
    (lobby.gestureAction !== undefined &&
      (!g.input.includes('gesture') || !text(lobby.gestureAction))) ||
    (lobby.voice !== undefined && !text(lobby.voice)) ||
    !Array.isArray(settings) ||
    !Array.isArray(metrics) ||
    !Array.isArray(assets) ||
    !assets.every(
      (f) =>
        typeof f === 'string' &&
        /^(game-assets|hands)\//.test(f) &&
        f.split('/').every((part) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part)),
    ) ||
    !slotLabels ||
    typeof slotLabels !== 'object' ||
    Array.isArray(slotLabels) ||
    !Object.entries(slotLabels).every(([k, v]) => Object.hasOwn(g.slots, k) && text(v))
  )
    fail()
  const modes = lobby.modes ?? []
  if (
    !Array.isArray(modes) ||
    modes[0]?.competitive ||
    !modes.every(
      (m) =>
        m &&
        field(m.id) &&
        text(m.name) &&
        text(m.hint) &&
        (m.competitive === undefined || typeof m.competitive === 'boolean'),
    ) ||
    new Set(modes.map((m) => m.id)).size !== modes.length
  )
    fail()
  const keys = new Set()
  for (const s of settings) {
    if (
      !s ||
      !field(s.key) ||
      ['minutes', 'level'].includes(s.key) ||
      keys.has(s.key) ||
      !text(s.label) ||
      typeof s.default !== 'boolean'
    )
      fail()
    keys.add(s.key)
  }
  if (modes.some((m) => m.competitive) && !keys.has('competition')) fail()
  const names = new Set()
  for (const m of metrics) {
    if (
      !m ||
      !field(m.key) ||
      !/^[a-z0-9_]+$/.test(m.key) ||
      ['child', 'id', 'date', 'game', 'mode', 'seconds', 'games', 'rowid'].includes(m.key) ||
      names.has(m.key) ||
      (m.label !== undefined && !text(m.label)) ||
      (m.unit !== undefined && !text(m.unit))
    )
      fail()
    const aggregate = m.aggregate ?? 'sum'
    if (
      !['sum', 'max'].includes(aggregate) ||
      (counters.has(m.key) && counters.get(m.key) !== aggregate)
    )
      fail()
    names.add(m.key)
    counters.set(m.key, aggregate)
  }
  for (const m of metrics)
    if (m.ratioOf !== undefined && (!names.has(m.ratioOf) || m.ratioOf === m.key)) fail()
}

// Used at build time, at server startup and by the client registry.
export function catalog(entries) {
  const counters = new Map([['seconds', 'sum']])
  const ids = new Set()
  const slots = new Map()
  const games = Object.entries(entries)
    .map(([path, g]) => {
      const fail = () => {
        throw Error('无效游戏清单 ' + path)
      }
      if (
        path.split('/').at(-2) !== g.id ||
        !/^[a-z][a-z-]{0,39}$/.test(g.id) ||
        g.id === 'constructor' ||
        ids.has(g.id) ||
        ![g.name, g.kind, g.category, g.bg, g.hint].every((x) => typeof x === 'string' && x.trim()) ||
        !validVersion(g.version) ||
        !g.slots ||
        Array.isArray(g.slots) ||
        typeof g.slots !== 'object' ||
        typeof g.multiplayer !== 'boolean' ||
        !Number.isFinite(g.order) ||
        !['vue', 'three', 'canvas', 'custom'].includes(g.engine) ||
        !['any', 'portrait', 'landscape'].includes(g.orientation) ||
        !Array.isArray(g.input) ||
        !g.input.length ||
        !g.input.every((x) => ['touch', 'mouse', 'keyboard', 'gamepad', 'gesture'].includes(x)) ||
        !Array.isArray(g.achievements) ||
        !g.achievements.every((x) => typeof x === 'string' && x.length <= 40) ||
        !Number.isInteger(g.schemaVersion) ||
        g.schemaVersion < 1 ||
        !Number.isInteger(g.age) ||
        typeof g.offline !== 'boolean' ||
        ![30, 60, 120].includes(g.performance?.targetFPS) ||
        ![30, 60].includes(g.performance?.fallbackFPS) ||
        g.performance.fallbackFPS > g.performance.targetFPS ||
        !Array.isArray(g.difficulty) ||
        new Set(g.difficulty).size !== g.difficulty.length ||
        !g.difficulty.length ||
        !g.difficulty.every((n) => Number.isInteger(n) && n >= 1 && n <= 99)
      )
        fail()
      validatePlugin(g, counters, fail)
      ids.add(g.id)
      for (const [name, type] of Object.entries(g.slots)) {
        if (
          !/^[a-z]+$/.test(name) ||
          !['max', 'json'].includes(type) ||
          name.endsWith('best') !== (type === 'max')
        )
          fail()
        for (const level of g.difficulty) {
          const key = slotKey(g.id, level, name)
          if (slots.has(key)) fail()
          slots.set(key, { game: g, level, name, type })
        }
      }
      return g
    })
    .sort((a, b) => a.order - b.order)
  return { games, slots, counters, badges: new Set(games.flatMap((g) => g.achievements)) }
}
export function slotKey(id, level, name) {
  return id + '-' + level + (name === 'progress' ? '' : '-' + name)
}
