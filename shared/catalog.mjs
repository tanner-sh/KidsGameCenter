// Used at build time, at server startup and by the client registry.
export function catalog(entries) {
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
        ![g.name, g.kind, g.category, g.bg, g.hint, g.version].every(
          (x) => typeof x === 'string' && x.trim(),
        ) ||
        !g.slots ||
        Array.isArray(g.slots) ||
        typeof g.slots !== 'object' ||
        typeof g.multiplayer !== 'boolean' ||
        !Number.isFinite(g.order) ||
        !['vue', 'pixi', 'three', 'physics', 'canvas', 'custom'].includes(g.engine) ||
        !['any', 'portrait', 'landscape'].includes(g.orientation) ||
        !Array.isArray(g.input) ||
        !g.input.length ||
        !g.input.every((x) => ['touch', 'mouse', 'keyboard', 'gamepad'].includes(x)) ||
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
      ids.add(g.id)
      for (const [name, type] of Object.entries(g.slots)) {
        if (
          !/^[a-z]+$/.test(name) ||
          !['max', 'json', 'draw', 'memory', 'blocks', 'puzzle'].includes(type) ||
          (name === 'best') !== (type === 'max')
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
  return { games, slots, badges: new Set(games.flatMap((g) => g.achievements)) }
}
export function slotKey(id, level, name) {
  return id + '-' + level + (name === 'progress' ? '' : '-' + name)
}
