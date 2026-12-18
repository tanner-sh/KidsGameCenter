import { clamp, courses, type TrackId } from './track.ts'

// One sample every two metres bounds the size of a run, even if a player stops.
// Store the crossing time in simulation ticks, then lateral position and height in cm.
export type Trace = number[]
export type RecordRun = { track: TrackId; level: number; trace: Trace; version: 1 }
export type Echo = { s: number; x: number; rise: number }
export const startTrace = (): Trace => [0, 0, 0]
export const elapsed = (trace: Trace) => trace[trace.length - 3]
export function capture(
  trace: Trace,
  ticks: number,
  from: number,
  to: number,
  x: number,
  height: number,
) {
  const line = (trace.length / 3) * 2
  if (from >= line || to < line) return
  trace.push(ticks + (line - from) / (to - from), Math.round(x * 100), Math.round(height * 100))
}
export function validTrace(value: unknown, distance: number, ticks: number): value is Trace {
  if (!Array.isArray(value) || value.length !== 3 * (Math.floor(distance / 2) + 1)) return false
  if (value[0] !== 0 || value[1] !== 0 || value[2] !== 0) return false
  for (let i = 3; i < value.length; i += 3) {
    if (
      !Number.isFinite(value[i]) ||
      value[i] <= value[i - 3] ||
      value[i] > ticks ||
      !Number.isInteger(value[i + 1]) ||
      Math.abs(value[i + 1]) > 800 ||
      !Number.isInteger(value[i + 2]) ||
      value[i + 2] < 0 ||
      value[i + 2] > 700
    )
      return false
  }
  return true
}
export function validRecord(value: unknown, track: TrackId, level: number): value is RecordRun {
  const run = value as RecordRun
  return (
    run?.version === 1 &&
    run.track === track &&
    run.level === level &&
    validTrace(run.trace, courses[track].length, Number.MAX_SAFE_INTEGER)
  )
}
export function echoAt(trace: Trace, ticks: number): Echo {
  let lo = 0,
    hi = trace.length / 3 - 1
  while (hi > lo + 1) {
    const mid = (hi + lo) >> 1
    if (trace[3 * mid] > ticks) hi = mid
    else lo = mid
  }
  const t = lo === hi ? 0 : clamp((ticks - trace[lo * 3]) / (trace[hi * 3] - trace[lo * 3]), 0, 1)
  const interpolate = (index: number) =>
    ((1 - t) * trace[lo * 3 + index] + t * trace[hi * 3 + index]) / 100
  return { s: (lo + t) * 2, x: interpolate(1), rise: interpolate(2) }
}
export function timeAt(trace: Trace, s: number) {
  const pos = clamp(s / 2, 0, trace.length / 3 - 1),
    i = Math.floor(pos),
    part = pos - i
  return part === 0 ? trace[3 * i] : trace[3 * i] * (1 - part) + trace[3 * i + 3] * part
}
export function stopwatch(ticks: number) {
  const hundredths = Math.round((ticks * 100) / 60)
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    Math.floor(hundredths / 6000) +
    ':' +
    pad(Math.floor(hundredths / 100) % 60) +
    '.' +
    pad(hundredths % 100)
  )
}
