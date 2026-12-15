<script setup lang="ts">
import { badge } from '../../platform'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { note, progressKey, type PlayProps } from '../../platform'
import Fruit from './Fruit.vue'

const props = defineProps<PlayProps>()
const field = ref<HTMLDivElement>()
const width = ref(800)
const radius = computed(() => Math.min(props.level === 1 ? 54 : 43, width.value * 0.135))
const score = ref(0),
  seconds = ref(45)
const state = ref<'ready' | 'playing' | 'done'>('ready')
const recordKey = progressKey('fruit') + '-best'
const best = ref(Number(localStorage.getItem(recordKey)) || 0)
type Point = { x: number; y: number }
type Body = Point & {
  id: number
  type: number
  vx: number
  vy: number
  angle: number
  spin: number
  cut: boolean
}
const objects = ref<Body[]>([])
const bursts = ref<(Point & { id: number; age: number; label: string; color: string })[]>([])
const trail = ref<(Point & { time: number })[]>([])
let serial = 0,
  elapsed = 0,
  nextWave = 0,
  frame = 0,
  last = 0
let pointer: number | undefined,
  previous: Point | undefined,
  chain = 0,
  lastHit = -1
const gravity = props.level === 1 ? 680 : 1020

function reset() {
  elapsed = nextWave = score.value = 0
  seconds.value = 45
  state.value = 'ready'
  bursts.value = []
  objects.value = [1, 0, 2].map((type, i) => ({
    type,
    id: serial++,
    x: width.value / 2 + (i - 1) * radius.value * 2.4,
    y: 310,
    vx: 0,
    vy: 0,
    angle: (i - 1) * 15,
    spin: 0,
    cut: false,
  }))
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
      id: serial++,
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
    stop()
    if (score.value >= 20) badge('水果高手')
    best.value = Math.max(best.value, score.value)
    localStorage.setItem(recordKey, String(best.value))
    note(880, 0.4)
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
function tick(now: number) {
  if (state.value === 'playing' && !props.paused) advance(Math.min((now - last) / 1000, 0.1))
  last = now
  frame = requestAnimationFrame(tick)
}
function point(e: PointerEvent) {
  const rect = field.value!.getBoundingClientRect()
  return {
    x: ((e.clientX - rect.left) * width.value) / rect.width,
    y: ((e.clientY - rect.top) * 600) / rect.height,
  }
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
    note(480 + points * 95)
    bursts.value.push({
      id: serial++,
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
        id: serial++,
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
})
onMounted(() => {
  observer.observe(field.value!)
  last = performance.now()
  frame = requestAnimationFrame(tick)
})
onUnmounted(() => {
  observer.disconnect()
  cancelAnimationFrame(frame)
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
    <svg class="play" :viewBox="'0 0 ' + width + ' 600'">
      <g
        v-for="o in objects"
        :key="o.id"
        :class="{ whole: !o.cut }"
        :transform="
          'translate(' + o.x + ' ' + o.y + ') rotate(' + o.angle + ') scale(' + radius / 48 + ')'
        "
      >
        <Fruit :type="o.type" :cut="o.cut" />
      </g>
      <g
        v-for="b in bursts"
        :key="b.id"
        :transform="'translate(' + b.x + ' ' + b.y + ')'"
        :opacity="Math.min(1, (0.65 - b.age) * 4)"
      >
        <circle
          v-for="i in 10"
          :key="i"
          :transform="'rotate(' + 36 * i + ')'"
          :cy="radius + b.age * (i % 2 ? 155 : 98)"
          :r="8 - b.age * 10"
          :fill="b.color"
          stroke="white"
          stroke-width="1.5"
        />
        <text
          :y="-22 - b.age * 100"
          text-anchor="middle"
          fill="#ad451d"
          stroke="#fff"
          stroke-width="6"
          paint-order="stroke"
          :font-size="radius * 0.44"
        >
          {{ b.label }}
        </text>
      </g>
      <polyline
        :points="trail.map((p) => p.x + ',' + p.y).join(' ')"
        fill="none"
        stroke="white"
        stroke-width="9"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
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
.whole {
  filter: drop-shadow(0 5px 2px #255c5730);
}
.hud {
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
