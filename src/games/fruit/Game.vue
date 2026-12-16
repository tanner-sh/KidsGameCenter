<script setup lang="ts">
import { ref, computed, inject, onMounted, watch } from 'vue'
import { useGame, type PlayProps } from '../../sdk'
import { profile } from '../../core/profile'
import {
  splash,
  launchSound,
  swish,
  miss,
  power as powerSound,
  tick,
  fanfare,
  cloud as cloudSound,
  startMusic,
  stopMusic,
  preload,
  volumes,
  setVolume,
} from '../../sdk/audio'
import { optionsKey } from './options'
import { scene, flesh, powers } from './scene'
import { hits, type Point } from './tracking'
import { camera } from './camera'
import { Kind, comboPoints, multiBonus, waveAt, isCloud } from './kinds'
import {
  type Body,
  make,
  gravityFor,
  launchBatch,
  launchGap,
  batchSize,
  step,
  slice,
  compact,
  caps,
} from './physics'
const game = useGame(),
  props = defineProps<PlayProps>()
const { gesture, timed, home } = inject(optionsKey)!
const field = ref<HTMLElement>(),
  stainCanvas = ref<HTMLCanvasElement>(),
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
  connected = ref(false),
  waveName = ref(''),
  basket = ref(0),
  record = ref(false)
const slot = computed(() =>
  timed.value ? (gesture.value ? 'handbest' : 'touchbest') : gesture.value ? 'airbest' : 'freebest',
)
const best = ref(0),
  power = ref(''),
  allTime = ref(game.storage.read<number>('best') || 0)
const easy = !timed.value
const clouds = props.level === 2 && timed.value
const scale = props.level === 1 ? 1 : 0.89
const tutorialKey = 'fruitTutorial:' + profile.id,
  bigKey = 'fruitBig:' + profile.id
const showHint = ref(!localStorage[tutorialKey]),
  big = ref(localStorage[bigKey] === '1')
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
let w = 900,
  r = 55,
  now = 0,
  played = 0,
  remaining = 60,
  next = 0,
  combo = 0,
  last = -2,
  lastVoice = -10,
  double = 0,
  freeze = 0,
  rain = 0,
  hitstop = 0,
  shake = 0,
  seen = 0,
  lostHint = false,
  dirty = false,
  lastSave = 0
let total = game.storage.read<number>('totalbest') || 0,
  melons = game.storage.read<number>('melonbest') || 0
let lastHand = '',
  stopCamera: (() => void) | undefined,
  relayout = () => {}
let bodies: Body[] = []
type Stroke = { color: string; points: (Point & { t: number })[]; live: boolean }
const strokes = new Map<string, Stroke>()
type Burst = Point & { age: number; color: string; text: string }
let bursts: Burst[] = []
type Stain = Point & { age: number; color: string; size: number; seed: number }
let stains: Stain[] = [],
  stainDirty = false
const colors = ['#28cdff', '#ff7c27', '#ff53a0', '#ffd82a']
const trailKey = 'fruitTrail:' + profile.id + ':' + props.level
const skin = ref(localStorage[trailKey] || '双彩')
const trails = () => [
  '双彩',
  '星光',
  '清晰',
  ...(total >= 5 ? ['彩虹'] : []),
  ...(total >= 25 ? ['冰晶'] : []),
  ...(total >= 50 ? ['火焰'] : []),
  ...(total >= 100 ? ['樱花'] : []),
]
function choose(name: string) {
  skin.value = localStorage[trailKey] = name
}
function toggleBig() {
  big.value = !big.value
  localStorage[bigKey] = big.value ? '1' : '0'
  relayout()
}
function vol(kind: 'sfx' | 'voice' | 'music', e: Event) {
  setVolume(kind, +(e.target as HTMLInputElement).value)
}
function ready() {
  best.value = game.storage.read<number>(slot.value) || 0
  bodies = [2, 0, 1].map((type, i) => make(w / 2 + (i - 1) * r * 2.4, 295, type, r))
}
function reset() {
  state.value = 'ready'
  now = next = combo = double = freeze = rain = played = hitstop = shake = lastSave = 0
  score.value = peak.value = count.value = basket.value = 0
  seconds.value = remaining = 60
  last = -2
  lastVoice = -10
  lastHand = ''
  seen = 0
  dirty = lostHint = record.value = false
  waveName.value = ''
  strokes.clear()
  bursts = []
  stains = []
  stainDirty = true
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
      if (points.length) seen = now
      cameraStatus.value = points.length ? '已识别 ' + points.length + ' 只手' : '请张开小手'
      for (const id of strokes.keys()) if (!points.some((p) => 'h' + p.id === id)) strokes.delete(id)
      points.forEach((p) => move('h' + p.id, { x: p.x * w, y: p.y * 600 }, p.moving))
    },
    touch,
  )
}
watch(
  () => props.paused,
  (v) => {
    if (v) {
      flush()
      stopMusic()
      disconnect()
    } else {
      connect()
      if (state.value === 'playing') startMusic()
    }
  },
)
watch(
  () => profile.camera,
  (v) => {
    if (!v && gesture.value) touch('家长已关闭摄像头')
  },
)
game.own(disconnect)
game.own(stopMusic)
// Saves are batched: cuts only mark the state dirty; it is written every few seconds and at the end.
function flush() {
  if (!dirty || !count.value) return
  dirty = false
  lastSave = now
  const store = game.storage
  allTime.value = Math.max(score.value, allTime.value)
  void store.save(slot.value, score.value)
  void store.submitScore(score.value)
  void store.save('totalbest', total)
  void store.save('melonbest', melons)
}
game.own(flush)
function finish() {
  if (state.value === 'done') return
  state.value = 'done'
  disconnect()
  stopMusic()
  dirty = true
  flush()
  record.value = score.value > best.value && score.value > 0
  best.value = Math.max(best.value, score.value)
  fanfare(record.value ? 'record' : 'end')
  game.audio.speak('finish')
}
const gravity = gravityFor(easy, scale)
const cap = () => caps[game.loop.tier]
const airborne = () => bodies.reduce((n, o) => n + (o.side ? 0 : 1), 0)
function launch() {
  const wave = waveAt(played)
  const n = batchSize({
    cap: cap(),
    airborne: airborne(),
    easy,
    level: props.level,
    wave,
    rush: timed.value && seconds.value <= 10,
  })
  if (n) {
    bodies.push(...launchBatch({ w, r, gravity, count: n, easy, wave, clouds }))
    launchSound()
  }
  next = now + launchGap({ rain: rain > now, easy, elapsed: played, wave, scale })
}
function advance(real: number) {
  if (state.value === 'done') return
  let dt = real
  if (hitstop > 0) {
    hitstop -= real
    dt = real * 0.12
  }
  shake = Math.max(0, shake - real * 5)
  now += dt
  power.value = [double > now ? '双倍积分' : '', freeze > now ? '冰冻' : '', rain > now ? '水果雨' : '']
    .filter(Boolean)
    .join(' · ')
  if (state.value === 'playing') {
    played += dt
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
      const s = Math.ceil(remaining)
      if (s !== seconds.value && s <= 10) tick(s <= 3)
      seconds.value = s
      const name = waveAt(played).name
      if (name !== waveName.value) waveName.value = name
    }
    if (now >= next && airborne() < cap()) launch()
    if (dirty && now - lastSave > 3) flush()
    const lost = gesture.value && connected.value && now - seen > 1.5
    if (lost !== lostHint) {
      lostHint = lost
      notice.value = lost ? '把小手移到画面里来' : ''
    }
  }
  const missed = step(bodies, dt, { gravity, frozen: freeze > now, idle: state.value === 'ready', now })
  if (missed) {
    miss()
    if (easy) basket.value++
  }
  for (const b of bursts) b.age += dt
  compact(bursts, (b) => b.age < 0.67)
  for (const s of stains) s.age += real
  const before = stains.length
  compact(stains, (s) => s.age < 4)
  if (before) stainDirty = true
  for (const [id, s] of strokes) {
    while (s.points.length > (s.live ? 1 : 0) && now - s.points[0].t > 0.19) s.points.shift()
    if (!s.points.length) strokes.delete(id)
  }
}
function cutPower(i: number) {
  if (i === Kind.Double) {
    double = now + 5
    powerSound('double')
  } else if (i === Kind.Freeze) {
    freeze = now + 5
    powerSound('freeze')
  } else if (i === Kind.Rain) {
    rain = now + 3
    powerSound('rain')
  } else if (i === Kind.Time) {
    remaining = Math.min(90, remaining + 5)
    powerSound('time')
  } else if (i === Kind.Bonus) powerSound('bonus')
}
function begin() {
  state.value = 'playing'
  next = now + 0.7
  lastVoice = now
  for (const b of bodies) b.vy = -185
  if (showHint.value) {
    showHint.value = false
    localStorage[tutorialKey] = '1'
  }
  fanfare('start')
  startMusic()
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
  swish(Math.min(1, len / 70))
  let cuts = 0
  // Walk backwards: slicing removes index k and appends halves, which never shifts lower indexes.
  for (let k = bodies.length - 1; k >= 0; k--) {
    const o = bodies[k]
    if (!o || o.side || !hits(a, p, o, r)) continue
    if (state.value === 'ready') begin()
    const i = o.type
    if (isCloud(i)) {
      combo = 0
      last = -2
      if (timed.value) remaining = Math.max(1, remaining - 3)
      cloudSound()
      shake = calm ? 0 : 0.5
      bursts.push({ x: o.x, y: o.y, age: 0, color: '#8f98ab', text: '乌云！-3 秒' })
      bodies.splice(k, 1)
      continue
    }
    cuts++
    combo = now - last < 0.55 ? combo + 1 : 1
    if (gesture.value && combo > 1 && lastHand !== id) game.achievements.emit('双手达人')
    lastHand = id
    last = now
    peak.value = Math.max(peak.value, combo)
    cutPower(i)
    const points = comboPoints(combo, i, now < double)
    score.value += points
    count.value++
    total++
    if (i === Kind.Melon) melons++
    if (count.value === 1) {
      game.achievements.emit('初次丰收')
      if (gesture.value) game.achievements.emit('隔空高手')
    }
    if (score.value >= 200) game.achievements.emit('水果高手')
    if (combo === 5) game.achievements.emit('闪电小手')
    if (melons === 100) game.achievements.emit('西瓜达人')
    if (total === 1000) game.achievements.emit('果园之王')
    dirty = true
    splash(i, combo)
    if (!calm) hitstop = Math.max(hitstop, combo >= 5 ? 0.06 : 0.035)
    if (combo >= 8 && !calm) shake = Math.max(shake, 0.25)
    if (now - lastVoice > 7 && (combo === 3 || i === Kind.Double)) {
      game.audio.speak(i === Kind.Double ? 'gold' : ['combo', 'again', 'great'][Math.floor(Math.random() * 3)])
      lastVoice = now
    }
    bursts.push({
      x: o.x,
      y: o.y,
      age: 0,
      color: flesh[i],
      text: (powers[i - 8] || (combo > 1 ? combo + ' 连切' : '')) + ' +' + points,
    })
    if (stains.length < [3, 6, 12][game.loop.tier])
      stains.push({ x: o.x, y: o.y, age: 0, color: flesh[i], size: r * (0.9 + Math.random() * 0.5), seed: Math.random() * 9 })
    stainDirty = true
    bodies.splice(k, 1)
    bodies.push(...slice(o, dx, dy, len))
  }
  const bonus = multiBonus(cuts)
  if (bonus) {
    score.value += bonus
    dirty = true
    bursts.push({ x: p.x, y: Math.max(90, p.y - r), age: 0, color: '#ffd82a', text: '一刀' + cuts + '果 +' + bonus })
    if (now - lastVoice > 3) {
      game.audio.speak('great')
      lastVoice = now
    }
  }
}
function effects(c: CanvasRenderingContext2D) {
  c.lineCap = c.lineJoin = 'round'
  c.textAlign = 'center'
  for (const b of bursts) {
    c.globalAlpha = 1 - b.age / 0.67
    const n = Math.floor(40 * game.loop.quality.particles)
    c.fillStyle = b.color
    c.beginPath()
    for (let j = 0; j < n; j++) {
      const a = j * 2.4,
        d = r * 0.65 + b.age * (76 + (j % 7) * 42),
        rad = (3 + (j % 6)) * (1 - b.age),
        px = b.x + Math.cos(a) * d,
        py = b.y + Math.sin(a) * d + b.age * b.age * 220
      c.moveTo(px + rad, py)
      c.arc(px, py, rad, 0, Math.PI * 2)
    }
    c.fill()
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
      (
        {
          星光: '#ffd225',
          冰晶: '#35ddff',
          樱花: '#ff73cb',
          火焰: '#ff5423',
          清晰: '#0072b2',
        } as Record<string, string>
      )[skin.value] || s.color
    // A wide translucent underlay replaces shadowBlur, which is very slow on low-end GPUs.
    for (const [j, p] of s.points.entries()) {
      if (!j) continue
      const a = s.points[j - 1]
      const width = 3 + (Math.min(17, Math.hypot(p.x - a.x, p.y - a.y) * 0.4) * j) / s.points.length
      c.beginPath()
      c.moveTo(a.x, a.y)
      c.lineTo(p.x, p.y)
      c.globalAlpha = 0.25
      c.strokeStyle = color
      c.lineWidth = width * 2.2
      c.stroke()
      c.globalAlpha = 1
      c.strokeStyle = skin.value === '彩虹' ? 'hsl(' + ((now * 190 + j * 15) % 360) + ' 100% 60%)' : color
      c.lineWidth = width
      c.stroke()
      c.strokeStyle = 'white'
      c.lineWidth = width * 0.38
      c.stroke()
    }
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
  }
}
// Juice stains live on a layer behind the fruit and fade out.
function paintStains(c: CanvasRenderingContext2D) {
  for (const s of stains) {
    c.globalAlpha = 0.4 * (1 - s.age / 4)
    c.fillStyle = s.color
    c.beginPath()
    c.ellipse(s.x, s.y, s.size, s.size * 0.8, s.seed, 0, Math.PI * 2)
    for (let j = 0; j < 5; j++) {
      const a = s.seed + j * 1.3,
        d = s.size * (1 + (j % 3) * 0.35)
      c.moveTo(s.x + Math.cos(a) * d + s.size * 0.18, s.y + Math.sin(a) * d)
      c.arc(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, s.size * (0.12 + (j % 2) * 0.08), 0, Math.PI * 2)
    }
    c.fill()
  }
  c.globalAlpha = 1
}
onMounted(() => {
  const el = field.value!,
    view = scene(canvas.value!),
    fx = overlay.value!,
    c = fx.getContext('2d')!,
    sc = stainCanvas.value!,
    sctx = sc.getContext('2d')!
  game.own(view.dispose)
  preload(['combo', 'again', 'great', 'gold', 'rush', 'finish', 'hands'])
  function resize() {
    if (!el.clientHeight) return
    const old = w,
      k = big.value ? 1.3 : 1
    w = (600 * el.clientWidth) / el.clientHeight
    r = Math.min((easy ? 63 : 51) * scale * k, w * 0.127 * k)
    for (const o of bodies) {
      o.x *= w / old
      o.vx *= w / old
      o.r = r
    }
    strokes.clear()
    stainDirty = true
    if (state.value === 'ready') ready()
  }
  relayout = resize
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
    } else if (e.type === 'pointermove' || e.type === 'pointerup') move(id, game.input.point(e, el, w, 600), true)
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
    el.style.transform = shake > 0 ? `translate(${(Math.random() - 0.5) * shake * 14}px,${(Math.random() - 0.5) * shake * 14}px)` : ''
    if (fx.width !== width || fx.height !== h) {
      fx.width = sc.width = width
      fx.height = sc.height = h
      stainDirty = true
    }
    if (stainDirty || stains.length) {
      sctx.setTransform(width / w, 0, 0, h / 600, 0, 0)
      sctx.clearRect(0, 0, w, 600)
      paintStains(sctx)
      stainDirty = false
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
    <canvas ref="stainCanvas" class="stain" /><canvas ref="canvas" class="fruit" /><canvas ref="overlay" class="effect" />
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
    <div class="tutor" v-if="showHint && state === 'ready' && !gesture" aria-hidden="true"><i>👆</i></div>
    <div class="opts" v-if="state === 'ready'">
      <button :aria-pressed="big" @click="toggleBig">大水果：{{ big ? '开' : '关' }}</button>
    </div>
    <div class="power" v-else-if="state === 'playing'">
      <small v-if="waveName">{{ waveName }}</small
      >{{ power || notice }}
    </div>
    <div class="basket" v-if="easy && state === 'playing'" :key="basket" :class="{ wobble: basket }">🧺</div>
    <div v-show="gesture && state !== 'done'" class="camera">
      <video ref="video" muted autoplay playsinline v-show="preview" />
      <button @click="preview = !preview">{{ cameraStatus }} · {{ preview ? '隐藏' : '预览' }}</button>
      <button @click="touch()">切换触屏</button>
    </div>
    <div class="veil" v-if="state === 'done'">
      <div class="panel mini">
        <h2>{{ record ? '新纪录！' : '丰收啦！' }}</h2>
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
        <div class="vols">
          <label>音效<input type="range" min="0" max="1" step="0.1" :value="volumes.sfx" @input="vol('sfx', $event)" /></label>
          <label>语音<input type="range" min="0" max="1" step="0.1" :value="volumes.voice" @input="vol('voice', $event)" /></label>
          <label>音乐<input type="range" min="0" max="1" step="0.1" :value="volumes.music" @input="vol('music', $event)" /></label>
        </div>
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
.stain {
  pointer-events: none;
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
.tutor {
  position: absolute;
  top: 44%;
  left: 0;
  width: 100%;
  pointer-events: none;
}
.tutor i {
  position: absolute;
  font-style: normal;
  font-size: clamp(32px, 7vmin, 64px);
  animation: swipe 1.8s ease-in-out infinite;
}
@keyframes swipe {
  from {
    left: 30%;
    opacity: 0;
  }
  15% {
    opacity: 1;
  }
  80% {
    opacity: 1;
  }
  to {
    left: 66%;
    opacity: 0;
  }
}
.opts {
  position: absolute;
  left: 2%;
  bottom: 2%;
  font-size: clamp(12px, 2vmin, 18px);
}
.opts button {
  background: #fffef1ef;
  box-shadow: 0 4px #20604d26;
  padding: 0.35em 0.9em;
  min-height: 38px;
  border-radius: 24px;
}
.opts [aria-pressed='true'] {
  background: #207859;
  color: white;
}
.basket {
  position: absolute;
  left: 50%;
  bottom: 1%;
  font-size: clamp(28px, 6vmin, 52px);
  transform: translateX(-50%);
  pointer-events: none;
}
.basket.wobble {
  animation: wobble 0.5s;
}
@keyframes wobble {
  20% {
    transform: translateX(-50%) rotate(-14deg);
  }
  50% {
    transform: translateX(-50%) rotate(12deg);
  }
  80% {
    transform: translateX(-50%) rotate(-6deg);
  }
}
.vols {
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
  font-size: 0.8em;
}
.vols input {
  width: 70px;
  vertical-align: middle;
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
