import type { Car, Controls, Cue, Race, Item } from './race.ts'
import { clamp, courseFor, type Course } from './track.ts'
import { capture } from './timeTrial.ts'

export const draftTicks = 48
export const rampLength = 8,
  lip = 0.94
export function powerState() {
  return {
    reserve: null as Item | null,
    stars: 0,
    stunts: 0,
    drafts: 0,
    draft: 0,
    draftWait: 0,
    air: 0,
    span: 0,
    trick: 0,
    burst: 0,
    magnet: 0,
    soda: 0,
    launched: false,
  }
}
export function validPower(c: Car, r: Race) {
  const t = courseFor(r)
  const counters = [
    c.stars,
    c.stunts,
    c.drafts,
    c.draft,
    c.draftWait,
    c.air,
    c.span,
    c.trick,
    c.burst,
    c.magnet,
    c.soda,
  ]
  return (
    counters.every((n) => Number.isSafeInteger(n) && n >= 0) &&
    c.stars <= t.stars.length * r.laps &&
    c.stunts <= t.ramps.length * r.laps &&
    c.draft < draftTicks &&
    c.draftWait <= 240 &&
    (c.air ? c.air < c.span && c.span >= 45 && c.span <= 110 : !c.span) &&
    c.trick <= c.air &&
    c.burst <= 90 &&
    c.magnet <= 600 &&
    c.soda <= 180 &&
    typeof c.launched === 'boolean' &&
    (!c.reserve || !!c.item)
  )
}

export function launch(r: Race) {
  const c = r.cars[0]
  if (r.version < 3 || r.ticks !== 0 || c.launched) return false
  c.launched = true
  c.burst = 78
  return true
}
export function deck(track: Course, s: number) {
  const d = track.wrap(s)
  const line = track.ramps.find((m) => d <= m && d > m - rampLength)
  return line ? lip * (1 - (line - d) / rampLength) ** 2 : 0
}
export function altitude(track: Course, c: Car) {
  if (!c.air) return deck(track, c.s)
  const p = c.air / c.span
  // Ballistic trajectory from the lip to the road, with constant downward acceleration.
  return (1 - p) * (lip + 4.9 * (c.span / 60) ** 2 * p)
}
export function advanceDraft(r: Race, c: Car, cues: Cue[]) {
  const track = courseFor(r)
  if (c.draftWait) c.draftWait--
  const close =
    !c.draftWait &&
    !c.air &&
    c.speed > 9 &&
    !c.slow &&
    r.cars.some((other) => {
      const gap = other.s - c.s
      return (
        !other.finish &&
        !other.air &&
        gap >= 2.75 &&
        gap <= 12 &&
        Math.abs(other.x - c.x) < 1.45 &&
        Math.abs(track.curvature(c.s)) < 0.023
      )
    })
  c.draft = close ? c.draft + 1 : Math.max(0, c.draft - 3)
  if (c.draft >= draftTicks) {
    c.draft = 0
    c.draftWait = 225
    c.burst = Math.max(c.burst, 73)
    c.drafts++
    if (!c.id) cues.push('draft')
  }
}
export function advanceFestival(r: Race, c: Car, from: number, input: Controls, cues: Cue[]) {
  const track = courseFor(r),
    base = track.length * c.lap
  const emit = (name: Cue) => {
    if (!c.id) cues.push(name)
  }
  if (c.air) {
    if (++c.air >= c.span) {
      if (c.trick && !input.brake && !c.contact) {
        c.stunts++
        c.burst = Math.max(c.burst, 67)
        emit('land')
      }
      c.air = c.trick = c.span = 0
    }
  } else if (track.ramps.some((m) => from < base + m && c.s >= base + m)) {
    c.charge = c.drift = 0
    c.air = 1
    c.span = Math.round(clamp(44 + 2.25 * c.speed + (track.id === 'sky' ? 16 : 0), 45, 110))
    emit('lift')
  }
  if (c.air && !c.trick && !input.brake && input.tap) {
    c.trick = c.air
    emit('trick')
  }
  for (const star of track.stars) {
    if (from >= base + star.s || c.s < base + star.s) continue
    if (c.magnet || Math.abs(c.x - star.x) < 1.55) {
      c.stars++
      if (c.stars % 3 === 0) {
        c.burst = Math.max(c.burst, 44)
        emit('constellation')
      } else emit('star')
    }
  }
  if (!c.id && r.trace) capture(r.trace, r.ticks, from, c.s, c.x, altitude(track, c))
}
