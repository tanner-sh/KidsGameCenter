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
let buses:
  { master: GainNode; sfx: GainNode; voice: GainNode; music: GainNode; reverb: GainNode } | undefined
let noiseBuffer: AudioBuffer | undefined
const MAX_VOICES = 14
let live = 0

// Lazily build ctx -> warm buses + subtle room tail -> compressor -> output.
function engine() {
  if (!window.AudioContext) return
  if (!audio) {
    audio = new AudioContext()
    const master = audio.createGain(),
      warmth = audio.createBiquadFilter(),
      comp = audio.createDynamicsCompressor()
    warmth.type = 'lowpass'
    warmth.frequency.value = 6800
    warmth.Q.value = 0.5
    comp.threshold.value = -14
    comp.ratio.value = 5
    comp.attack.value = 0.004
    comp.release.value = 0.22
    master.gain.value = 0.92
    master.connect(warmth).connect(comp).connect(audio.destination)

    // Subtle warm room reverb using two damped feedback delays (zero external IR needed).
    const reverb = audio.createGain()
    reverb.gain.value = 0.18
    for (const [time, fb] of [
      [0.043, 0.28],
      [0.071, 0.24],
    ] as const) {
      const delay = audio.createDelay(0.2)
      const damp = audio.createBiquadFilter()
      const feedback = audio.createGain()
      delay.delayTime.value = time
      damp.type = 'lowpass'
      damp.frequency.value = 2400
      feedback.gain.value = fb
      reverb.connect(delay)
      delay.connect(damp).connect(master)
      damp.connect(feedback).connect(delay)
    }

    const bus = (v: number, wet = false) => {
      const g = audio!.createGain()
      g.gain.value = v
      g.connect(master)
      if (wet) g.connect(reverb)
      return g
    }
    buses = {
      master,
      sfx: bus(volumes.sfx, true),
      voice: bus(volumes.voice, false),
      music: bus(volumes.music * 0.36, true),
      reverb,
    }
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
type Hiss = {
  f: number
  q?: number
  dur: number
  gain?: number
  to?: number
  at?: number
  type?: BiquadFilterType
}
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

// Warm wooden marimba note: fundamental + soft 4th overtone + tiny mallet knock.
export function marimba(freq = 523.25, dur = 0.24, gain = 0.14, at = 0, musicBus = false) {
  if (!sound.value) return
  const e = engine()
  if (!e || busy()) return
  const out = musicBus ? e.music : e.sfx
  tone(e, { f: freq, dur, gain, type: 'sine', at }, out)
  tone(e, { f: freq * 3.98, dur: Math.min(0.075, dur * 0.3), gain: gain * 0.16, type: 'sine', at }, out)
  hiss(e, { f: Math.min(3400, freq * 3.2), q: 3.5, dur: 0.018, gain: gain * 0.22, at }, out)
}

// Glassy celesta / star chime for rewards, sparkles and magic moments.
export function chime(freq = 1046.5, dur = 0.42, gain = 0.09, at = 0) {
  if (!sound.value) return
  const e = engine()
  if (!e || busy()) return
  tone(e, { f: freq, dur, gain, type: 'sine', at })
  tone(e, { f: freq * 2, dur: dur * 0.65, gain: gain * 0.35, type: 'sine', at })
  tone(e, { f: freq * 3.01, dur: dur * 0.35, gain: gain * 0.14, type: 'sine', at })
}

// Organic woodblock click (used for UI ticks, dice bounces and countdowns).
export function woodClick(freq = 780, gain = 0.12, at = 0) {
  if (!sound.value) return
  const e = engine()
  if (!e || busy()) return
  tone(e, { f: freq, to: freq * 0.72, dur: 0.055, gain, type: 'sine', at })
  hiss(e, { f: freq * 2.2, q: 4, dur: 0.024, gain: gain * 0.5, at })
}

// Soft air whoosh (for rocket takeoff, swipes and wormhole jumps).
export function whoosh(from = 360, to = 1900, dur = 0.28, gain = 0.13, at = 0) {
  if (!sound.value) return
  const e = engine()
  if (!e || busy()) return
  hiss(e, { f: from, to, q: 1.5, dur, gain, at })
}

// Playful rubbery boing for gentle bumps.
export function boing(from = 460, to = 210, dur = 0.28, gain = 0.14) {
  if (!sound.value) return
  const e = engine()
  if (!e || busy()) return
  tone(e, { f: from, to, dur: dur * 0.6, gain, type: 'sine' })
  tone(e, {
    f: to * 1.15,
    to: to * 0.85,
    dur: dur * 0.55,
    gain: gain * 0.7,
    type: 'triangle',
    at: dur * 0.32,
  })
}

export function note(freq = 523.25, duration = 0.2) {
  marimba(freq, duration, 0.12)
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
export function splash(type: number, chain: number, calm = false) {
  if (!sound.value) return
  const e = engine()
  if (!e || busy()) return
  if (calm) {
    marimba(330 + Math.min(chain, 4) * 25, 0.18, 0.05)
    return
  }
  if (chain === 3 || chain === 5 || chain === 8 || chain === 10) {
    musicLayer = chain
    layerUntil = e.ctx.currentTime + 1.8
    chime(chain >= 8 ? 1318.5 : 784, 0.23, 0.045, 0.04)
  }
  const p = timbre[type] ?? timbre[0],
    step = scale[Math.min(Math.max(chain, 1), 8) - 1],
    k = 2 ** (step / 12)
  tone(e, {
    f: p.body * k * 0.9,
    to: p.body * k * 2.6,
    dur: 0.12,
    gain: 0.13,
    type: p.crisp > 0.6 ? 'triangle' : 'sine',
  })
  hiss(e, { f: p.air, to: p.air * 0.5, q: 0.9, dur: 0.1 + 0.12 * p.wet, gain: 0.22 })
  if (p.wet > 0.5) hiss(e, { f: 500, q: 0.6, dur: 0.2, gain: 0.12 * p.wet, at: 0.03 }) // juice drops
  if (p.crisp > 0.5) hiss(e, { f: 5200, q: 3, dur: 0.035, gain: 0.2 * p.crisp, type: 'highpass' })
  if (type >= 8 && type <= 12) sparkle(e, 0.05)
}
function sparkle(e: NonNullable<ReturnType<typeof engine>>, at = 0) {
  ;[880, 1174.7, 1568, 2093].forEach((f, i) => {
    tone(e, { f, dur: 0.28, gain: 0.06, at: at + i * 0.045 })
    tone(e, { f: f * 2, dur: 0.16, gain: 0.025, at: at + i * 0.045 })
  })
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
  if (e && !busy())
    hiss(e, { f: 900 + speed * 1600, to: 400, q: 2, dur: 0.14, gain: 0.025 + speed * 0.05 })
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
  if (kind === 'double')
    [523, 659, 784, 1047].forEach((f, i) =>
      tone(e, { f, dur: 0.14, gain: 0.09, type: 'triangle', at: i * 0.055 }),
    )
  else if (kind === 'freeze') {
    hiss(e, { f: 7000, q: 6, dur: 0.4, gain: 0.12, type: 'highpass' })
    ;[2093, 2637, 3136].forEach((f, i) => tone(e, { f, dur: 0.3, gain: 0.05, at: i * 0.06 }))
  } else if (kind === 'rain')
    for (let i = 0; i < 6; i++)
      hiss(e, { f: 1500 + Math.random() * 2000, q: 4, dur: 0.06, gain: 0.1, at: i * 0.05 })
  else if (kind === 'time') {
    tone(e, { f: 784, dur: 0.6, gain: 0.1 })
    tone(e, { f: 1568, dur: 0.5, gain: 0.04 })
    tone(e, { f: 1175, dur: 0.6, gain: 0.08, at: 0.12 })
  } else sparkle(e)
}
// Last-ten-seconds warm woodblock metronome.
export function tick(urgent = false) {
  woodClick(urgent ? 1180 : 860, urgent ? 0.14 : 0.1)
}
export function fanfare(kind: 'start' | 'end' | 'record' = 'end') {
  if (!sound.value) return
  const seq =
    kind === 'start'
      ? [523.25, 659.25, 783.99]
      : kind === 'record'
        ? [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.5]
        : [392, 523.25, 659.25, 783.99]
  seq.forEach((f, i) => {
    marimba(f, 0.34, 0.14, i * 0.1, true)
    if (i === seq.length - 1) chime(f * 2, 0.55, 0.08, i * 0.1)
  })
}
// Cartoon bonk for the grumpy cloud: gentle, no explosion.
export function cloud() {
  boing(320, 115, 0.34, 0.13)
}

// Background music: warm kalimba & marimba pentatonic groove.
let musicTimer: number | undefined
let musicLayer = 0,
  layerUntil = 0
let musicStep = 0
let musicNext = 0
const bass = [0, 0, 7, 5],
  lead = [12, 16, 19, 16, 14, 12, 9, 12]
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
        at = Math.max(0, musicNext - c.ctx.currentTime),
        root = 261.63 * 2 ** (bass[bar] / 12)
      const accent = s % 2 === 0 ? 0.085 : 0.055
      marimba(root * 2 ** (lead[s] / 12) * 0.5, 0.28, accent, at, true)
      if (s % 4 === 0) {
        // Warm soft bass + fifth pad
        tone(c, { f: root * 0.5, dur: 0.55, gain: 0.085, type: 'sine', at }, c.music)
        tone(c, { f: root * 0.75, dur: 0.45, gain: 0.04, type: 'sine', at }, c.music)
      }
      if (musicNext < layerUntil && s % (musicLayer >= 8 ? 1 : 2) === 0)
        marimba(root * 2 ** (lead[s] / 12), 0.2, 0.03, at, true)
      musicNext += 0.28
      musicStep++
    }
  }, 120)
}
export function stopMusic() {
  layerUntil = 0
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
  cancelPrompt()
  narration?.stop()
  if (voice.value) speak('great')
}
function clip(ctx: AudioContext, name: string) {
  if (!clips.has(name))
    clips.set(
      name,
      fetch(
        name.includes('/')
          ? name
          : (document.documentElement.dataset.base || '/') + 'voice/' + name + '.mp3',
      )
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
  cancelPrompt()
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
let promptActive = false
function cancelPrompt() {
  if (promptActive) window.speechSynthesis?.cancel()
  promptActive = false
}
// Only use an installed Mandarin voice. All instructions also appear on screen.
export function promptVoice(text: string) {
  if (!voice.value || !sound.value || !volumes.voice || !window.speechSynthesis) return
  const synth = window.speechSynthesis
  const local = synth.getVoices().find((v) => v.localService && /^zh[-_]CN/i.test(v.lang))
  if (!local) return
  cancelPrompt()
  ticket++
  narration?.stop()
  const cue = new SpeechSynthesisUtterance(text)
  cue.voice = local
  cue.volume = volumes.voice
  cue.rate = 1.08
  promptActive = true
  synth.speak(cue)
}
export function silence() {
  cancelPrompt()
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
