import { marimba, chime, woodClick, whoosh, boing, fanfare, speak, silence } from '../../sdk/audio'

let lastPinHitMs = 0

export function throwSfx(power = 0.7) {
  const top = 900 + Math.round(power * 1100)
  whoosh(240, top, 0.34, 0.14)
  marimba(392 + power * 130, 0.2, 0.11, 0.03)
}

export function rollSfx(speed: number) {
  marimba(74 + speed * 3, 0.18, 0.055)
  woodClick(100 + speed * 8, 0.024)
}

export function pinHitSfx(intensity = 0.7) {
  const now = performance.now()
  if (now - lastPinHitMs < 42) return
  lastPinHitMs = now
  const k = Math.max(0.25, Math.min(1, intensity))
  woodClick(580 + Math.random() * 240, 0.14 * k)
  marimba(523.25 + Math.random() * 260, 0.14, 0.1 * k, 0.015)
}

export function bumperSfx() {
  boing(360, 620, 0.24, 0.13)
  chime(1046.5, 0.25, 0.07, 0.03)
}

export function gutterSfx() {
  marimba(392, 0.2, 0.11, 0)
  marimba(329.63, 0.24, 0.1, 0.1)
}

export function strikeSfx(streak = 1) {
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5]
  notes.forEach((f, i) => chime(f, 0.42, 0.1, i * 0.06))
  if (streak >= 2) {
    fanfare('record')
    speak('combo')
  } else {
    speak('great')
  }
}

export function spareSfx() {
  ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => marimba(f, 0.28, 0.14, i * 0.07))
  chime(1318.5, 0.4, 0.09, 0.24)
  speak('great')
}

export function finishSfx(isRecord: boolean) {
  fanfare(isRecord ? 'record' : 'end')
  speak('finish')
}

export function encourageSfx() {
  speak('again')
}

export function tapSfx() {
  marimba(587.33, 0.14, 0.11)
}

export function stopSfx() {
  silence()
}
