import { clamp, courseFor, trackIds, type TrackId } from './track.ts'

import { powerState, validPower, advanceFestival, advanceDraft, altitude } from './festival.ts'
import { startTrace, validTrace } from './timeTrial.ts'

export type Driver = 0 | 1 | 2
export const drivers = ['松鼠', '白兔', '刺猬'] as const
export const items = ['纸风车', '叶伞', '水花球', '蜻蜓翼', '星星磁铁', '泡泡汽水'] as const
export type Item = (typeof items)[number]
export type Controls = {
  steer: number
  gas: number
  brake: number
  drift: boolean
  use: boolean
  tap?: boolean
}
export const cruise = { steer: 0, gas: 1, brake: 0, drift: false, use: false }
export type Options = {
  race: boolean
  level: number
  assist: boolean
  splash: boolean
  track?: TrackId
  sprint?: boolean
  trial?: boolean
}
export const hz = 60
export const readyTicks = 27
export const linkTicks = (level: number) => (level === 1 ? 54 : 39)
const dt = 1 / hz
export const speedLimit = (level: number) => (level === 1 ? 16 : 21)
function car(id: number, driver: Driver, racing: boolean) {
  return {
    id,
    driver,
    s: racing ? (id === 0 ? -6 : id <= 2 ? -1 : -11) : 0,
    x: racing ? [0, -1.8, 1.8, -3, 0, 3][id] : 0,
    speed: 0,
    steer: 0,
    angle: 0,
    slip: 0,
    stuck: 0,
    recovery: 0,
    contact: 0,
    bump: 0,
    lap: 0,
    check: 0,
    finish: 0,
    gateMask: 0,
    chainMask: 0,
    bellCount: 0,
    chains: 0,
    best: 0,
    triple: false,
    drift: 0,
    charge: 0,
    link: 0,
    dash: 0,
    wind: 0,
    fan: 0,
    wing: 0,
    shield: 0,
    item: null as Item | null,
    pickups: 0,
    held: 0,
    slow: 0,
    immune: 0,
    warning: 0,
    targetX: 0,
    ...powerState(),
  }
}
export type Car = ReturnType<typeof car>
function lapNotes() {
  return { release: -1, firstTurn: -1, supply: false, early: 0, missLeft: 0, passed: -1, passGate: -1 }
}
export function newRace(opts: Options, driver: Driver, seed: number) {
  const count = opts.race ? (opts.level === 1 ? 4 : 6) : 1
  return {
    version: 3,
    trace: opts.trial ? startTrace() : null,
    track: opts.track ?? 'valley',
    race: opts.race,
    level: opts.level,
    assist: opts.assist,
    splash: opts.splash,
    sprint: !!opts.sprint,
    notes: lapNotes(),
    ticks: 0,
    seed: seed >>> 0,
    // Each grid has a fixed pace drawn once, independent of the player's position.
    pace: (Math.imul(seed, 2246822519) >>> 0) / 4294967296,
    laps: opts.race && !opts.sprint ? (opts.level === 1 ? 2 : 3) : 1,
    cars: Array.from({ length: count }, (_, i) => car(i, ((driver + i) % 3) as Driver, opts.race)),
  }
}
export type Race = ReturnType<typeof newRace>
export type Cue =
  | 'star'
  | 'draft'
  | 'lift'
  | 'trick'
  | 'land'
  | 'constellation'
  | 'charge'
  | 'release'
  | 'bell'
  | 'chain'
  | 'miss'
  | 'pickup'
  | 'use'
  | 'empty'
  | 'swap'
  | 'warn'
  | 'hit'
  | 'block'
  | 'dodge'
  | 'bump'
  | 'rescue'
  | 'lap'
  | 'finish'
  | 'save'
export function cancelDrift(c: Car) {
  c.charge = c.drift = 0
}
export const boost = (c: Car) =>
  c.wing ? 1.22 : c.fan ? 1.2 : c.wind ? 1.18 : c.soda ? 1.16 : c.burst ? 1.13 : c.dash ? 1.1 : 1
const bits = (n: number) => (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1)
export function place(r: Race, c = r.cars[0]) {
  return (
    1 +
    r.cars.filter(
      (b) =>
        b !== c &&
        (b.finish
          ? !c.finish || b.finish < c.finish
          : !c.finish &&
            (b.lap > c.lap ||
              (b.lap === c.lap && (b.check > c.check || (b.check === c.check && b.s > c.s))))),
    ).length
  )
}
function random(r: Race) {
  r.seed = (Math.imul(1664525, r.seed) + 1013904223) >>> 0
  return r.seed / 4294967296
}
function pickup(r: Race, c: Car) {
  if (c.item && (r.version < 3 || !r.race || c.reserve)) return
  const behind = r.cars.some((v) => v.s - c.s >= 20)
  const draw = !c.pickups || !r.race ? 0 : random(r) * 100
  let item: Item =
    draw < 40
      ? '纸风车'
      : draw < (behind ? 50 : 75)
        ? '叶伞'
        : draw < (behind ? 70 : 100)
          ? '水花球'
          : '蜻蜓翼'
  if (r.version >= 3 && r.race && c.pickups) {
    if (draw >= 20 && draw < 40) item = '星星磁铁'
    else if (draw >= 75 && draw < 90) item = '泡泡汽水'
    else if (draw >= 90) item = '蜻蜓翼'
  }
  if (!r.splash && (item === '叶伞' || item === '水花球')) item = '纸风车'
  if (c.item) c.reserve = item
  else {
    c.item = item
    c.held = 0
  }
  c.pickups++
}
export function target(r: Race, c: Car) {
  return r.cars
    .filter(
      (b) =>
        !b.finish && b.s > c.s && b.s - c.s <= 24 && Math.abs(b.x - c.x) < 2 && !b.warning && !b.immune,
    )
    .sort((a, b) => a.s - b.s)[0]
}
function useItem(r: Race, c: Car, cues: Cue[]) {
  switch (c.item) {
    case '星星磁铁':
      c.magnet = 600
      break
    case '泡泡汽水':
      c.soda = 180
      c.slow = 0
      break
    case '纸风车':
      c.fan = 84
      break
    case '蜻蜓翼':
      c.wing = 120
      break
    case '叶伞':
      c.shield = 240
      break
    case '水花球': {
      const victim = target(r, c)
      if (!victim) {
        if (c.reserve && c.reserve !== '水花球') {
          c.item = c.reserve
          c.reserve = '水花球'
          c.held = 0
          if (!c.id) cues.push('swap')
        } else if (!c.id) cues.push('empty')
        return
      }
      victim.warning = 48
      victim.targetX = victim.x
      if (!victim.id) cues.push('warn')
      break
    }
    default:
      return
  }
  c.item = c.reserve
  c.reserve = null
  if (r.version >= 3) c.held = 0
  if (!c.id) cues.push('use')
}
export function setSplash(r: Race, allowed: boolean) {
  r.splash = allowed
  if (!allowed)
    for (const c of r.cars) {
      if (c.item === '水花球' || c.item === '叶伞') c.item = '纸风车'
      if (c.reserve === '水花球' || c.reserve === '叶伞') c.reserve = '纸风车'
      c.warning = c.slow = c.shield = c.immune = 0
    }
}
// Only the next full-width line may advance the lap. Gate hits use a separate, narrower band.
export function advanceChecks(r: Race, c: Car, previous: number, cues: Cue[]) {
  const { checks, gates, length } = courseFor(r)
  const line = checks[c.check] + c.lap * length
  if (c.finish || previous >= line || c.s < line) return
  const emit = (e: Cue) => {
    if (!c.id) cues.push(e)
  }
  const n = c.check++
  if (n === 4) {
    c.check = 0
    if (++c.lap === r.laps) {
      c.finish = r.ticks + (line - previous) / (c.s - previous)
      c.s = line
      c.speed = 0
      emit('finish')
      return
    }
    c.gateMask = c.chainMask = 0
    if (!c.id) r.notes = lapNotes()
    emit('lap')
  } else if (n === 1 || (n === 2 && c.x >= 0 && r.race)) {
    if (!c.item || (r.version >= 3 && r.race && !c.reserve)) {
      pickup(r, c)
      if (!c.id && n === 2) r.notes.supply = true
      emit('pickup')
    }
  } else {
    const i = n === 0 ? 0 : n - 1,
      gate = gates[i]
    if (!c.id && r.notes.release >= 0 && !c.link && c.s - r.notes.release < 50) r.notes.early |= 1 << i
    if (gate.bands.some((b) => Math.abs(c.x - b.x) < b.half)) {
      c.wind = c.link ? 96 : 48
      c.gateMask |= 1 << i
      c.bellCount++
      if (c.gateMask === 7) c.triple = true
      if (c.link) {
        c.chainMask |= 1 << i
        c.chains++
        c.best = Math.max(c.best, bits(c.chainMask))
        emit('chain')
      } else emit('bell')
    } else {
      if (!c.id && c.x < gate.x) r.notes.missLeft |= 1 << i
      emit('miss')
    }
    c.link = 0
  }
  emit('save')
}

function computer(r: Race, c: Car): Controls {
  const { wrap, curvature, gates } = courseFor(r)
  if (r.version !== 1) return planDrive(r, c)

  const d = wrap(c.s),
    hard = r.level === 2
  const curve = curvature(c.s + 5)
  const next = gates.find((g) => g.s > d && g.s - d < 42)
  const mood = (c.id + c.lap) % 4
  let lane = 2.6 * Math.sin(c.s * 0.045 + c.id * 4) + (c.driver === 1 ? Math.sign(curve) * 1.15 : 0)
  if (next) {
    lane = next.x
    if (next === gates[1] && ((!c.item && mood === 1) || (!hard && mood === 3))) lane = 2.8
    if (!hard && mood === 2) lane = 3.9
  }
  const front = r.cars.find((b) => !b.finish && b.s > c.s && b.s - c.s < 7 && Math.abs(b.x - c.x) < 1.85)
  if (front && (!next || next.s - d > 10)) lane = front.x > 0 ? front.x - 2.6 : front.x + 2.6
  if (c.warning && hard && !c.shield && c.item !== '叶伞') lane = c.targetX >= 0 ? -3 : 3
  const delta = clamp(lane - c.x, -4, 4)
  const steer = clamp(delta * 0.25 + curve * 15, -1, 1)
  const drift = hard && !!next && next.s - d > 6 && next.s - d < 37 && mood !== 3
  const use =
    c.item === '水花球'
      ? !!target(r, c)
      : c.item === '叶伞'
        ? !!c.warning || c.held > (c.driver === 2 ? 550 : 300)
        : c.held > 55 + c.id * 15 && !c.wind && !c.dash
  const pace = (hard ? 0.994 : 0.992) - 0.012 * mood
  return { steer, drift, use, gas: pace - (hard ? 0.8 : 2.05) * Math.abs(curve), brake: 0 }
}
// A driver chooses a lane far enough ahead to steer through the turn. All
// steering, acceleration and item effects still go through the player's physics.
function planDrive(r: Race, c: Car): Controls {
  const track = courseFor(r)
  const d = track.wrap(c.s),
    curve = track.curvature(c.s + 3)
  const hard = r.level === 2
  const lead = hard && c.id === 1
  const mood = (c.id + c.lap) % 4
  const gate = track.gates.find((g) => g.s > d && g.s - d < 48)
  const left = gate ? gate.s - d : Infinity
  const wantsGift = gate === track.gates[1] && !c.item && !lead && mood === 1
  const side = c.id % 2 ? 1 : -1
  let lane =
    (c.driver === 1 ? Math.sign(curve) * 1.25 : 0) +
    Math.sin(c.s * 0.033 + c.id * 2) * (lead ? 0.35 : 1.9)
  if (gate) {
    lane = gate.bands.length > 1 ? side * 2.6 : gate.x
    if (wantsGift || (!hard && mood === 3 && gate === track.gates[1])) lane = 3.1
    if (!hard && mood === 2 && gate !== track.gates[1]) lane = 4.2 * side
  }
  const front = r.cars
    .filter(
      (b) =>
        !b.finish && b.s > c.s && b.s - c.s < (hard ? 9 : 12) && Math.abs(b.x - c.x) < (hard ? 2 : 2.6),
    )
    .sort((a, b) => a.s - b.s)[0]
  if (front && left > 16) {
    const passSide = front.x > 0 ? -1 : 1
    lane = front.x + passSide * (hard ? 2.7 : 3.4)
  }
  if (c.warning && hard && !c.shield && c.item !== '叶伞') lane = c.targetX >= 0 ? -3 : 3
  let steer = curve * (hard ? 16 : 14) + clamp(lane - c.x, -4, 4) * 0.19
  const drift = hard && !wantsGift && !!gate && left > 4 && left < 21 && (lead || mood !== 3)
  if (drift) {
    const dir = Math.sign(track.curvature(gate!.s - 6))
    steer = dir * (lead ? 0.25 : 0.32) + clamp((lane - c.x) * 0.09, -0.11, 0.11)
  }
  const exit = Math.abs(curve) < 0.009 || Math.abs(track.curvature(c.s + 10)) < Math.abs(curve)
  const use =
    c.item === '水花球'
      ? !!target(r, c)
      : c.item === '叶伞'
        ? !!c.warning || c.held > (c.driver === 2 ? 550 : 270)
        : c.held > 50 + c.id * 13 && !c.wind && !c.dash && (c.driver !== 0 || exit || c.held > 235)
  const pace = lead
    ? 0.963 + 0.022 * r.pace
    : (hard ? 0.985 : 0.983 + 0.016 * r.pace) - 0.012 * mood - (hard ? 0.83 : 2.38) * Math.abs(curve)
  const tap = hard && c.air === 24 && (c.id + c.lap) % 3 === 0
  return { steer: clamp(steer, -1, 1), gas: pace, brake: 0, drift, use, tap }
}

const timers = [
  'magnet',
  'soda',
  'burst',
  'recovery',
  'bump',
  'link',
  'dash',
  'fan',
  'wing',
  'shield',
  'wind',
  'slow',
  'immune',
] as const
function decay(c: Car, cues: Cue[]) {
  for (const key of timers) if (c[key] > 0) c[key]--
  if (c.item) c.held++
  if (c.warning && !--c.warning) {
    if (Math.abs(c.targetX - c.x) > 1.65) {
      if (!c.id) cues.push('dodge')
    } else if (c.soda) {
      if (!c.id) cues.push('block')
    } else if (c.shield) {
      c.shield = 0
      if (!c.id) cues.push('block')
    } else {
      c.slow = 48
      c.immune = 120
      if (!c.id) cues.push('hit')
    }
  }
}
function drive(r: Race, c: Car, input: Controls, cues: Cue[]) {
  const { curvature, width } = courseFor(r)
  const limit = speedLimit(r.level),
    curve = curvature(c.s),
    turn = clamp(input.steer, -1, 1)
  const easy = r.assist && r.level === 1 && !c.id
  const assist = easy || c.wing > 0 || c.recovery > 0
  const emit = (e: Cue) => {
    if (!c.id) cues.push(e)
  }
  const edge = width(c.s) - 0.96
  const brake = clamp(input.brake, 0, 1)
  const steer = c.recovery ? 0 : turn
  c.steer += clamp(steer - c.steer, -dt * 7, dt * 7)
  if (!c.id && r.notes.firstTurn < 0 && Math.abs(c.steer) > 0.08) r.notes.firstTurn = r.ticks
  const driftCurve = Math.abs(curve) > 0.004 ? curve : curvature(c.s + 8)
  const realBend = Math.abs(driftCurve) > 0.004
  if (c.air || brake || c.recovery || c.speed < limit * 0.45) cancelDrift(c)
  else if (!input.drift) {
    if (c.charge >= readyTicks) {
      c.dash = 36
      c.link = linkTicks(r.level)
      if (!c.id) r.notes.release = c.s
      emit('release')
    }
    cancelDrift(c)
  } else if (realBend && c.steer * driftCurve > 0 && Math.abs(c.steer) > 0.14) {
    if (c.drift * driftCurve < 0) cancelDrift(c)
    c.drift = Math.sign(driftCurve)
    if (c.charge < readyTicks && ++c.charge === readyTicks) emit('charge')
  } else if (c.drift * c.steer < -0.2 || !realBend) cancelDrift(c)
  // Road-relative bicycle model. Carry a fraction of the bend into the steering,
  // with less grip at the rear while sliding. Integrate progress along the local radius.
  const desired = brake
    ? 0
    : limit *
      clamp(input.gas, 0, 1) *
      (easy ? 1 - Math.abs(curve) * (1.5 + 6 * clamp(1 - 5 * Math.sign(curve) * steer, 0, 1)) : 1)
  if (c.launched && r.ticks === 0 && !brake && input.gas > 0) c.speed = limit * 0.63 * input.gas
  c.speed += brake ? -brake * dt * 27 : (desired - c.speed) * dt * (desired ? 1 : 0.55)
  c.speed = clamp(c.speed, 0, limit)
  const speed = c.speed * boost(c) * (c.slow ? 0.8 : 1)
  const guard = assist ? clamp((Math.abs(c.x) - edge * 0.46) / (edge * 0.54), 0, 1) : 0
  const centering = assist ? c.x * 0.044 * (1 - Math.abs(steer)) : 0
  const outward = curve * speed * (assist ? 0.16 : 0.49)
  const aim = c.steer * (0.59 - guard * 0.38) - outward - centering - guard * c.x * 0.094
  c.angle += (aim - c.angle) * dt * (c.drift ? 5.2 : 8)
  c.slip += (c.drift * 0.25 - c.slip) * dt * 7
  const step = speed * dt
  const previous = c.s
  c.s += (step * Math.cos(c.angle)) / (1 - c.x * curve)
  c.x += step * Math.sin(c.angle)
  if (Math.abs(c.x) >= edge) {
    c.x = Math.sign(c.x) * edge
    if (!c.contact && speed > 1) {
      c.speed *= Math.max(0.4, 0.86 - Math.abs(c.angle) * 0.57)
      c.bump = 20
      emit('bump')
    }
    c.angle = -Math.sign(c.x) * 0.075
    c.contact = 12
    cancelDrift(c)
  } else if (c.contact) c.contact--
  if (c.contact && !brake && input.gas > 0.2) {
    if (++c.stuck >= 120) {
      c.x *= 0.48
      c.angle = 0
      c.stuck = c.contact = 0
      c.recovery = 50
      emit('rescue')
    }
  } else c.stuck = 0
  if (r.version >= 3) advanceFestival(r, c, previous, input, cues)
  advanceChecks(r, c, previous, cues)
}

function separate(r: Race) {
  const { cars } = r,
    { length, width, wrap } = courseFor(r)
  for (const a of cars)
    for (const b of cars) {
      if (a.id >= b.id || a.finish || b.finish) continue
      const dz = Math.abs(wrap(a.s - b.s + length / 2) - length / 2)
      if (dz > 2.55) continue
      if ((a.air || b.air) && Math.abs(altitude(courseFor(r), a) - altitude(courseFor(r), b)) > 1.65)
        continue
      const gap = 1.91 * Math.sqrt(1 - (dz / 2.55) ** 2) - Math.abs(a.x - b.x)
      if (gap <= 0) continue
      const sign = a.x < b.x ? -1 : 1
      const push = (c: Car, dx: number) => {
        const edge = width(c.s) - 0.96,
          old = c.x
        c.x = clamp(old + dx, -edge, edge)
        return c.x - old
      }
      const moved = push(a, (sign * gap) / 2)
      const other = push(b, moved - sign * gap)
      push(a, sign * gap + other - moved)
    }
}
// The sole simulation clock is the host's fixed 60 Hz step. Cues are for the human driver only.
function step(r: Race, input: Controls) {
  const cues: Cue[] = []
  const player = r.cars[0]
  const ahead =
    !player.finish && player.wind && player.chainMask
      ? r.cars.filter((c) => !c.finish && c.s > player.s)
      : []
  const actions = r.cars.map((c) => (c.id ? computer(r, c) : input))
  for (const c of r.cars) if (!c.finish) decay(c, cues)
  for (const c of r.cars) if (!c.finish && actions[c.id].use) useItem(r, c, cues)
  if (r.version >= 3 && r.race) for (const c of r.cars) if (!c.finish) advanceDraft(r, c, cues)
  for (const c of r.cars) if (!c.finish) drive(r, c, actions[c.id], cues)
  separate(r)
  if (ahead.length && player.wind) {
    const gate = player.check === 1 ? 0 : player.check - 2
    const passed = ahead.find((c) => c.s < player.s || (player.finish && c.finish > player.finish))
    if (passed && player.chainMask & (1 << gate)) {
      r.notes.passed = passed.driver
      r.notes.passGate = gate
    }
  }
  r.ticks++
  return cues
}

export function tick(r: Race, input: Controls) {
  return r.cars[0].finish ? [] : step(r, input)
}
// Only the cup needs every driver's rank. Finish the AI race offscreen on
// a private copy, without moving the race or consuming the next stage's time.
export function ranks(r: Race) {
  const finish = structuredClone(r)
  for (let i = 0; i < 60 * 90 && finish.cars.some((c) => !c.finish); i++) step(finish, cruise)
  return finish.cars.map((c) => place(finish, c))
}
export type Snapshot = { id: string; seconds: number; race: Race }
const counters = [
  ...timers,
  'warning',
  'charge',
  'bellCount',
  'chains',
  'best',
  'gateMask',
  'chainMask',
  'held',
  'pickups',
  'stuck',
  'contact',
] as const
function inSegment(c: Car, r: Race, start: number) {
  const { length, checks } = courseFor(r)
  if (c.finish) {
    return (
      c.finish > 0 && c.finish <= r.ticks && c.lap === r.laps && c.check === 0 && c.s === length * r.laps
    )
  }
  const base = c.lap * length
  const from = c.check ? base + checks[c.check - 1] : base || start
  return c.lap < r.laps && c.s >= from && c.s < base + checks[c.check]
}
export function validSave(value: unknown, opts: Options): value is Snapshot {
  const save = value as Snapshot
  if (
    !save ||
    typeof save.id !== 'string' ||
    !save.id.length ||
    save.id.length > 100 ||
    !Number.isSafeInteger(save.seconds) ||
    save.seconds < 0
  )
    return false
  const r = save.race
  if (
    !r ||
    ![1, 2, 3].includes(r.version) ||
    (r.version < 3 && (r.track === 'sky' || opts.trial)) ||
    !trackIds.includes(r.track) ||
    (r.version === 1 && (r.track !== 'valley' || r.sprint)) ||
    r.sprint !== !!opts.sprint ||
    typeof r.assist !== 'boolean' ||
    typeof r.splash !== 'boolean' ||
    !r.notes ||
    typeof r.notes.supply !== 'boolean' ||
    !['early', 'missLeft', 'release', 'firstTurn', 'passed', 'passGate'].every((k) =>
      Number.isFinite(r.notes[k as keyof typeof r.notes]),
    ) ||
    !Number.isInteger(r.notes.passed) ||
    r.notes.passed < -1 ||
    r.notes.passed > 2 ||
    !Number.isInteger(r.notes.passGate) ||
    r.notes.passGate < -1 ||
    r.notes.passGate > 2 ||
    r.race !== opts.race ||
    r.level !== opts.level ||
    !Array.isArray(r.cars) ||
    !Number.isSafeInteger(r.ticks) ||
    r.ticks < 0 ||
    !Number.isFinite(r.pace) ||
    r.pace < 0 ||
    r.pace >= 1 ||
    !Number.isInteger(r.seed) ||
    r.seed !== r.seed >>> 0
  )
    return false
  const { checks } = courseFor(r)
  const example = newRace(opts, 0, 0)
  if (opts.trial ? r.race || !r.cars[0] || !validTrace(r.trace, r.cars[0].s, r.ticks) : r.trace !== null)
    return false
  if (r.laps !== example.laps || r.cars.length !== example.cars.length || r.cars[0]?.finish) return false
  return r.cars.every(
    (c, i) =>
      c &&
      c.id === i &&
      Number.isInteger(c.driver) &&
      c.driver >= 0 &&
      c.driver === (r.cars[0].driver + i) % drivers.length &&
      Object.entries(example.cars[i]).every(([key, init]) => {
        const field = c[key as keyof Car]
        return typeof init !== 'number' || (Number.isFinite(field) && Math.abs(Number(field)) < 1e9)
      }) &&
      Number.isInteger(c.lap) &&
      c.lap >= 0 &&
      c.lap <= r.laps &&
      Number.isInteger(c.check) &&
      c.check >= 0 &&
      c.check < checks.length &&
      inSegment(c, r, example.cars[i].s) &&
      counters.every((key) => Number.isInteger(c[key]) && c[key] >= 0) &&
      validPower(c, r) &&
      (c.reserve === null || items.includes(c.reserve)) &&
      c.charge <= readyTicks &&
      c.gateMask <= 7 &&
      c.chainMask <= 7 &&
      (c.chainMask & c.gateMask) === c.chainMask &&
      c.best <= 3 &&
      c.chains <= c.bellCount &&
      c.bellCount <= 3 * r.laps &&
      Math.abs(c.x) <= 8 &&
      c.speed >= 0 &&
      c.speed <= speedLimit(r.level) &&
      (c.item === null || items.includes(c.item)) &&
      typeof c.triple === 'boolean',
  )
}

export function migrateRace(value: unknown) {
  const save = value as Snapshot
  if (![1, 2].includes(save?.race?.version) || !Array.isArray(save.race.cars)) return value
  const defaults =
    save.race.version === 1 ? { track: 'valley', sprint: false, notes: lapNotes(), pace: 0 } : {}
  return {
    ...save,
    race: {
      ...defaults,
      ...save.race,
      trace: null,
      cars: save.race.cars.map((c) => ({ ...c, ...powerState() })),
    },
  }
}

export function advice(r: Race) {
  const c = r.cars[0],
    n = r.notes,
    { gates } = courseFor(r)
  const praise =
    n.passed >= 0 && n.passGate >= 0
      ? gates[n.passGate].name + '响了两声，你超过了' + drivers[n.passed] + '！'
      : n.supply
        ? '你拿到了弯道补给！'
        : c.chainMask
          ? '你接住了风！'
          : c.gateMask === 7
            ? '三扇门都响了！'
            : c.gateMask === 5
              ? gates[0].name + '和' + gates[2].name + '都响了！'
              : '顺利开到了终点！'
  const missed = gates.findIndex((_, i) => !(c.gateMask & (1 << i)) && !(i === 1 && n.supply))
  if (missed >= 0) {
    const dir = n.missLeft & (1 << missed) ? '右' : '左'
    return praise + '下次在' + gates[missed].name + '往' + dir + '一点。'
  }
  if (n.early & c.gateMask) return '你会漂移了！下次等两片羽毛合起来再松手。'
  if (!c.chainMask) return praise + '下次在' + gates[2].name + '弯按住漂移。'
  const next = gates.find((_, i) => !(c.chainMask & (1 << i)))
  return praise + (next ? '下次试试在' + next.name + '接风。' : '下次试试出弯再用风车。')
}
