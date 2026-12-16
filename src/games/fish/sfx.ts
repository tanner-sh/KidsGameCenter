import { marimba, chime, boing, whoosh, fanfare, speak, silence } from '../../sdk/audio'
import type { FishSpecies } from './species'

let lastHitMs = 0

export function fireSfx(tier: 1 | 2 | 3) {
  const base = tier === 1 ? 420 : tier === 2 ? 340 : 270
  boing(base, base * 1.65, 0.14, 0.09)
}

export function netSfx(rainbow: boolean) {
  if (rainbow) {
    whoosh(300, 1400, 0.45, 0.16)
    ;[523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => chime(f, 0.4, 0.1, i * 0.05))
    speak('combo')
  } else {
    whoosh(220, 560, 0.14, 0.06)
  }
}

export function hitSfx() {
  const now = performance.now()
  if (now - lastHitMs < 55) return
  lastHitMs = now
  marimba(392 + Math.random() * 80, 0.11, 0.07)
}

export function catchSfx(species: FishSpecies, combo: number) {
  const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66]
  const noteFreq = scale[Math.min(scale.length - 1, Math.max(0, combo - 1))]
  chime(noteFreq, 0.28, 0.11)
  marimba(noteFreq * 0.5, 0.18, 0.09, 0.02)
  if (species.rare) {
    ;[783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => chime(f, 0.36, 0.09, 0.04 + i * 0.055))
    speak('great')
  } else if (combo >= 5 && combo % 5 === 0) {
    speak('combo')
  }
}

export function missionSfx() {
  ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => marimba(f, 0.24, 0.13, i * 0.07))
  chime(1318.5, 0.38, 0.1, 0.25)
  speak('great')
}

export function rainbowReadySfx() {
  ;[659.25, 880, 1046.5, 1318.5].forEach((f, i) => chime(f, 0.3, 0.09, i * 0.05))
}

export function schoolSfx() {
  whoosh(260, 720, 0.36, 0.09)
  chime(880, 0.26, 0.07, 0.08)
}

export function tapSfx() {
  marimba(587.33, 0.12, 0.1)
}

export function finishSfx(isRecord: boolean) {
  fanfare(isRecord ? 'record' : 'end')
  speak('finish')
}

export function stopSfx() {
  silence()
}
