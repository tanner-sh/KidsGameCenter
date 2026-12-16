<script setup lang="ts">
import { scene, svgTexture } from '../../engines/pixi'
import { useGame } from '../../sdk'
import { computed, shallowRef, onMounted, onUnmounted, ref, watch } from 'vue'
import { type PlayProps } from '../../sdk'
import Fruit from './Fruit.vue'
const game = useGame()
const layer = ref<HTMLElement>(),
  effects = ref<HTMLCanvasElement>()

const props = defineProps<PlayProps>()
const field = ref<HTMLDivElement>()
const width = ref(800)
const radius = computed(() => Math.min(props.level === 1 ? 54 : 43, width.value * 0.135))
const score = ref(0),
  seconds = ref(45)
const state = ref<'ready' | 'playing' | 'done'>('ready')
const best = ref(game.storage.read<number>('best') || 0)
type Point = { x: number; y: number }
type Body = Point & {
  type: number
  vx: number
  vy: number
  angle: number
  spin: number
  cut: boolean
}
const objects = shallowRef<Body[]>([])
const bursts = shallowRef<(Point & { age: number; label: string; color: string })[]>([])
const trail = shallowRef<(Point & { time: number })[]>([])
let elapsed = 0,
  nextWave = 0
let pointer: number | undefined,
  previous: Point | undefined,
  chain = 0,
  lastHit = -1
const gravity = props.level === 1 ? 680 : 1020

function reset() {
  lastHit = -1
  chain = 0
  elapsed = nextWave = score.value = 0
  seconds.value = 45
  state.value = 'ready'
  bursts.value = []
  objects.value = [1, 0, 2].map((type, i) => ({
    type,
    x: width.value / 2 + (i - 1) * radius.value * 2.4,
    y: 310,
    vx: 0,
    vy: 0,
    angle: (i - 1) * 15,
    spin: 0,
    cut: false,
  }))
  render()
}
function launch() {
  const count = 1 + Math.floor(Math.random() * (props.level + 1))
  const w = width.value,
    r = radius.value
  const apex = 145 + Math.random() * 155
  for (let i = 0; i < count; i++) {
    const x = r + ((w - 2 * r) * (i + 0.2 + Math.random() * 0.6)) / count
    const y = 600 + r
    const vy = -Math.sqrt(2 * gravity * (y - apex))
    objects.value.push({
      type: Math.floor(Math.random() * 4),
      x,
      y,
      vx: (w / 2 - x) * (0.15 + Math.random() * 0.22),
      vy,
      angle: 0,
      spin: Math.random() * 240 - 120,
      cut: false,
    })
  }
  nextWave = elapsed + (props.level === 1 ? 1.32 : 0.95)
}
function advance(dt: number) {
  elapsed += dt
  seconds.value = Math.max(0, Math.ceil(45 - elapsed))
  if (!seconds.value) {
    state.value = 'done'
    cancel?.()
    stop()
    if (score.value >= 20) game.achievements.emit('水果高手')
    best.value = Math.max(best.value, score.value)
    void game.storage.submitScore(best.value)
    game.audio.note(880, 0.4)
    return
  }
  if (elapsed >= nextWave) launch()
  for (const item of objects.value) {
    item.x += item.vx * dt
    item.vy += gravity * dt
    item.y += item.vy * dt
    item.angle += item.spin * dt
  }
  objects.value = objects.value.filter((o) => o.y < 600 + radius.value || o.vy < 0)
  for (const b of bursts.value) b.age += dt
  bursts.value = bursts.value.filter((b) => b.age < 0.65)
  trail.value = trail.value.filter((p) => elapsed - p.time < 0.14)
}
let render = () => {}
let cancel: (() => void) | undefined
async function init() {
  const el = layer.value!
  const images = await Promise.all(Array.from(el.querySelectorAll('svg'), svgTexture))
  game.signal.throwIfAborted()
  const view = await scene(game, el, () => render())
  render = () => {
    if (!el.clientHeight) return
    const w = width.value,
      r = radius.value
    view.begin(w, 600)
    if (game.loop.quality.shadows) {
      for (const o of objects.value)
        view.sprite(images[o.type + (o.cut ? 4 : 0)], o.x, o.y + 4, (r * 128) / 48, o.angle, 0.15)
    }
    for (const o of objects.value)
      view.sprite(images[o.type + (o.cut ? 4 : 0)], o.x, o.y, (r * 128) / 48, o.angle)
    view.end()
    const canvas = effects.value!,
      scale = (game.loop.ratio * el.clientHeight) / 600
    const cw = Math.round(w * scale),
      ch = Math.round(600 * scale)
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw
      canvas.height = ch
    }
    const c = canvas.getContext('2d')!
    c.setTransform(scale, 0, 0, scale, 0, 0)
    c.clearRect(0, 0, w, 600)
    c.lineCap = c.lineJoin = 'round'
    c.strokeStyle = 'white'
    c.textAlign = 'center'
    for (const b of bursts.value) {
      c.globalAlpha = Math.min(1, (0.65 - b.age) * 4)
      const n = Math.round(10 * game.loop.quality.particles)
      c.fillStyle = b.color
      c.lineWidth = 1.5
      for (let i = 0; i < n; i++) {
        const a = (i * Math.PI * 2) / n,
          d = r + b.age * (i % 2 ? 155 : 98)
        c.beginPath()
        c.arc(b.x + d * Math.sin(a), b.y + d * Math.cos(a), 8 - b.age * 10, 0, Math.PI * 2)
        c.fill()
        c.stroke()
      }
      c.font = 'bold ' + r * 0.44 + 'px sans-serif'
      c.fillStyle = '#ad451d'
      c.lineWidth = 6
      c.strokeText(b.label, b.x, b.y - 22 - b.age * 100)
      c.fillText(b.label, b.x, b.y - 22 - b.age * 100)
    }
    c.globalAlpha = 1
    c.lineWidth = 9
    c.beginPath()
    for (const p of trail.value) c.lineTo(p.x, p.y)
    c.stroke()
  }
  render()
}
function point(e: PointerEvent) {
  return game.input.point(e, field.value!, width.value, 600)
}
function down(e: PointerEvent) {
  if (props.paused || pointer !== undefined || state.value === 'done' || e.button !== 0) return
  field.value!.setPointerCapture(e.pointerId)
  pointer = e.pointerId
  chain = 0
  previous = point(e)
  trail.value = [{ ...previous, time: elapsed }]
}
function move(e: PointerEvent) {
  if (pointer !== e.pointerId || !previous || props.paused) return
  const a = previous,
    b = point(e),
    dx = b.x - a.x,
    dy = b.y - a.y
  const length = Math.hypot(dx, dy)
  if (length < 1) return
  if (state.value === 'ready') {
    state.value = 'playing'
    cancel = game.loop.frame((dt) => {
      advance(dt)
      render()
    })
    nextWave = 0.65
    for (const o of objects.value) o.vy = -190
  }
  previous = b
  trail.value.push({ ...b, time: elapsed })
  // Test the entire swipe segment so fast gestures also cut fruit between events.
  for (const o of [...objects.value]) {
    if (o.cut) continue
    const t = Math.max(0, Math.min(1, ((o.x - a.x) * dx + (o.y - a.y) * dy) / (length * length)))
    if (Math.hypot(o.x - a.x - t * dx, o.y - a.y - t * dy) > radius.value) continue
    chain = elapsed - lastHit < 0.55 ? chain + 1 : 1
    lastHit = elapsed
    const points = Math.min(chain, 5)
    score.value += points
    game.audio.note(480 + points * 95)
    bursts.value.push({
      x: o.x,
      y: o.y,
      age: 0,
      label: chain > 1 ? chain + '连切 +' + points : '+1',
      color: ['#ff5169', '#ffcec1', '#ffb725', '#ba83fc'][o.type],
    })
    objects.value.splice(objects.value.indexOf(o), 1)
    for (const side of [-1, 1]) {
      objects.value.push({
        ...o,
        cut: true,
        angle: (Math.atan2(dy, dx) * 180) / Math.PI + (side === 1 ? 180 : 0),
        vx: o.vx * 0.4 - ((side * dy) / length) * 150,
        vy: o.vy * 0.25 - 105 + ((side * dx) / length) * 150,
        spin: side * 145,
      })
    }
  }
}
function stop() {
  pointer = previous = undefined
  trail.value = []
}
function up(e: PointerEvent) {
  if (pointer === e.pointerId) {
    move(e)
    pointer = previous = undefined
  }
}
watch(() => props.paused, stop)
const observer = new ResizeObserver(([entry]) => {
  const { width: w, height: h } = entry.contentRect
  if (!w || !h) return
  const next = (600 * w) / h
  for (const o of objects.value) o.x *= next / width.value
  width.value = next
  stop()
  if (state.value === 'ready') reset()
  else render()
})
onMounted(() => {
  observer.observe(field.value!)
  game.defer(init())
})
onUnmounted(() => {
  observer.disconnect()
})
</script>
<template>
  <div
    class="orchard"
    ref="field"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="stop"
  >
    <svg class="land" :viewBox="'0 0 ' + width + ' 600'">
      <circle :cx="width * 0.79" cy="128" :r="Math.min(64, width * 0.15)" fill="#fff9b4" />
      <g :transform="'scale(' + width / 1000 + ' 1)'">
        <path
          fill="white"
          opacity=".8"
          d="M-30 160Q10 90 65 110C95 30 204 50 209 121Q300 100 300 160ZM690 210Q694 165 752 173C757 115 842 119 867 171Q920 105 995 170L1050 210Z"
        />
        <path fill="#87dcb0" d="M0 441Q216 252 505 455Q800 260 1000 402V600H0Z" />
        <path fill="#b7e86c" d="M0 457Q284 370 602 520Q855 403 1000 440V600H0Z" />
        <path fill="#69cd81" d="M0 550Q330 423 670 548Q810 493 1000 511V600H0Z" />
      </g>
      <g
        v-for="i in Math.ceil(width / 39)"
        :key="i"
        :transform="'translate(' + (i * 39 - 18) + ' ' + (527 + ((i * i * 17) % 65)) + ')'"
      >
        <path d="M0 0Q-15 -20 -2 -9Q4 -27 6 -9Q22 -14 10 0Z" fill="#319f71" opacity=".6" />
        <circle v-if="i % 3 === 0" cy="-11" r="7" fill="#fff9c0" />
      </g>
    </svg>
    <div class="hud">
      <span>⭐ {{ score }} 分</span><span :class="{ urgent: seconds <= 10 }">{{ seconds }} 秒</span>
    </div>
    <div class="play" ref="layer">
      <svg v-for="i in 8" :key="i" class="source" width="256" height="256" viewBox="-64 -64 128 128">
        <Fruit :type="(i - 1) % 4" :cut="i > 4" />
      </svg>
      <canvas ref="effects" class="play"></canvas>
    </div>
    <div class="guide" v-if="state === 'ready'">
      滑过水果开始吧！<small>一笔切中多个，连切加分</small>
    </div>
    <div v-if="state === 'done'" class="veil">
      <div class="panel mini">
        <h2>丰收啦！</h2>
        <strong>⭐ {{ score }} 分</strong>
        <p>本机最高 {{ best }} 分</p>
        <button class="primary" @click="reset">再玩一局</button>
      </div>
    </div>
  </div>
</template>
<style scoped>
.orchard {
  height: 100%;
  position: relative;
  overflow: hidden;
  background: linear-gradient(#72d8fa, #e1ffed 73%);
  cursor: crosshair;
}
.land,
.play {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.source {
  display: none;
}
.hud {
  z-index: 1;
  position: absolute;
  top: 3%;
  width: 100%;
  display: flex;
  justify-content: space-between;
  padding: 0 4%;
  font-size: clamp(17px, 3.3vmin, 32px);
}
.hud span,
.guide {
  border-radius: 32px;
  background: #fffcefef;
  padding: 0.35em 0.9em;
  box-shadow: 0 4px 0 #265a6924;
}
.urgent {
  color: #cb391c;
}
.guide {
  position: absolute;
  top: 69%;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  text-align: center;
  font-size: clamp(16px, 3.6vmin, 34px);
  pointer-events: none;
}
small {
  display: block;
  font-size: 0.66em;
  color: #387768;
}
strong {
  font-size: 2em;
}
</style>
