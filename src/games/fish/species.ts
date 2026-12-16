export interface FishSpecies {
  id: string
  name: string
  emoji: string
  fact: string
  points: number
  hp: number
  radius: number
  speed: number
  weight: number
  schoolMin: number
  schoolMax: number
  bodyColor: string
  accentColor: string
  finColor: string
  rare?: boolean
}

export const SPECIES: readonly FishSpecies[] = [
  {
    id: 'clownfish',
    name: '小丑鱼',
    emoji: '🐠',
    fact: '爱住在海葵里，橙白条纹超显眼！',
    points: 10,
    hp: 1,
    radius: 26,
    speed: 105,
    weight: 26,
    schoolMin: 2,
    schoolMax: 4,
    bodyColor: '#ff7b29',
    accentColor: '#ffffff',
    finColor: '#ffb84d',
  },
  {
    id: 'bluetang',
    name: '蓝唐鱼',
    emoji: '🐟',
    fact: '有着宝石蓝的身体和亮黄色尾巴。',
    points: 12,
    hp: 1,
    radius: 27,
    speed: 118,
    weight: 24,
    schoolMin: 2,
    schoolMax: 4,
    bodyColor: '#2589ff',
    accentColor: '#123e8f',
    finColor: '#ffe047',
  },
  {
    id: 'butterfly',
    name: '蝴蝶鱼',
    emoji: '🐡',
    fact: '像海底小蝴蝶一样轻盈地游动。',
    points: 15,
    hp: 1,
    radius: 28,
    speed: 98,
    weight: 18,
    schoolMin: 1,
    schoolMax: 3,
    bodyColor: '#ffd93d',
    accentColor: '#fff5b8',
    finColor: '#ff9a3c',
  },
  {
    id: 'snapper',
    name: '珊瑚鲷',
    emoji: '🎏',
    fact: '粉红闪亮的身体最喜欢在珊瑚间穿梭。',
    points: 18,
    hp: 1.5,
    radius: 31,
    speed: 92,
    weight: 16,
    schoolMin: 1,
    schoolMax: 2,
    bodyColor: '#ff5d8f',
    accentColor: '#ffc2d4',
    finColor: '#ff8fab',
  },
  {
    id: 'puffer',
    name: '小河豚',
    emoji: '🐡',
    fact: '开心或惊讶时会鼓成圆滚滚的小气球！',
    points: 22,
    hp: 2,
    radius: 32,
    speed: 74,
    weight: 14,
    schoolMin: 1,
    schoolMax: 2,
    bodyColor: '#f6c344',
    accentColor: '#fff3c4',
    finColor: '#e59a24',
  },
  {
    id: 'seahorse',
    name: '海马宝宝',
    emoji: '🪸',
    fact: '竖着游泳的小可爱，尾巴会卷住海草。',
    points: 25,
    hp: 2,
    radius: 28,
    speed: 68,
    weight: 12,
    schoolMin: 1,
    schoolMax: 2,
    bodyColor: '#ff9f68',
    accentColor: '#ffe3b3',
    finColor: '#ff6b6b',
  },
  {
    id: 'jellyfish',
    name: '粉红水母',
    emoji: '🪼',
    fact: '像透明小雨伞一样一伞一伞地飘呀飘。',
    points: 30,
    hp: 2,
    radius: 34,
    speed: 62,
    weight: 11,
    schoolMin: 1,
    schoolMax: 2,
    bodyColor: '#e879f9',
    accentColor: '#fae8ff',
    finColor: '#c084fc',
  },
  {
    id: 'turtle',
    name: '小海龟',
    emoji: '🐢',
    fact: '背着翠绿小房子，是海底的长寿旅行家。',
    points: 40,
    hp: 3,
    radius: 40,
    speed: 58,
    weight: 9,
    schoolMin: 1,
    schoolMax: 1,
    bodyColor: '#34d399',
    accentColor: '#059669',
    finColor: '#6ee7b7',
  },
  {
    id: 'manta',
    name: '魔鬼鱼',
    emoji: '🦈',
    fact: '张开宽宽的大翅膀，像在海底飞翔一样！',
    points: 55,
    hp: 3.5,
    radius: 46,
    speed: 78,
    weight: 6,
    schoolMin: 1,
    schoolMax: 1,
    bodyColor: '#6366f1',
    accentColor: '#c7d2fe',
    finColor: '#818cf8',
    rare: true,
  },
  {
    id: 'whale',
    name: '金色小鲸鱼',
    emoji: '🐳',
    fact: '传说中的黄金海洋明星，会带来满屏星星！',
    points: 100,
    hp: 4.5,
    radius: 56,
    speed: 54,
    weight: 3,
    schoolMin: 1,
    schoolMax: 1,
    bodyColor: '#fbbf24',
    accentColor: '#fef3c7',
    finColor: '#f59e0b',
    rare: true,
  },
]

export const SPECIES_BY_ID = new Map(SPECIES.map((s) => [s.id, s]))

export interface Point {
  x: number
  y: number
}

export interface BezierPath {
  p0: Point
  p1: Point
  p2: Point
  p3: Point
  length: number
}

export function evalBezier(path: BezierPath, t: number): Point {
  const u = 1 - t
  const tt = t * t
  const uu = u * u
  const uuu = uu * u
  const ttt = tt * t
  return {
    x: uuu * path.p0.x + 3 * uu * t * path.p1.x + 3 * u * tt * path.p2.x + ttt * path.p3.x,
    y: uuu * path.p0.y + 3 * uu * t * path.p1.y + 3 * u * tt * path.p2.y + ttt * path.p3.y,
  }
}

export function evalBezierTangent(path: BezierPath, t: number): Point {
  const u = 1 - t
  return {
    x:
      3 * u * u * (path.p1.x - path.p0.x) +
      6 * u * t * (path.p2.x - path.p1.x) +
      3 * t * t * (path.p3.x - path.p2.x),
    y:
      3 * u * u * (path.p1.y - path.p0.y) +
      6 * u * t * (path.p2.y - path.p1.y) +
      3 * t * t * (path.p3.y - path.p2.y),
  }
}

export function approximateBezierLength(path: Omit<BezierPath, 'length'>): number {
  let len = 0
  let prev = path.p0
  const steps = 16
  for (let i = 1; i <= steps; i++) {
    const cur = evalBezier({ ...path, length: 0 }, i / steps)
    len += Math.hypot(cur.x - prev.x, cur.y - prev.y)
    prev = cur
  }
  return Math.max(1, len)
}

/** Generate a smooth left-to-right or right-to-left underwater Bezier curve. */
export function createSwimPath(
  width: number,
  height: number,
  radius: number,
  rng = Math.random,
): BezierPath {
  const fromLeft = rng() < 0.5
  const margin = radius + 48
  const topPad = Math.max(76, height * 0.14)
  const bottomPad = Math.max(138, height * 0.24)
  const usableH = Math.max(120, height - topPad - bottomPad)

  const y0 = topPad + rng() * usableH
  const y3 = topPad + rng() * usableH
  const y1 = topPad + rng() * usableH
  const y2 = topPad + rng() * usableH

  const p0: Point = { x: fromLeft ? -margin : width + margin, y: y0 }
  const p3: Point = { x: fromLeft ? width + margin : -margin, y: y3 }
  const p1: Point = {
    x: fromLeft ? width * (0.22 + rng() * 0.22) : width * (0.56 + rng() * 0.22),
    y: y1,
  }
  const p2: Point = {
    x: fromLeft ? width * (0.56 + rng() * 0.22) : width * (0.22 + rng() * 0.22),
    y: y2,
  }
  return { p0, p1, p2, p3, length: approximateBezierLength({ p0, p1, p2, p3 }) }
}

export function pickSpecies(rng = Math.random, allowRare = true): FishSpecies {
  const pool = allowRare ? SPECIES : SPECIES.filter((s) => !s.rare)
  const total = pool.reduce((sum, s) => sum + s.weight, 0)
  let r = rng() * total
  for (const s of pool) {
    r -= s.weight
    if (r <= 0) return s
  }
  return pool[0]
}

export interface OceanMission {
  id: string
  speciesId: string | 'any'
  label: string
  emoji: string
  target: number
  progress: number
  reward: number
}

export function createMission(completedCount: number, rng = Math.random): OceanMission {
  const commonPool = SPECIES.filter((s) => !s.rare)
  if (completedCount % 3 === 2) {
    const target = 4 + Math.min(4, Math.floor(completedCount / 3))
    return {
      id: `m-${completedCount}-any`,
      speciesId: 'any',
      label: `捉到 ${target} 条小鱼`,
      emoji: '🌊',
      target,
      progress: 0,
      reward: 35,
    }
  }
  const sp = commonPool[Math.floor(rng() * commonPool.length)]
  const target = sp.hp >= 2.5 ? 1 : sp.hp >= 1.5 ? 2 : 3
  return {
    id: `m-${completedCount}-${sp.id}`,
    speciesId: sp.id,
    label: `捉到 ${target} 只${sp.name}`,
    emoji: sp.emoji,
    target,
    progress: 0,
    reward: target * sp.points + 20,
  }
}
