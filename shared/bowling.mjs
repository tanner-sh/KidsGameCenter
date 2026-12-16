// 纯函数星际保龄球计分与状态引擎（支持 1 档萌芽 5 轮 6 瓶 & 2 档标准 10 轮 10 瓶）

export const CONFIG = {
  1: {
    level: 1,
    name: '萌芽球道',
    frames: 5,
    pins: 6,
    bumpers: true,
    perfectScore: 90,
  },
  2: {
    level: 2,
    name: '标准球道',
    frames: 10,
    pins: 10,
    bumpers: false,
    perfectScore: 300,
  },
}

export const SKINS = ['cyan', 'nebula', 'solar']
export const CONTROLS = ['swipe', 'tap']

export function configFor(level) {
  return level === 2 ? CONFIG[2] : CONFIG[1]
}

export function fullRack(pins) {
  return Array.from({ length: pins }, (_, i) => i)
}

export function createGame(level = 1, opts = {}) {
  const cfg = configFor(level)
  const skin = SKINS.includes(opts.skin) ? opts.skin : 'cyan'
  const control = CONTROLS.includes(opts.control) ? opts.control : 'swipe'
  return {
    version: 1,
    level: cfg.level,
    skin,
    control,
    rolls: [],
    standing: fullRack(cfg.pins),
    strikes: 0,
    spares: 0,
    streak: 0,
    maxStreak: 0,
    done: false,
  }
}

/**
 * 解析扁平投球数组为逐轮计分板。
 * 规则与标准保龄球一致，按 cfg.frames（5 或 10）与 cfg.pins（6 或 10）参数化。
 */
export function scoreBoard(rolls, level = 2) {
  const cfg = configFor(level)
  const maxPins = cfg.pins
  const totalFrames = cfg.frames
  const frames = []
  let idx = 0
  let runningTotal = 0
  let total = 0

  for (let f = 0; f < totalFrames; f++) {
    const isLast = f === totalFrames - 1
    if (!isLast) {
      if (idx >= rolls.length) {
        frames.push({
          index: f,
          rolls: [],
          symbols: ['', ''],
          score: null,
          cumulative: null,
          complete: false,
          isStrike: false,
          isSpare: false,
        })
        continue
      }
      const r1 = rolls[idx]
      if (r1 === maxPins) {
        const bonus1 = rolls[idx + 1]
        const bonus2 = rolls[idx + 2]
        const ready = bonus1 !== undefined && bonus2 !== undefined
        const score = ready ? maxPins + bonus1 + bonus2 : null
        if (score !== null) {
          runningTotal += score
          total = runningTotal
        }
        frames.push({
          index: f,
          rolls: [r1],
          symbols: ['X', ''],
          score,
          cumulative: score !== null ? runningTotal : null,
          complete: true,
          isStrike: true,
          isSpare: false,
        })
        idx += 1
      } else {
        const r2 = rolls[idx + 1]
        if (r2 === undefined) {
          frames.push({
            index: f,
            rolls: [r1],
            symbols: [r1 === 0 ? '-' : String(r1), ''],
            score: null,
            cumulative: null,
            complete: false,
            isStrike: false,
            isSpare: false,
          })
          idx += 1
        } else {
          const spare = r1 + r2 === maxPins
          const bonus1 = rolls[idx + 2]
          const ready = !spare || bonus1 !== undefined
          const score = ready ? r1 + r2 + (spare ? bonus1 : 0) : null
          if (score !== null) {
            runningTotal += score
            total = runningTotal
          }
          frames.push({
            index: f,
            rolls: [r1, r2],
            symbols: [r1 === 0 ? '-' : String(r1), spare ? '/' : r2 === 0 ? '-' : String(r2)],
            score,
            cumulative: score !== null ? runningTotal : null,
            complete: true,
            isStrike: false,
            isSpare: spare,
          })
          idx += 2
        }
      }
    } else {
      // 最后一轮：全中或补中可获得第 3 投
      const r1 = rolls[idx]
      const r2 = rolls[idx + 1]
      const r3 = rolls[idx + 2]
      const fRolls = []
      if (r1 !== undefined) fRolls.push(r1)
      if (r2 !== undefined) fRolls.push(r2)
      if (r3 !== undefined) fRolls.push(r3)

      const s1 = r1 === undefined ? '' : r1 === maxPins ? 'X' : r1 === 0 ? '-' : String(r1)
      let s2 = ''
      if (r2 !== undefined) {
        if (r1 === maxPins) {
          s2 = r2 === maxPins ? 'X' : r2 === 0 ? '-' : String(r2)
        } else if (r1 + r2 === maxPins) {
          s2 = '/'
        } else {
          s2 = r2 === 0 ? '-' : String(r2)
        }
      }
      let s3 = ''
      if (r3 !== undefined) {
        if (r1 === maxPins && r2 !== maxPins && r2 + r3 === maxPins) {
          s3 = '/'
        } else if (r3 === maxPins) {
          s3 = 'X'
        } else {
          s3 = r3 === 0 ? '-' : String(r3)
        }
      }

      const hasBonus = r1 === maxPins || (r1 !== undefined && r2 !== undefined && r1 + r2 === maxPins)
      const complete = hasBonus ? fRolls.length >= 3 : fRolls.length >= 2
      let score = null
      if (complete) {
        score = fRolls.reduce((a, b) => a + b, 0)
        runningTotal += score
        total = runningTotal
      }
      frames.push({
        index: f,
        rolls: fRolls,
        symbols: [s1, s2, s3],
        score,
        cumulative: complete ? runningTotal : null,
        complete,
        isStrike: r1 === maxPins,
        isSpare: r1 !== undefined && r2 !== undefined && r1 !== maxPins && r1 + r2 === maxPins,
      })
    }
  }

  // 若仍有未结算加分的全中/补中，总分按已计入的最高累计分，同时提供 provisional 实时分
  let provisional = total
  if (frames.some((f) => f.rolls.length > 0 && f.cumulative === null)) {
    provisional = runningTotal
    for (const f of frames) {
      if (f.rolls.length > 0 && f.cumulative === null) {
        provisional += f.rolls.reduce((a, b) => a + b, 0)
      }
    }
  }

  const done = frames[totalFrames - 1].complete
  return { frames, total: done ? total : provisional, settledTotal: total, done }
}

/**
 * 返回当前轮次上下文：第几轮、本轮第几投、剩余瓶数、是否已结束。
 */
export function currentTurn(rolls, level = 2) {
  const cfg = configFor(level)
  const board = scoreBoard(rolls, level)
  if (board.done) {
    return {
      frameIndex: cfg.frames - 1,
      rollInFrame: board.frames[cfg.frames - 1].rolls.length,
      pinsRemaining: 0,
      done: true,
    }
  }
  const active = board.frames.find((f) => !f.complete)
  const isLast = active.index === cfg.frames - 1
  const r = active.rolls
  let pinsRemaining = cfg.pins
  if (!isLast) {
    if (r.length === 1) pinsRemaining = cfg.pins - r[0]
  } else {
    if (r.length === 1) {
      pinsRemaining = r[0] === cfg.pins ? cfg.pins : cfg.pins - r[0]
    } else if (r.length === 2) {
      if (r[0] === cfg.pins) {
        pinsRemaining = r[1] === cfg.pins ? cfg.pins : cfg.pins - r[1]
      } else {
        // r0 + r1 === cfg.pins (spare), 第 3 投满瓶
        pinsRemaining = cfg.pins
      }
    }
  }
  return {
    frameIndex: active.index,
    rollInFrame: r.length,
    pinsRemaining,
    done: false,
  }
}

/**
 * 提交一次投球结果（被击倒的球瓶 ID 列表或击倒数量），返回新状态与本投事件。
 */
export function applyRoll(state, knockedInput) {
  if (state.done) {
    return { state, event: 'done', knocked: 0, needReset: false, board: scoreBoard(state.rolls, state.level) }
  }
  const cfg = configFor(state.level)
  const standingSet = new Set(state.standing)
  let remaining = []
  let knocked = 0

  if (Array.isArray(knockedInput)) {
    const hitSet = new Set()
    for (const id of knockedInput) {
      if (standingSet.has(id)) hitSet.add(id)
    }
    knocked = hitSet.size
    remaining = state.standing.filter((id) => !hitSet.has(id))
  } else {
    knocked = Math.max(0, Math.min(state.standing.length, Math.floor(Number(knockedInput) || 0)))
    remaining = state.standing.slice(knocked)
  }

  const beforeTurn = currentTurn(state.rolls, state.level)
  const nextRolls = [...state.rolls, knocked]
  const board = scoreBoard(nextRolls, state.level)
  const afterTurn = currentTurn(nextRolls, state.level)

  const wasFreshRack = state.standing.length === cfg.pins
  const clearedAll = remaining.length === 0
  let event = 'open'
  if (knocked === 0) {
    event = 'gutter'
  } else if (wasFreshRack && clearedAll) {
    event = 'strike'
  } else if (!wasFreshRack && clearedAll) {
    event = 'spare'
  }

  const strikes = state.strikes + (event === 'strike' ? 1 : 0)
  const spares = state.spares + (event === 'spare' ? 1 : 0)
  const streak = event === 'strike' ? state.streak + 1 : 0
  const maxStreak = Math.max(state.maxStreak, streak)

  const frameChanged = afterTurn.frameIndex !== beforeTurn.frameIndex
  const needReset = !board.done && (frameChanged || afterTurn.pinsRemaining === cfg.pins)
  const nextStanding = board.done ? [] : needReset ? fullRack(cfg.pins) : remaining

  const nextState = {
    ...state,
    rolls: nextRolls,
    standing: nextStanding,
    strikes,
    spares,
    streak,
    maxStreak,
    done: board.done,
  }

  return {
    state: nextState,
    event,
    knocked,
    needReset,
    frameChanged,
    board,
  }
}

export function serialize(state) {
  return JSON.stringify(state)
}

export function deserialize(raw) {
  if (!raw || typeof raw !== 'string') return null
  try {
    const obj = JSON.parse(raw)
    if (!obj || obj.version !== 1) return null
    if (obj.level !== 1 && obj.level !== 2) return null
    const cfg = configFor(obj.level)
    if (!Array.isArray(obj.rolls) || !obj.rolls.every((n) => Number.isInteger(n) && n >= 0 && n <= cfg.pins)) {
      return null
    }
    if (!Array.isArray(obj.standing)) return null
    const validStanding = obj.standing.filter((id) => Number.isInteger(id) && id >= 0 && id < cfg.pins)
    const board = scoreBoard(obj.rolls, obj.level)
    const turn = currentTurn(obj.rolls, obj.level)
    const standing = board.done
      ? []
      : validStanding.length === turn.pinsRemaining
        ? validStanding
        : fullRack(cfg.pins).slice(0, turn.pinsRemaining)
    return {
      version: 1,
      level: obj.level,
      skin: SKINS.includes(obj.skin) ? obj.skin : 'cyan',
      control: CONTROLS.includes(obj.control) ? obj.control : 'swipe',
      rolls: obj.rolls,
      standing,
      strikes: Number.isInteger(obj.strikes) && obj.strikes >= 0 ? obj.strikes : 0,
      spares: Number.isInteger(obj.spares) && obj.spares >= 0 ? obj.spares : 0,
      streak: Number.isInteger(obj.streak) && obj.streak >= 0 ? obj.streak : 0,
      maxStreak: Number.isInteger(obj.maxStreak) && obj.maxStreak >= 0 ? obj.maxStreak : 0,
      done: board.done,
    }
  } catch {
    return null
  }
}
