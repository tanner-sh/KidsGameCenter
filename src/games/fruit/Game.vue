<script setup lang="ts">
import { ref, computed, inject, onMounted, watch } from 'vue'
import { useGame, type PlayProps } from '../../sdk'
import { profile } from '../../core/profile'
import { splash } from '../../sdk/audio'
import { optionsKey } from './options'
import { scene, flesh, powers, type Sprite } from './scene'
import { hits, type Point } from './tracking'
import { camera } from './camera'
const game = useGame(),
  props = defineProps<PlayProps>()
const { gesture, timed, home } = inject(optionsKey)!
const field = ref<HTMLElement>(),
  canvas = ref<HTMLCanvasElement>(),
  overlay = ref<HTMLCanvasElement>(),
  video = ref<HTMLVideoElement>()
const state = ref<'ready' | 'playing' | 'done'>('ready'),
  score = ref(0),
  seconds = ref(60),
  peak = ref(0),
  count = ref(0)
const cameraStatus = ref(''),
  preview = ref(true),
  notice = ref(''),
  connected = ref(false)
const slot = computed(() =>
  timed.value ? (gesture.value ? 'handbest' : 'touchbest') : gesture.value ? 'airbest' : 'freebest',
)
const best = ref(0),
  power = ref(''),
  allTime = ref(game.storage.read<number>('best') || 0)
const easy = !timed.value
const scale = props.level === 1 ? 1 : 0.89
let w = 900,
  r = 55,
  now = 0,
  remaining = 60,
  next = 0,
  combo = 0,
  last = -2,
  lastVoice = -10,
  double = 0,
  freeze = 0,
  rain = 0
let total = game.storage.read<number>('totalbest') || 0,
  melons = game.storage.read<number>('melonbest') || 0
let lastHand = '',
  stopCamera: (() => void) | undefined
type Body = Sprite & { vx: number; vy: number; omega: number }
let bodies: Body[] = []
type Stroke = { color: string; points: (Point & { t: number })[]; live: boolean }
const strokes = new Map<string, Stroke>()
let bursts: (Point & { age: number; color: string; text: string })[] = []
const colors = ['#28cdff', '#ff7c27', '#ff53a0', '#ffd82a']
const trailKey = 'fruitTrail:' + profile.id + ':' + props.level
const skin = ref(localStorage[trailKey] || '双彩')
const trails = () => [
  '双彩',
  '星光',
  ...(total >= 5 ? ['彩虹'] : []),
  ...(total >= 25 ? ['冰晶'] : []),
  ...(total >= 50 ? ['火焰'] : []),
  ...(total >= 100 ? ['樱花'] : []),
]
function choose(name: string) {
  skin.value = localStorage[trailKey] = name
}
function make(x: number, y: number, type: number): Body {
  return { x, y, type, r, side: 0, angle: 0, spin: 0, vx: 0, vy: 0, omega: Math.random() * 3 - 1.5 }
}
function ready() {
  best.value = game.storage.read<number>(slot.value) || 0
  bodies = [2, 0, 1].map((type, i) => make(w / 2 + (i - 1) * r * 2.4, 295, type))
}
function reset() {
  state.value = 'ready'
  now = next = combo = double = freeze = rain = score.value = peak.value = count.value = 0
  seconds.value = remaining = 60
  last = -2
  lastVoice = -10
  lastHand = ''
  strokes.clear()
  bursts = []
  notice.value = ''
  ready()
  connect()
}
function disconnect() {
  stopCamera?.()
  stopCamera = undefined
  strokes.clear()
  connected.value = false
}
function touch(reason = '') {
  disconnect()
  gesture.value = false
  notice.value = reason
  best.value = game.storage.read<number>(slot.value) || 0
}
function connect() {
  disconnect()
  if (!gesture.value || props.paused || state.value === 'done') return
  if (!profile.camera) return touch('家长已关闭摄像头')
  cameraStatus.value = '正在打开摄像头…'
  stopCamera = camera(
    video.value!,
    (points) => {
      if (!connected.value && state.value === 'ready') game.audio.speak('hands')
      connected.value = true
      cameraStatus.value = points.length ? '已识别 ' + points.length + ' 只手' : '请张开小手'
      for (const id of strokes.keys()) if (!points.some((p) => 'h' + p.id === id)) strokes.delete(id)
      points.forEach((p) => move('h' + p.id, { x: p.x * w, y: p.y * 600 }, p.moving))
    },
    touch,
  )
}
watch(
  () => props.paused,
  (v) => (v ? disconnect() : connect()),
)
watch(
  () => profile.camera,
  (v) => {
    if (!v && gesture.value) touch('家长已关闭摄像头')
  },
)
game.own(disconnect)
function save() {
  if (!count.value) return
  const store = game.storage
  allTime.value = Math.max(score.value, allTime.value)
  void store.save(slot.value, score.value)
  void store.submitScore(score.value)
  void store.save('totalbest', total)
  void store.save('melonbest', melons)
}
function finish() {
  if (state.value === 'done') return
  state.value = 'done'
  disconnect()
  save()
  best.value = Math.max(best.value, score.value)
  game.audio.speak('finish')
}
function launch() {
  const n = Math.min(
    [8, 12, 18][game.loop.tier] - bodies.filter((o) => !o.side).length,
    easy ? 3 : 5,
    1 + Math.floor(Math.random() * (props.level + 1)) + (seconds.value <= 10 ? 2 : 0),
  )
  for (let i = 0; i < n; i++) {
    const x = r + ((w - 2 * r) * (i + 0.2 + Math.random() * 0.6)) / n
    const type =
      Math.random() < 0.095
        ? 8 + Math.floor(Math.random() * (easy ? 4 : 5))
        : Math.floor(Math.random() * 8)
    const o = make(x, 610 + r, type)
    o.vx = (w / 2 - x) * (0.13 + Math.random() * 0.23)
    o.vy = -Math.sqrt(2 * gravity * (o.y - 140 - Math.random() * 145))
    bodies.push(o)
  }
  next =
    now + (rain > now ? 0.32 : easy ? 1.32 : Math.max(0.56, 1.12 - (60 - seconds.value) * 0.008)) * scale
}
const gravity = (easy ? 510 : 770) / scale
function advance(dt: number) {
  if (state.value === 'done') return
  now += dt
  power.value = [double > now ? '双倍积分' : '', freeze > now ? '冰冻' : '', rain > now ? '水果雨' : '']
    .filter(Boolean)
    .join(' · ')
  if (state.value === 'playing') {
    if (timed.value) {
      remaining -= dt
      if (remaining <= 0) {
        seconds.value = 0
        finish()
        return
      }
      if (remaining <= 10 && seconds.value > 10) {
        game.audio.speak('rush')
        lastVoice = now
      }
      seconds.value = Math.ceil(remaining)
    }
    if (now >= next && bodies.filter((o) => !o.side).length < [8, 12, 18][game.loop.tier]) launch()
  }
  for (const o of bodies) {
    const step = dt * (freeze > now && !o.side ? 0.48 : 1)
    o.spin += step * 1.7
    if (state.value === 'ready') o.angle = Math.sin(now + o.type) * 0.2
    else {
      o.vy += gravity * step
      o.y += o.vy * step
      o.x += o.vx * step
      o.angle += o.omega * step
    }
  }
  bodies = bodies.filter((o) => o.y <= 620 + r || o.vy < 0)
  bursts = bursts.filter((b) => (b.age += dt) < 0.67)
  for (const [id, s] of strokes) {
    while (s.points.length > (s.live ? 1 : 0) && now - s.points[0].t > 0.19) s.points.shift()
    if (!s.points.length) strokes.delete(id)
  }
}
function move(id: string, p: Point, moving: boolean) {
  if (props.paused || state.value === 'done') return
  let s = strokes.get(id)
  if (!s) {
    const used = new Set([...strokes.values()].map((s) => s.color))
    s = { color: colors.find((c) => !used.has(c)) || colors[strokes.size % 4], points: [], live: true }
    strokes.set(id, s)
  }
  const a = s.points.at(-1)
  if (!moving || (a && now - a.t > 0.22)) s.points = []
  s.points.push({ ...p, t: now })
  if (!moving || !a || (id.startsWith('h') && now - a.t > 0.22)) return
  const dx = p.x - a.x,
    dy = p.y - a.y,
    len = Math.hypot(dx, dy)
  if (len < 1) return
  for (const o of [...bodies]) {
    if (o.side || !hits(a, p, o, r)) continue
    if (state.value === 'ready') {
      state.value = 'playing'
      next = now + 0.7
      lastVoice = now
      for (const b of bodies) b.vy = -185
    }
    combo = now - last < 0.55 ? combo + 1 : 1
    if (gesture.value && combo > 1 && lastHand !== id) game.achievements.emit('双手达人')
    lastHand = id
    last = now
    peak.value = Math.max(peak.value, combo)
    const i = o.type
    if (i === 8) double = now + 5
    if (i === 9) freeze = now + 5
    if (i === 10) rain = now + 3
    if (i === 12) remaining = Math.min(90, remaining + 5)
    const points =
      (i === 11
        ? 50
        : combo >= 10
          ? 300
          : combo >= 8
            ? 200
            : combo >= 5
              ? 100
              : combo >= 3
                ? 45
                : combo === 2
                  ? 25
                  : 10) * (now < double ? 2 : 1)
    score.value += points
    count.value++
    total++
    if (i === 0) melons++
    if (count.value === 1) {
      game.achievements.emit('初次丰收')
      if (gesture.value) game.achievements.emit('隔空高手')
    }
    if (score.value >= 200) game.achievements.emit('水果高手')
    if (combo === 5) game.achievements.emit('闪电小手')
    if (melons === 100) game.achievements.emit('西瓜达人')
    if (total === 1000) game.achievements.emit('果园之王')
    save()
    splash(i, combo)
    if (now - lastVoice > 7 && (combo === 3 || i === 8)) {
      game.audio.speak(i === 8 ? 'gold' : ['combo', 'again', 'great'][Math.floor(Math.random() * 3)])
      lastVoice = now
    }
    bursts.push({
      x: o.x,
      y: o.y,
      age: 0,
      color: flesh[i],
      text: (powers[i - 8] || (combo > 1 ? combo + ' 连切' : '')) + ' +' + points,
    })
    bodies.splice(bodies.indexOf(o), 1)
    for (const side of [-1, 1])
      bodies.push({
        ...o,
        side,
        angle: Math.atan2(dy, dx),
        omega: side * 1.9,
        vx: o.vx * 0.35 + ((side * dy) / len) * 176,
        vy: o.vy * 0.2 - 130 - ((side * dx) / len) * 176,
      })
  }
}
function effects(c: CanvasRenderingContext2D) {
  c.lineCap = c.lineJoin = 'round'
  c.textAlign = 'center'
  for (const b of bursts) {
    c.globalAlpha = 1 - b.age / 0.67
    const n = Math.floor(40 * game.loop.quality.particles)
    c.fillStyle = b.color
    for (let j = 0; j < n; j++) {
      const a = j * 2.4,
        d = r * 0.65 + b.age * (76 + (j % 7) * 42)
      c.beginPath()
      c.arc(
        b.x + Math.cos(a) * d,
        b.y + Math.sin(a) * d + b.age * b.age * 220,
        (3 + (j % 6)) * (1 - b.age),
        0,
        Math.PI * 2,
      )
      c.fill()
    }
    c.font = 'bold ' + Math.min(33, r * 0.66) + 'px system-ui'
    c.lineWidth = 6
    c.strokeStyle = '#753124'
    c.fillStyle = '#fffadd'
    const x = Math.max(65, Math.min(w - 65, b.x)),
      y = b.y - r - b.age * 92
    c.strokeText(b.text, x, y)
    c.fillText(b.text, x, y)
  }
  c.globalAlpha = 1
  for (const s of strokes.values()) {
    const color =
      ({ 星光: '#ffd225', 冰晶: '#35ddff', 樱花: '#ff73cb', 火焰: '#ff5423' } as Record<string, string>)[
        skin.value
      ] || s.color
    c.shadowBlur = 12
    c.shadowColor = color
    s.points.forEach((p, j) => {
      if (!j) return
      const a = s.points[j - 1]
      c.beginPath()
      c.moveTo(a.x, a.y)
      c.lineTo(p.x, p.y)
      c.strokeStyle =
        skin.value === '彩虹' ? 'hsl(' + ((now * 190 + j * 15) % 360) + ' 100% 60%)' : color
      c.lineWidth = 3 + (Math.min(17, Math.hypot(p.x - a.x, p.y - a.y) * 0.4) * j) / s.points.length
      c.stroke()
      c.lineWidth *= 0.38
      c.strokeStyle = 'white'
      c.stroke()
    })
    const p = s.points.at(-1)
    if (p && s.live) {
      c.fillStyle = color
      c.strokeStyle = 'white'
      c.lineWidth = 3
      c.beginPath()
      c.arc(p.x, p.y, 10, 0, Math.PI * 2)
      c.fill()
      c.stroke()
    }
    c.shadowBlur = 0
  }
}
onMounted(() => {
  const el = field.value!,
    view = scene(canvas.value!),
    fx = overlay.value!,
    c = fx.getContext('2d')!
  game.own(view.dispose)
  function resize() {
    if (!el.clientHeight) return
    const old = w
    w = (600 * el.clientWidth) / el.clientHeight
    r = Math.min((easy ? 63 : 51) * scale, w * 0.127)
    for (const o of bodies) {
      o.x *= w / old
      o.vx *= w / old
      o.r = r
    }
    strokes.clear()
    if (state.value === 'ready') ready()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(el)
  game.own(() => observer.disconnect())
  resize()
  game.input.bind(fx, (e) => {
    if (gesture.value) return
    const id = 'p' + e.pointerId
    if (e.type === 'pointerdown') {
      strokes.delete(id)
      move(id, game.input.point(e, el, w, 600), false)
    } else if (e.type === 'pointermove' || e.type === 'pointerup')
      move(id, game.input.point(e, el, w, 600), true)
    if (e.type !== 'pointerdown' && e.type !== 'pointermove') {
      const s = strokes.get(id)
      if (s) s.live = false
    }
  })
  let settled = false
  game.loop.frame((dt) => {
    if (state.value === 'done' && settled) return
    settled = state.value === 'done'
    advance(dt)
    const ratio = game.loop.ratio,
      h = Math.round(el.clientHeight * ratio),
      width = Math.round(el.clientWidth * ratio)
    if (!h || !width) return
    if (fx.width !== width || fx.height !== h) {
      fx.width = width
      fx.height = h
    }
    c.setTransform(width / w, 0, 0, h / 600, 0, 0)
    c.clearRect(0, 0, w, 600)
    view.draw(bodies, w, 600, ratio, c)
    effects(c)
  })
  if (!props.paused) connect()
})
</script>
<template>
  <div ref="field" class="orchard">
    <canvas ref="canvas" class="fruit" /><canvas ref="overlay" class="effect" />
    <div class="hud">
      <b>⭐ {{ score }} 分</b><b v-if="timed" :class="{ rush: seconds <= 10 }">{{ seconds }} 秒</b
      ><button v-else-if="state === 'playing'" @click="finish">收获结算</button
      ><b v-else>最高 {{ allTime }}</b>
    </div>
    <div class="guide" v-if="state === 'ready'">
      <strong>{{
        gesture ? (connected ? '挥手切开西瓜' : '正在准备手势识别…') : '划过西瓜，开始吧！'
      }}</strong>
      <small>{{
        gesture ? '张开手掌挥动，握拳停下 · 画面仅在本机处理' : notice || '一笔切中多个，连切加分'
      }}</small>
    </div>
    <div class="power" v-else-if="state === 'playing'">{{ power || notice }}</div>
    <div v-show="gesture && state !== 'done'" class="camera">
      <video ref="video" muted autoplay playsinline v-show="preview" />
      <button @click="preview = !preview">{{ cameraStatus }} · {{ preview ? '隐藏' : '预览' }}</button>
      <button @click="touch()">切换触屏</button>
    </div>
    <div class="veil" v-if="state === 'done'">
      <div class="panel mini">
        <h2>丰收啦！</h2>
        <strong>⭐ {{ score }} 分</strong>
        <p>切开 {{ count }} 个 · 最高 {{ peak }} 连切</p>
        <p>{{ gesture ? '隔空' : '触屏' }}纪录 {{ best }} 分</p>
        <p>选择光轨 · 累计 {{ total }} 个</p>
        <div class="skins">
          <button v-for="s in trails()" :key="s" :aria-pressed="skin === s" @click="choose(s)">
            {{ s }}
          </button>
        </div>
        <small v-if="total < 100"
          >再切 {{ [5, 25, 50, 100].find((n) => n > total)! - total }} 个解锁新光轨</small
        >
        <div class="actions">
          <button class="secondary" @click="home">回首页</button
          ><button class="primary" @click="reset">再玩一局</button>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.orchard {
  height: 100%;
  position: relative;
  background:
    url(/park.svg) bottom center/100% auto no-repeat,
    linear-gradient(#86e3ed, #edffff 75%, #c3f195);
  overflow: hidden;
}
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.fruit {
  filter: drop-shadow(0 8px 6px #144b382b);
}
.effect {
  cursor: crosshair;
}
.hud,
.guide,
.power {
  position: absolute;
  pointer-events: none;
}
.hud {
  top: 3%;
  width: 100%;
  display: flex;
  justify-content: space-between;
  padding: 0 3%;
  font-size: clamp(15px, 3.5vmin, 32px);
}
.hud b,
.hud button,
.guide,
.camera button,
.skins button {
  background: #fffef1ef;
  box-shadow: 0 4px #20604d26;
  padding: 0.35em 0.9em;
  border-radius: 24px;
}
.hud button {
  pointer-events: auto;
}
.guide,
.power {
  left: 50%;
  transform: translateX(-50%);
  top: 69%;
  text-align: center;
  white-space: nowrap;
}
.power {
  top: 12%;
  color: #983573;
}
.guide {
  font-size: clamp(17px, 3.7vmin, 32px);
  color: #12644e;
}
small {
  display: block;
  font-size: 0.65em;
}
.camera {
  position: absolute;
  bottom: 2%;
  right: 2%;
  display: flex;
  align-items: end;
  gap: 6px;
  font-size: clamp(12px, 2vmin, 18px);
}
video {
  width: min(21vw, 19vh);
  max-height: 16vh;
  transform: scaleX(-1);
  border-radius: 16px;
  border: 3px solid white;
  object-fit: cover;
}
.camera button {
  min-height: 38px;
}
.rush {
  color: #c42a11;
}
.panel strong {
  font-size: 2em;
}
.skins {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
}
.skins [aria-pressed='true'] {
  background: #207859;
  color: white;
}
@media (max-height: 520px) {
  .guide {
    top: 65%;
  }
  .camera {
    font-size: 11px;
  }
  video {
    max-height: 13vh;
  }
}
</style>
