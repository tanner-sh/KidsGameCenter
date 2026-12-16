// 太空飞行棋规则引擎：纯函数、可序列化、可注入随机种子。
// 浏览器单机、同屏、联机服务端共用同一份规则。
//
// 位置编码（每架飞机，相对于自己的颜色）：
//   -1        停机坪（未起飞）
//   0..51     外圈，0 为起飞点，51 为绕圈结束、转入回家跑道前的最后一格
//   52..56    回家跑道（5 格）
//   57        终点（已到家）
export const HANGAR = -1
export const GOAL = 57
export const RING = 52
export const LANE = 52
export const COLORS = ['red', 'yellow', 'blue', 'green']
export const SHIPS = ['rocket', 'ufo', 'whale', 'comet', 'saturn']
export const THEMES = ['cosmos', 'candy', 'sunset', 'aurora']
export const FLIGHT_FROM = 16
export const FLIGHT_TO = 28
export const MYSTERY_TILES = [10, 23, 36, 49] // 4 个神秘太空奇遇盲盒
export const STAR_TILES = [11, 24, 37, 50] // 4 个能量星补给格
export const BOOST_COST = 3

// 各难度：1 = 小星星（3–5 岁），2 = 大机长（6 岁以上）
export const LEVELS = {
  1: { planes: 2, takeoff: [1, 2, 3, 4, 5, 6], bounce: false, stack: false, triple: false },
  2: { planes: 4, takeoff: [6], bounce: true, stack: true, triple: true },
}

export function mulberry32(a) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// 状态内保存随机数状态，保证可重放、可存档
function nextRandom(s) {
  s.seed = (s.seed + 0x6d2b79f5) | 0
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const clean = (s, n) =>
  String(s ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .slice(0, n)

/**
 * @param {{level?:number,size?:number, mode?:'race'|'coop', theme?:string, seed?:number,
 *   players:{name?:string, avatar?:string, ship?:string, ai?:number, color?:number}[]}} o
 */
export function create(o) {
  const level = LEVELS[o.level] ? o.level : 1
  const cfg = LEVELS[level]
  const size = [1, 2, 4].includes(o.size) ? o.size : cfg.planes
  const list = o.players.slice(0, 4)
  if (list.length < 1) throw Error('至少需要一名玩家')
  // 两人对局放在对角，三四人依次入座
  const seats = list.length === 2 ? [0, 2] : [0, 1, 2, 3]
  const used = new Set()
  const players = list.map((p, i) => {
    let color =
      Number.isInteger(p.color) && p.color >= 0 && p.color < 4 && !used.has(p.color) ? p.color : seats[i]
    if (used.has(color)) color = [0, 1, 2, 3].find((c) => !used.has(c))
    used.add(color)
    return {
      color,
      name: clean(p.name, 12) || '小飞侠',
      avatar: clean(p.avatar, 12) || 'fox',
      ship: SHIPS.includes(p.ship) ? p.ship : SHIPS[i % SHIPS.length],
      ai: [0, 1, 2, 3].includes(p.ai) ? p.ai : 0,
      pos: Array.from({ length: size }, () => HANGAR),
      shield: Array.from({ length: size }, () => false),
      stars: 0,
      boost: false,
      rank: 0,
      stuck: 0,
    }
  })
  return {
    version: 1,
    size,
    rolls: 0,
    energy: 0,
    level,
    mode: o.mode === 'coop' ? 'coop' : 'race',
    theme: THEMES.includes(o.theme) ? o.theme : 'cosmos',
    seed: Number.isInteger(o.seed) ? o.seed : Math.floor(Math.random() * 2 ** 31),
    players,
    turn: 0,
    roll: 0,
    sixes: 0,
    phase: 'roll', // roll 等待掷骰 | move 等待选飞机 | done
    finished: 0,
    captures: 0,
    moves: 0,
    result: null,
  }
}

export const clone = (s) => JSON.parse(JSON.stringify(s))
export const config = (s) => LEVELS[s.level]

// 外圈相对位置 -> 绝对格（0..51）
export const absolute = (color, pos) => (13 * color + pos) % RING
export const isSafe = (abs) => abs % 13 === 0
export const isMystery = (abs) => MYSTERY_TILES.includes(abs)
export const isStarTile = (abs) => STAR_TILES.includes(abs)

// 一次落点后的跳格 / 飞跃：返回 [最终位置, 事件]
function landing(pos) {
  if (pos === FLIGHT_FROM) return [FLIGHT_TO, 'fly']
  if (pos >= 4 && pos <= 44 && pos % 4 === 0) return [pos + 4, 'jump']
  return [pos, null]
}

// 不考虑落点效果，单纯前进 n 格得到的位置；越界处理由难度决定
export function advance(level, pos, n) {
  if (pos === HANGAR) return 0
  let to = pos + n
  if (to > GOAL) to = LEVELS[level].bounce ? 2 * GOAL - to : GOAL
  return to
}

// Preview uses the same movement rules without drawing the next mystery card.
export function route(level, from, n, color, shield = false) {
  const to = shield && from + n > GOAL ? GOAL : advance(level, from, n)
  const path = [from]
  if (from === HANGAR) path.push(0)
  else {
    const end = Math.min(GOAL, from + n)
    for (let i = from + 1; i <= end; i++) path.push(i)
    for (let i = end - 1; i >= to; i--) path.push(i)
  }
  const [target, kind] = landing(to)
  if (kind) path.push(target)
  if (kind === 'fly') path.push(landing(target)[0])
  const final = path.at(-1)
  return { path, final, mystery: final < RING && isMystery(absolute(color, final)) }
}
const home = (p) => p.pos.every((x) => x === GOAL)
export function support(s, to, kind = 'boost') {
  const me = s.players[s.turn],
    friend = s.players[to]
  if (s.mode !== 'coop' || s.phase !== 'roll' || !friend || friend === me || home(friend) || !s.energy)
    throw Error('暂时不能助力')
  if (kind === 'shield') {
    if (s.level !== 2 || friend.landingShield) throw Error('无需护盾')
    friend.landingShield = true
  } else {
    if (kind !== 'boost' || friend.boost) throw Error('无需推进')
    friend.boost = true
  }
  s.energy--
  me.helps = (me.helps || 0) + 1
  friend.from = s.turn
  return [{ t: 'support', p: s.turn, to, kind }]
}
export function legalMoves(s) {
  if (s.phase !== 'move') return []
  const p = s.players[s.turn],
    cfg = LEVELS[s.level],
    out = []
  p.pos.forEach((pos, i) => {
    if (pos === GOAL) return
    if (pos === HANGAR) {
      if (cfg.takeoff.includes(s.roll)) out.push(i)
      return
    }
    out.push(i)
  })
  return out
}

// 同格同色飞机互相保护（高难度）
function protectedAt(s, owner, abs) {
  if (!LEVELS[s.level].stack) return false
  let n = 0
  for (const pos of owner.pos) if (pos >= 0 && pos < RING && absolute(owner.color, pos) === abs) n++
  return n >= 2
}

function finishCheck(s, ev) {
  if (s.mode === 'coop') {
    if (s.players.every((p) => p.pos.every((x) => x === GOAL))) {
      s.phase = 'done'
      s.result = { coop: true, order: s.players.map((_, i) => i) }
      ev.push({ t: 'win', coop: true })
    }
    return
  }
  s.players.forEach((p, i) => {
    if (!p.rank && p.pos.every((x) => x === GOAL)) {
      p.rank = ++s.finished
      ev.push({ t: 'rank', p: i, rank: p.rank })
    }
  })
  const left = s.players.filter((p) => !p.rank)
  if (left.length <= (s.players.length > 1 ? 1 : 0)) {
    for (const p of left) p.rank = ++s.finished
    s.phase = 'done'
    s.result = {
      order: s.players
        .map((p, i) => [p.rank, i])
        .sort((a, b) => a[0] - b[0])
        .map((x) => x[1]),
    }
    ev.push({ t: 'win', p: s.result.order[0] })
  }
}

// Older co-op saves may still point at a seat that just reached its last goal.
export function resumeTurn(s) {
  if (s.phase === 'done' || !home(s.players[s.turn])) return
  finishCheck(s, [])
  if (s.phase !== 'done') nextTurn(s, [], false)
}
function nextTurn(s, ev, again) {
  s.roll = 0
  s.phase = 'roll'
  if (again && !home(s.players[s.turn])) {
    ev.push({ t: 'again', p: s.turn })
    return
  }
  s.sixes = 0
  const n = s.players.length
  for (let k = 1; k <= n; k++) {
    const j = (s.turn + k) % n
    if (!home(s.players[j]) && !s.players[j].rank) {
      s.turn = j
      return
    }
  }
}

// 消耗 3 颗能量星开启「超级推进」：下一次掷骰必出 4–6
export function useBoost(s) {
  if (s.phase !== 'roll') throw Error('只能在掷骰前开启超级推进')
  const p = s.players[s.turn]
  if ((p.stars || 0) < BOOST_COST) throw Error('能量星还不够哦')
  if (p.boost) throw Error('已经开启超级推进啦')
  p.stars -= BOOST_COST
  p.boost = true
  return [{ t: 'boostReady', p: s.turn }]
}

export function rollDice(s, forced) {
  if (s.phase !== 'roll') throw Error('现在不能掷骰子')
  const ev = [],
    p = s.players[s.turn],
    cfg = LEVELS[s.level]
  const superRoll = !!p.boost
  p.boost = false
  delete p.from
  let n = forced ?? (superRoll ? 4 + Math.floor(nextRandom(s) * 3) : 1 + Math.floor(nextRandom(s) * 6))
  // 保底：连续三次动不了，下一次必出能起飞的点数
  if (forced === undefined && p.stuck >= 3 && p.pos.every((x) => x === HANGAR || x === GOAL)) {
    n = cfg.takeoff[cfg.takeoff.length - 1]
  }
  s.rolls = (s.rolls || 0) + 1
  s.roll = n
  ev.push({ t: 'roll', p: s.turn, n, super: superRoll })
  if (n === 6) s.sixes++
  if (cfg.triple && s.sixes >= 3) {
    ev.push({ t: 'triple', p: s.turn })
    nextTurn(s, ev, false)
    return ev
  }
  s.phase = 'move'
  const moves = legalMoves(s)
  if (!moves.length) {
    p.stuck++
    ev.push({ t: 'pass', p: s.turn })
    nextTurn(s, ev, false)
  } else p.stuck = 0
  return ev
}

export function move(s, i) {
  if (s.phase !== 'move') throw Error('现在不能走棋')
  if (!legalMoves(s).includes(i)) throw Error('这架飞机不能走')
  const ev = [],
    me = s.turn,
    p = s.players[me],
    cfg = LEVELS[s.level]
  p.shield ??= Array.from({ length: p.pos.length }, () => false)
  p.stars ??= 0
  const from = p.pos[i]
  let again = s.roll === 6
  s.moves++
  if (from === HANGAR) {
    p.pos[i] = 0
    p.stars = Math.min(9, p.stars + 1)
    ev.push({ t: 'takeoff', p: me, i })
  } else {
    const protectedLanding = p.landingShield && from + s.roll > GOAL
    if (protectedLanding) p.landingShield = false
    let to = protectedLanding ? GOAL : advance(s.level, from, s.roll)
    ev.push({
      t: 'step',
      p: me,
      i,
      from,
      to,
      bounce: !protectedLanding && from + s.roll > GOAL && cfg.bounce,
    })
    p.pos[i] = to
    if (to < RING) {
      const [final, kind] = landing(to)
      if (kind) {
        ev.push({ t: kind, p: me, i, from: to, to: final })
        p.pos[i] = final
        // 飞跃落点若恰好又是同色格，再跳一次
        if (kind === 'fly') {
          const [again2, k2] = landing(final)
          if (k2 === 'jump') {
            ev.push({ t: 'jump', p: me, i, from: final, to: again2 })
            p.pos[i] = again2
          }
        }
      }
    }
  }

  // 能量星补给格 & 神秘太空奇遇盲盒
  if (p.pos[i] >= 0 && p.pos[i] < RING) {
    const absNow = absolute(p.color, p.pos[i])
    if (isStarTile(absNow)) {
      p.stars = Math.min(9, p.stars + 1)
      ev.push({ t: 'star', p: me, i, amount: 1 })
    } else if (isMystery(absNow)) {
      const pick = Math.floor(nextRandom(s) * 4)
      if (pick === 0) {
        // 火箭喷射 +3
        const prevPos = p.pos[i]
        const nextPos = Math.min(GOAL, prevPos + 3)
        p.pos[i] = nextPos
        ev.push({ t: 'mystery', kind: 'rocket', p: me, i, from: prevPos, to: nextPos })
      } else if (pick === 1) {
        // 能量护盾
        p.shield[i] = true
        ev.push({ t: 'mystery', kind: 'shield', p: me, i })
      } else if (pick === 2) {
        // 幸运星雨 +2 星 + 再掷一次
        p.stars = Math.min(9, p.stars + 2)
        again = true
        ev.push({ t: 'mystery', kind: 'stars', p: me, i })
      } else {
        // UFO 顺风车 +5
        const prevPos = p.pos[i]
        const nextPos = Math.min(GOAL, prevPos + 5)
        p.pos[i] = nextPos
        ev.push({ t: 'mystery', kind: 'warp', p: me, i, from: prevPos, to: nextPos })
      }
    }
  }

  const pos = p.pos[i]
  if (pos === GOAL) {
    p.stars = Math.min(9, p.stars + 2)
    p.shield[i] = false
    ev.push({ t: 'goal', p: me, i })
    again = true
  } else if (pos >= 0 && pos < RING) {
    const abs = absolute(p.color, pos)
    if (s.mode === 'coop') {
      // 亲子合作：落到队友格触发「太空击掌」，双方各得 1 颗能量星且你再前进 2 格
      const ally = s.players.findIndex(
        (q, qi) => qi !== me && q.pos.some((x) => x >= 0 && x < RING && absolute(q.color, x) === abs),
      )
      if (ally !== -1) {
        p.stars = Math.min(9, p.stars + 1)
        s.players[ally].stars = Math.min(9, (s.players[ally].stars || 0) + 1)
        const prevPos = p.pos[i]
        const nextPos = Math.min(GOAL, prevPos + 2)
        p.pos[i] = nextPos
        ev.push({ t: 'highfive', p: me, i, ally, from: prevPos, to: nextPos })
        if (nextPos === GOAL) {
          ev.push({ t: 'goal', p: me, i })
          again = true
        }
      }
    } else if (!isSafe(abs)) {
      // 竞速模式撞机：落点不是安全格时，对手飞机回停机坪（有能量护盾则抵消！）
      const victims = []
      s.players.forEach((q, qi) => {
        if (qi === me) return
        q.pos.forEach((x, k) => {
          if (x >= 0 && x < RING && absolute(q.color, x) === abs) victims.push([qi, k])
        })
      })
      if (victims.length) {
        const blocked = victims.some(([qi]) => protectedAt(s, s.players[qi], abs))
        if (blocked) {
          if (p.shield[i]) {
            p.shield[i] = false
            ev.push({ t: 'shieldBlock', p: me, i })
          } else {
            p.pos[i] = HANGAR
            ev.push({ t: 'bounced', p: me, i })
          }
        } else {
          for (const [qi, k] of victims) {
            const v = s.players[qi]
            v.shield ??= Array.from({ length: v.pos.length }, () => false)
            if (v.shield[k]) {
              v.shield[k] = false
              ev.push({ t: 'shieldBlock', p: me, victim: qi, k })
            } else {
              v.pos[k] = HANGAR
              ev.push({ t: 'capture', p: me, i, victim: qi, k, at: abs })
              s.captures++
            }
          }
        }
      }
    }
  }
  if (s.mode === 'coop') {
    if (!s.linked && s.players.every((q) => q.pos.some((x) => x !== HANGAR))) {
      s.linked = true
      s.energy = s.players.length
      ev.push({ t: 'linked' })
    }
    if (ev.some((e) => e.t === 'star' || e.t === 'highfive')) s.energy = Math.min(4, (s.energy || 0) + 1)
    if (home(p)) {
      const to = s.players.findIndex((q) => !home(q))
      if (to !== -1) {
        const q = s.players[to]
        q.stars = Math.min(9, (q.stars || 0) + p.stars)
        p.stars = 0
        q.boost = true
        q.from = me
        p.helps = (p.helps || 0) + 1
        ev.push({ t: 'support', p: me, to, kind: 'boost' })
      }
    }
  }
  finishCheck(s, ev)
  if (s.phase !== 'done') nextTurn(s, ev, again)
  return ev
}

export const progress = (s, pi) => s.players[pi].pos.reduce((a, x) => a + Math.max(0, x + 1), 0)

// 电脑决策：ai 1 = 笨笨（多半随机），2 = 普通，3 = 聪明
export function aiPick(s, rnd = Math.random) {
  const moves = legalMoves(s)
  if (moves.length < 2) return moves[0]
  const level = s.players[s.turn].ai || 2
  if (rnd() < [0, 0.7, 0.25, 0][level]) return moves[Math.floor(rnd() * moves.length)]
  let best = moves[0],
    top = -Infinity
  for (const i of moves) {
    const trial = clone(s)
    const before = trial.players[trial.turn].pos[i]
    const me = trial.turn
    const ev = move(trial, i)
    let score = trial.players[me].pos[i] - before + rnd() * 0.5
    for (const e of ev) {
      if (e.t === 'goal') score += 40
      if (e.t === 'capture') score += 30
      if (e.t === 'highfive') score += 18
      if (e.t === 'mystery') score += 14
      if (e.t === 'star') score += 6
      if (e.t === 'bounced') score -= 30
      if (e.t === 'takeoff') score += 12
      if (e.t === 'jump' || e.t === 'fly') score += 4
    }
    if (trial.players[me].pos[i] === 0) score += 1
    // 避免停在对手身后六格以内的危险处
    const pos = trial.players[me].pos[i]
    if (s.mode === 'race' && pos >= 0 && pos < RING && !isSafe(absolute(trial.players[me].color, pos))) {
      const abs = absolute(trial.players[me].color, pos)
      for (const [qi, q] of trial.players.entries())
        if (qi !== me)
          for (const x of q.pos)
            if (x >= 0 && x < RING) {
              const d = (abs - absolute(q.color, x) + RING) % RING
              if (d >= 1 && d <= 6) score -= 3
            }
    }
    if (score > top) ((top = score), (best = i))
  }
  return best
}

// 服务端 / 本地共用：自动完成一步（电脑或托管）
export function autoStep(s, rnd = Math.random) {
  if (s.phase === 'roll') {
    const p = s.players[s.turn]
    if (s.mode === 'coop' && s.energy) {
      const ally = s.players.findIndex((q) => q !== p && !q.boost && !home(q))
      if (ally >= 0) return support(s, ally)
    }
    if ((p.stars || 0) >= BOOST_COST && !p.boost && (p.ai || 1) >= 2 && rnd() < 0.6) {
      useBoost(s)
    }
    return rollDice(s)
  }
  if (s.phase === 'move') return move(s, aiPick(s, rnd))
  return []
}

// 校验从存档 / 网络收到的状态，避免异常数据让界面崩溃
export function valid(s) {
  try {
    if (!s || s.version !== 1 || !LEVELS[s.level]) return false
    const n = s.size ?? LEVELS[s.level].planes
    if (![1, 2, 4].includes(n)) return false
    if (!Array.isArray(s.players) || s.players.length < 1 || s.players.length > 4) return false
    if (!(s.turn >= 0 && s.turn < s.players.length)) return false
    if (!['roll', 'move', 'done'].includes(s.phase)) return false
    return s.players.every(
      (p) =>
        Array.isArray(p.pos) &&
        p.pos.length === n &&
        p.pos.every((x) => Number.isInteger(x) && x >= -1 && x <= GOAL) &&
        COLORS[p.color],
    )
  } catch {
    return false
  }
}

// ---------- 棋盘几何（14×14 方格，外圈在周边，四条回家跑道通向中心） ----------
export function ringCell(abs) {
  const k = ((abs % RING) + RING) % RING
  if (k < 7) return [7 + k, 0]
  if (k < 20) return [13, k - 6]
  if (k < 33) return [13 - (k - 19), 13]
  if (k < 46) return [0, 13 - (k - 32)]
  return [k - 45, 0]
}
const rot = (c, [x, y]) => {
  for (let i = 0; i < c; i++) [x, y] = [13 - y, x]
  return [x, y]
}
// 每架飞机在棋盘上的格子坐标（浮点，单位为格）
export function cellOf(color, pos, slot = 0) {
  if (pos === HANGAR) {
    const [x, y] = rot(color, [2 + (slot % 2) * 1.5, 2 + Math.floor(slot / 2) * 1.5])
    return [x, y]
  }
  if (pos < RING) return ringCell(absolute(color, pos))
  if (pos < GOAL) return rot(color, [6, pos - RING + 1])
  return rot(color, [6, 6])
}
export const laneCells = (color) => Array.from({ length: 5 }, (_, i) => rot(color, [6, i + 1]))
export const goalCell = (color) => rot(color, [6, 6])
export const homeSpots = (color, n) => Array.from({ length: n }, (_, i) => cellOf(color, HANGAR, i))
