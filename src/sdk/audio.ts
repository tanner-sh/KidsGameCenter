import { ref } from 'vue'
const sources = new Set<AudioScheduledSourceNode>()
export const sound = ref(localStorage.mute !== 'yes')
let audio: AudioContext | undefined
export function note(freq = 520, duration = 0.14) {
  if (!sound.value || !window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
  const osc = audio.createOscillator(),
    gain = audio.createGain(),
    t = audio.currentTime
  osc.type = 'sine'
  osc.frequency.value = freq
  osc.connect(gain).connect(audio.destination)
  gain.gain.setValueAtTime(0.001, t)
  gain.gain.linearRampToValueAtTime(0.1, t + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration)
  track(osc)
  osc.start()
  osc.stop(t + duration)
}
export const voice = ref(localStorage.voice !== 'off')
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
export function speak(name: string) {
  if (!sound.value || !voice.value || !window.AudioContext) return
  audio ??= new AudioContext()
  const ctx = audio
  if (ctx.state === 'suspended') void ctx.resume()
  const id = ++ticket
  if (!clips.has(name))
    clips.set(
      name,
      fetch('/voice/' + name + '.mp3')
        .then((r) => r.arrayBuffer())
        .then((b) => ctx.decodeAudioData(b)),
    )
  void clips
    .get(name)!
    .then((buffer) => {
      if (id !== ticket) return
      narration?.stop()
      const node = (narration = ctx.createBufferSource())
      node.buffer = buffer
      node.connect(ctx.destination)
      track(node)
      node.start()
    })
    .catch(() => clips.delete(name))
}
// Layer a soft, filtered splash under a short pitched pop.
export function splash(type: number, chain: number) {
  if (!sound.value || !window.AudioContext) return
  audio ??= new AudioContext()
  const ctx = audio,
    t = ctx.currentTime
  const osc = ctx.createOscillator(),
    gain = ctx.createGain()
  osc.frequency.setValueAtTime(240 + type * 18 + Math.min(chain, 8) * 40, t)
  osc.frequency.exponentialRampToValueAtTime(880 + type * 55, t + 0.085)
  gain.gain.setValueAtTime(0.13, t)
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13)
  osc.connect(gain).connect(ctx.destination)
  track(osc)
  osc.start()
  osc.stop(t + 0.14)
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.16), ctx.sampleRate)
  const samples = buf.getChannelData(0)
  for (let i = 0; i < samples.length; i++)
    samples[i] = (Math.random() - 0.5) * 0.38 * (1 - i / samples.length) ** 3
  const noise = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 1400 + type * 200
  noise.buffer = buf
  noise.connect(filter).connect(ctx.destination)
  track(noise)
  noise.start()
}

function track(node: AudioScheduledSourceNode) {
  sources.add(node)
  node.onended = () => {
    node.disconnect()
    sources.delete(node)
  }
}
export function silence() {
  ticket++
  for (const node of sources) node.stop()
  sources.clear()
}
export async function play(blob: Blob, signal: AbortSignal) {
  if (!sound.value || !window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') await audio.resume()
  const buffer = await audio.decodeAudioData(await blob.arrayBuffer())
  if (signal.aborted || !sound.value) return
  const node = audio.createBufferSource()
  node.buffer = buffer
  node.connect(audio.destination)
  track(node)
  node.start()
}
