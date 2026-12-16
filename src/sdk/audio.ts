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
  osc.type = 'triangle'
  osc.frequency.value = freq
  osc.connect(gain).connect(audio.destination)
  gain.gain.setValueAtTime(0.001, t)
  gain.gain.linearRampToValueAtTime(0.22, t + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration)
  track(osc)
  osc.start()
  osc.stop(t + duration)
}
export function speak(text: string) {
  if (!sound.value || !window.speechSynthesis) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'zh-CN'
  u.rate = 0.9
  speechSynthesis.speak(u)
}

function track(node: AudioScheduledSourceNode) {
  sources.add(node)
  node.onended = () => {
    node.disconnect()
    sources.delete(node)
  }
}
export function silence() {
  window.speechSynthesis?.cancel()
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
