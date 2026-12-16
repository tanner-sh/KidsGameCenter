import { sound, voice, note, fanfare } from '../../sdk/audio'

let ctx: AudioContext | undefined
function ac() {
  if (!sound.value || typeof AudioContext === 'undefined') return undefined
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function tone(freq: number, dur = 0.12, type: OscillatorType = 'sine', gain = 0.16, slide?: number, delay = 0) {
  const c = ac()
  if (!c) return
  const t = c.currentTime + delay
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur)
  g.gain.setValueAtTime(0.001, t)
  g.gain.linearRampToValueAtTime(gain, t + 0.015)
  g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + dur + 0.02)
}

export function diceTick() {
  tone(380 + Math.random() * 240, 0.045, 'triangle', 0.1)
}

export function diceLand(n: number) {
  const scale = [392, 440, 494, 523, 587, 659]
  tone(scale[(n - 1) % 6], 0.18, 'triangle', 0.2)
  if (n === 6) tone(880, 0.22, 'sine', 0.18, 1046, 0.08)
}

export function takeoffSfx() {
  tone(260, 0.28, 'sine', 0.18, 780)
  tone(520, 0.22, 'triangle', 0.12, 1040, 0.07)
}

export function hopSfx(step = 0) {
  const notes = [440, 494, 523, 587, 659, 784]
  tone(notes[step % notes.length], 0.09, 'sine', 0.15)
}

export function boostSfx() {
  tone(523, 0.14, 'triangle', 0.16, 659, 0)
  tone(659, 0.14, 'triangle', 0.16, 784, 0.08)
  tone(784, 0.22, 'sine', 0.18, 1175, 0.16)
}

export function bumpSfx() {
  // 柔和搞笑的滑音，不吓到小朋友
  tone(520, 0.16, 'sine', 0.15, 240, 0)
  tone(320, 0.18, 'triangle', 0.12, 190, 0.12)
}

export function goalSfx() {
  tone(523, 0.15, 'triangle', 0.18, undefined, 0)
  tone(659, 0.15, 'triangle', 0.18, undefined, 0.1)
  tone(784, 0.18, 'triangle', 0.18, undefined, 0.2)
  tone(1046, 0.35, 'sine', 0.2, undefined, 0.3)
}

export function winSfx() {
  fanfare('record')
}

export function tapSfx() {
  note(560, 0.09)
}

let lastTalk = 0
export function say(text: string, urgent = false) {
  if (!sound.value || !voice.value) return
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  const now = Date.now()
  if (!urgent && now - lastTalk < 1200) return
  lastTalk = now
  try {
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'zh-CN'
    u.rate = 1.02
    u.pitch = 1.18
    window.speechSynthesis.speak(u)
  } catch {
    /* 忽略不支持语音合成的环境 */
  }
}

export function stopSay() {
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
  } catch {
    /* noop */
  }
}
