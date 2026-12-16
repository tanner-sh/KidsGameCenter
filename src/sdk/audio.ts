import { ref, reactive } from 'vue'
const sources = new Set<AudioScheduledSourceNode>()
export const sound = ref(localStorage.mute !== 'yes')
export const voice = ref(localStorage.voice !== 'off')
export const music = ref(localStorage.music !== 'off')
const stored = (k: string, d: number) => {
  const n = parseFloat(localStorage[k])
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : d
}
// Independent volume per bus, 0..1.
export const volumes = reactive({
  sfx: stored('vol:sfx', 1),
  voice: stored('vol:voice', 1),
  music: stored('vol:music', 0.6),
})
let audio: AudioContext | undefined
let buses: { master: GainNode; sfx: GainNode; voice: GainNode; music: GainNode } | undefined
let noiseBuffer: AudioBuffer | undefined
const MAX_VOICES = 8
let live = 0

// Lazily build ctx -> buses -> compressor -> output, so stacked sounds never clip.
function engine() {
  if (!window.AudioContext) return
  if (!audio) {
    audio = new AudioContext()
    const master = audio.createGain(),
      comp = audio.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 6
    comp.attack.value = 0.003
    comp.release.value = 0.2
    master.gain.value = 0.9
    master.connect(comp).connect(audio.destination)
    const bus = (v: number) => {
      const g = audio!.createGain()
      g.gain.value = v
      g.connect(master)
      return g
    }
    buses = { master, sfx: bus(volumes.sfx), voice: bus(volumes.voice), music: bus(volumes.music * 0.35) }
  }
  if (audio.state === 'suspended') void audio.resume()
  return { ctx: audio, ...buses! }
}
export function setVolume(kind: keyof typeof volumes, v: number) {
  volumes[kind] = Math.min(1, Math.max(0, v))
  localStorage['vol:' + kind] = String(volumes[kind])
  if (buses) buses[kind].gain.value = volumes[kind] * (kind === 'music' ? 0.35 : 1)
}
function noise(ctx: AudioContext) {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = noiseBuffer.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  return noiseBuffer
}
function track(node: AudioScheduledSourceNode, counted = false) {
  sources.add(node)
  if (counted) live++
  node.onended = () => {
    node.disconnect()
    sources.delete(node)
    if (counted) live = Math.max(0, live - 1)
  }
}
const busy = () => live >= MAX_VOICES

type Tone = {
  f: number
  to?: number
  dur: number
  gain?: number
  type?: OscillatorType
  at?: number
}
function tone(e: NonNullable<ReturnType<typeof engine>>, o: Tone, out: GainNode = e.sfx) {
  const t = e.ctx.currentTime + (o.at ?? 0),
    osc = e.ctx.createOscillator(),
    gain = e.ctx.createGain()
  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(o.f, t)
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.dur * 0.8)
  gain.gain.setValueAtTime(0.001, t)
  gain.gain.linearRampToValueAtTime(o.gain ?? 0.12, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.001, t + o.dur)
  osc.connect(gain).connect(out)
  track(osc, true)
  osc.start(t)
  osc.stop(t + o.dur + 0.02)
}
type Hiss = { f: number; q?: number; dur: number; gain?: number; to?: number; at?: number; type?: BiquadFilterType }
function hiss(e: NonNullable<ReturnType<typeof engine>>, o: Hiss, out: GainNode = e.sfx) {
  const t = e.ctx.currentTime + (o.at ?? 0),
    src = e.ctx.createBufferSource(),
    filter = e.ctx.createBiquadFilter(),
    gain = e.ctx.createGain()
  src.buffer = noise(e.ctx)
  filter.type = o.type ?? 'bandpass'
  filter.Q.value = o.q ?? 1
  filter.frequency.setValueAtTime(o.f, t)
  if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, t + o.dur)
  gain.gain.setValueAtTime(0.001, t)
  gain.gain.linearRampToValueAtTime(o.gain ?? 0.2, t + Math.min(0.02, o.dur / 3))
  gain.gain.exponentialRampToValueAtTime(0.001, t + o.dur)
  src.connect(filter).connect(gain).connect(out)
  track(src, true)
  src.start(t, Math.random() * 0.5, o.dur + 0.02)
}

export function note(freq = 520, duration = 0.14) {
  if (!sound.value) return
  const e = engine()
  if (e && !busy()) tone(e, { f: freq, dur: duration, gain: 0.1 })
}

// Per-fruit timbre: body pitch, noise colour, and how "wet" (juicy) the splash is.
// Index = fruit type. 0 melon, 1 orange, 2 apple, 3 kiwi, 4 pineapple, 5 strawberry,
// 6 peach, 7 coconut, 8-12 power fruits, 13 grape, 14 lemon, 15 cloud.
const timbre: { body: number; air: number; wet: number; crisp: number }[] = [
  { body: 150, air: 700, wet: 1, crisp: 0.2 }, // melon: low wet thud
  { body: 330, air: 2200, wet: 0.8, crisp: 0.3 }, // orange: bright squirt
  { body: 260, air: 3800, wet: 0.2, crisp: 1 }, // apple: crisp snap
  { body: 300, air: 2600, wet: 0.6, crisp: 0.4 },
  { body: 240, air: 3000, wet: 0.5, crisp: 0.7 },
  { body: 420, air: 2800, wet: 0.6, crisp: 0.3 },
  { body: 280, air: 1800, wet: 0.8, crisp: 0.2 },
  { body: 120, air: 1500, wet: 0.1, crisp: 1 }, // coconut: hollow knock
  { body: 500, air: 4000, wet: 0.2, crisp: 0.3 },
  { body: 500, air: 4000, wet: 0.2, crisp: 0.3 },
  { body: 500, air: 4000, wet: 0.2, crisp: 0.3 },
  { body: 500, air: 4000, wet: 0.2, crisp: 0.3 },
  { body: 500, air: 4000, wet: 0.2, crisp: 0.3 },
  { body: 380, air: 3200, wet: 0.7, crisp: 0.4 },
  { body: 350, air: 3400, wet: 0.6, crisp: 0.5 },
  { body: 90, air: 600, wet: 0, crisp: 0 },
]
const scale = [0, 2, 4, 7, 9, 12, 14, 16]
// Slice sound: pitched pop + noise tuned to the fruit. Chain walks up a pentatonic scale.
export function splash(type: number, chain: number) {
  if (!sound.value) return
  const e = engine()
  if (!e || busy()) return
  const p = timbre[type] ?? timbre[0],
    step = scale[Math.min(Math.max(chain, 1), 8) - 1],
    k = 2 ** (step / 12)
  tone(e, { f: p.body * k * 0.9, to: p.body * k * 2.6, dur: 0.12, gain: 0.13, type: p.crisp > 0.6 ? 'triangle' : 'sine' })
  hiss(e, { f: p.air, to: p.air * 0.5, q: 0.9, dur: 0.1 + 0.12 * p.wet, gain: 0.22 })
  if (p.wet > 0.5) hiss(e, { f: 500, q: 0.6, dur: 0.2, gain: 0.12 * p.wet, at: 0.03 }) // juice drops
  if (p.crisp > 0.5) hiss(e, { f: 5200, q: 3, dur: 0.035, gain: 0.2 * p.crisp, type: 'highpass' })
  if (type >= 8 && type <= 12) sparkle(e, 0.05)
}
function sparkle(e: NonNullable<ReturnType<typeof engine>>, at = 0) {
  ;[880, 1320, 1760].forEach((f, i) => tone(e, { f, dur: 0.18, gain: 0.07, at: at + i * 0.045 }))
}
// Fruit leaving the ground.
export function launchSound() {
  if (!sound.value) return
  const e = engine()
  if (e && !busy()) hiss(e, { f: 500, to: 1800, q: 1.4, dur: 0.22, gain: 0.07 })
}
// Blade moving through air; speed is 0..1.
let lastSwish = 0
export function swish(speed: number) {
  if (!sound.value || speed < 0.15) return
  const now = performance.now()
  if (now - lastSwish < 140) return
  lastSwish = now
  const e = engine()
  if (e && !busy()) hiss(e, { f: 900 + speed * 1600, to: 400, q: 2, dur: 0.14, gain: 0.025 + speed * 0.05 })
}
// Fruit fell and was missed: soft, non-scary thud.
let lastMiss = 0
export function miss() {
  if (!sound.value) return
  const now = performance.now()
  if (now - lastMiss < 180) return
  lastMiss = now
  const e = engine()
  if (!e || busy()) return
  tone(e, { f: 190, to: 90, dur: 0.16, gain: 0.07 })
  hiss(e, { f: 350, q: 0.8, dur: 0.08, gain: 0.07 })
}
export type Power = 'double' | 'freeze' | 'rain' | 'bonus' | 'time'
export function power(kind: Power) {
  if (!sound.value) return
  const e = engine()
  if (!e) return
  if (kind === 'double') [523, 659, 784, 1047].forEach((f, i) => tone(e, { f, dur: 0.14, gain: 0.09, type: 'triangle', at: i * 0.055 }))
  else if (kind === 'freeze') {
    hiss(e, { f: 7000, q: 6, dur: 0.4, gain: 0.12, type: 'highpass' })
    ;[2093, 2637, 3136].forEach((f, i) => tone(e, { f, dur: 0.3, gain: 0.05, at: i * 0.06 }))
  } else if (kind === 'rain')
    for (let i = 0; i < 6; i++) hiss(e, { f: 1500 + Math.random() * 2000, q: 4, dur: 0.06, gain: 0.1, at: i * 0.05 })
  else if (kind === 'time') {
    tone(e, { f: 784, dur: 0.6, gain: 0.1 })
    tone(e, { f: 1568, dur: 0.5, gain: 0.04 })
    tone(e, { f: 1175, dur: 0.6, gain: 0.08, at: 0.12 })
  } else sparkle(e)
}
// Last-ten-seconds metronome.
export function tick(urgent = false) {
  if (!sound.value) return
  const e = engine()
  if (e && !busy()) tone(e, { f: urgent ? 1400 : 1000, dur: 0.05, gain: 0.07, type: 'square' })
}
export function fanfare(kind: 'start' | 'end' | 'record' = 'end') {
  if (!sound.value) return
  const e = engine()
  if (!e) return
  const seq =
    kind === 'start'
      ? [523, 659, 784]
      : kind === 'record'
        ? [523, 659, 784, 1047, 784, 1047, 1319]
        : [392, 523, 659, 784]
  seq.forEach((f, i) => tone(e, { f, dur: 0.22, gain: 0.1, type: 'triangle', at: i * 0.11 }, e.music))
}
// Cartoon bonk for the grumpy cloud: gentle, no explosion.
export function cloud() {
  if (!sound.value) return
  const e = engine()
  if (!e) return
  tone(e, { f: 330, to: 110, dur: 0.35, gain: 0.12, type: 'triangle' })
  tone(e, { f: 247, to: 98, dur: 0.35, gain: 0.08, type: 'triangle', at: 0.09 })
}

// Background music: a looping pentatonic pattern scheduled just ahead of the clock.
let musicTimer: number | undefined
let musicStep = 0
let musicNext = 0
const bass = [0, 0, 7, 5],
  lead = [12, 14, 16, 19, 16, 14, 12, 9]
export function startMusic() {
  if (musicTimer || !sound.value || !music.value) return
  const e = engine()
  if (!e) return
  musicStep = 0
  musicNext = e.ctx.currentTime + 0.1
  musicTimer = window.setInterval(() => {
    const c = engine()
    if (!c || !sound.value || !music.value) return stopMusic()
    while (musicNext < c.ctx.currentTime + 0.4) {
      const bar = Math.floor(musicStep / 8) % 4,
        s = musicStep % 8,
        at = musicNext - c.ctx.currentTime,
        root = 261.63 * 2 ** (bass[bar] / 12)
      tone(c, { f: root * 2 ** (lead[s] / 12) * 0.5, dur: 0.22, gain: 0.07, type: 'triangle', at }, c.music)
      if (s % 4 === 0) tone(c, { f: root * 0.5, dur: 0.4, gain: 0.1, at }, c.music)
      musicNext += 0.25
      musicStep++
    }
  }, 120)
}
export function stopMusic() {
  clearInterval(musicTimer)
  musicTimer = undefined
}
export function toggleMusic() {
  music.value = !music.value
  localStorage.music = music.value ? 'on' : 'off'
  if (!music.value) stopMusic()
}

let narration: AudioBufferSourceNode | undefined
let ticket = 0
const clips = new Map<string, Promise<AudioBuffer>>()
export function toggleVoice() {
  voice.value = !voice.value
  localStorage.voice = voice.value ? 'on' : 'off'
  ticket++
  narration?.stop()
  if (voice.value) speak('great')
}
function clip(ctx: AudioContext, name: string) {
  if (!clips.has(name))
    clips.set(
      name,
      fetch('/voice/' + name + '.mp3')
        .then((r) => r.arrayBuffer())
        .then((b) => ctx.decodeAudioData(b))
        .catch((err) => {
          clips.delete(name)
          throw err
        }),
    )
  return clips.get(name)!
}
// Fetch and decode clips ahead of time so the first utterance has no delay.
export function preload(names: string[]) {
  if (!window.AudioContext || !sound.value || !voice.value) return
  audio ??= new AudioContext()
  for (const n of names) clip(audio, n).catch(() => {})
}
export function speak(name: string) {
  if (!sound.value || !voice.value) return
  const e = engine()
  if (!e) return
  const id = ++ticket
  void clip(e.ctx, name)
    .then((buffer) => {
      if (id !== ticket) return
      narration?.stop()
      const node = (narration = e.ctx.createBufferSource())
      node.buffer = buffer
      node.connect(e.voice)
      track(node)
      node.start()
    })
    .catch(() => {})
}
export function silence() {
  ticket++
  stopMusic()
  for (const node of sources) node.stop()
  sources.clear()
}
export async function play(blob: Blob, signal: AbortSignal) {
  if (!sound.value) return
  const e = engine()
  if (!e) return
  const buffer = await e.ctx.decodeAudioData(await blob.arrayBuffer())
  if (signal.aborted || !sound.value) return
  const node = e.ctx.createBufferSource()
  node.buffer = buffer
  node.connect(e.sfx)
  track(node)
  node.start()
}
