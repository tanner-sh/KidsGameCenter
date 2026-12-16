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
} from '../../sdk/audio'
import { optionsKey } from './options'
import { scene, flesh, powers } from './scene'
import { hits, type Point } from './tracking'
import { camera } from './camera'
import { powerEffect, cutAchievements, MAX_TIME } from './rules'
import Hud from './Hud.vue'
import CameraPanel from './CameraPanel.vue'
import ResultPanel from './ResultPanel.vue'
import { STROKE_COLORS } from './trail'
import { createCombo } from './combo'
import { createFx, type Stroke } from './fx'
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
  cam = ref<InstanceType<typeof CameraPanel>>()
const state = ref<'ready' | 'playing' | 'done'>('ready'),
  score = ref(0),
  seconds = ref(60),
  peak = ref(0),
  count = ref(0)
const cameraStatus = ref(''),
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
const streak = createCombo()
const strokes = new Map<string, Stroke>()
const juice = createFx({ particles: () => game.loop.quality.particles, tier: () => game.loop.tier, calm })
const buzz = (ms: number) => {
  if (!calm && navigator.vibrate) navigator.vibrate(ms)
}
const colors = STROKE_COLORS
const trailKey = 'fruitTrail:' + profile.id + ':' + props.level
const skin = ref(localStorage[trailKey] || '双彩')
function choose(name: string) {
  skin.value = localStorage[trailKey] = name
}
function toggleBig() {
  big.value = !big.value
  localStorage[bigKey] = big.value ? '1' : '0'
  relayout()
}
function ready() {
  best.value = game.storage.read<number>(slot.value) || 0
  bodies = [2, 0, 1].map((type, i) => make(w / 2 + (i - 1) * r * 2.4, 295, type, r))
}
function reset() {
  state.value = 'ready'
  now = next = double = freeze = rain = played = hitstop = shake = lastSave = 0
  score.value = peak.value = count.value = basket.value = 0
  seconds.value = remaining = 60
  streak.reset()
  lastVoice = -10
  lastHand = ''
  seen = 0
  dirty = lostHint = record.value = false
  waveName.value = ''
  strokes.clear()
  juice.clear()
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
    cam.value!.video!,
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
  if (double > now || freeze > now || rain > now)
    power.value = [double > now ? '双倍积分' : '', freeze > now ? '冰冻' : '', rain > now ? '水果雨' : '']
      .filter(Boolean)
      .join(' · ')
  else if (power.value) power.value = ''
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
  juice.update(dt, real)
  for (const [id, s] of strokes) {
    while (s.points.length > (s.live ? 1 : 0) && now - s.points[0].t > 0.19) s.points.shift()
    if (!s.points.length) strokes.delete(id)
  }
}
function cutPower(i: number) {
  const e = powerEffect(i, now)
  if (!e) return
  if (e.double) double = e.double
  if (e.freeze) freeze = e.freeze
  if (e.rain) rain = e.rain
  if (e.time) remaining = Math.min(MAX_TIME, remaining + e.time)
  powerSound(e.sound)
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
      streak.reset()
      if (timed.value) remaining = Math.max(1, remaining - 3)
      cloudSound()
      shake = calm ? 0 : 0.5
      juice.text(o.x, o.y - r, '乌云！-3 秒', '#8f98ab')
      buzz(45)
      bodies.splice(k, 1)
      continue
    }
    cuts++
    const combo = streak.hit(now)
    const otherHand = lastHand !== id
    lastHand = id
    peak.value = Math.max(peak.value, combo)
    cutPower(i)
    const points = comboPoints(combo, i, now < double)
    score.value += points
    count.value++
    total++
    if (i === Kind.Melon) melons++
    for (const name of cutAchievements({
      combo,
      cuts: count.value,
      score: score.value,
      melons,
      total,
      gesture: gesture.value,
      otherHand,
    }))
      game.achievements.emit(name)
    dirty = true
    splash(i, combo)
    if (!calm) hitstop = Math.max(hitstop, combo >= 5 ? 0.06 : 0.035)
    if (combo >= 8 && !calm) shake = Math.max(shake, 0.25)
    if (now - lastVoice > 7 && (combo === 3 || i === Kind.Double)) {
      game.audio.speak(i === Kind.Double ? 'gold' : ['combo', 'again', 'great'][Math.floor(Math.random() * 3)])
      lastVoice = now
    }
    juice.cut(
      { x: o.x, y: o.y, r, color: flesh[i], dx, dy, len, combo },
      (powers[i - 8] || (combo > 1 ? combo + ' 连切' : '')) + ' +' + points,
    )
    buzz(combo >= 5 ? 20 : 10)
    bodies.splice(k, 1)
    bodies.push(...slice(o, dx, dy, len))
  }
  const bonus = multiBonus(cuts)
  if (bonus) {
    score.value += bonus
    dirty = true
    juice.text(p.x, Math.max(90, p.y - r), '一刀' + cuts + '果 +' + bonus, '#ffd82a', 1.25)
    buzz(35)
    if (now - lastVoice > 3) {
      game.audio.speak('great')
      lastVoice = now
    }
  }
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
    juice.dirty = true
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
    } else if (e.type === 'pointermove') {
      // Fast swipes arrive as one event per frame; coalesced events keep every sample so no fruit is skipped.
      const events = e.getCoalescedEvents?.()
      for (const s of events?.length ? events : [e]) move(id, game.input.point(s, el, w, 600), true)
    } else if (e.type === 'pointerup') move(id, game.input.point(e, el, w, 600), true)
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
      juice.dirty = true
    }
    if (juice.stainsActive) {
      sctx.setTransform(width / w, 0, 0, h / 600, 0, 0)
      sctx.clearRect(0, 0, w, 600)
      juice.paintStains(sctx)
    }
    c.setTransform(width / w, 0, 0, h / 600, 0, 0)
    c.clearRect(0, 0, w, 600)
    view.draw(bodies, w, 600, ratio, c)
    juice.paint(c, { w, r, now, strokes: strokes.values(), skin: skin.value })
  })
  if (!props.paused) connect()
})
</script>
<template>
  <div ref="field" class="orchard">
    <canvas ref="stainCanvas" class="stain" /><canvas ref="canvas" class="fruit" /><canvas ref="overlay" class="effect" />
    <Hud
      v-bind="{ state, score, seconds, timed, allTime, gesture, connected, notice, showHint, big, waveName, power, easy, basket }"
      @finish="finish"
      @toggle-big="toggleBig"
    />
    <CameraPanel ref="cam" :visible="gesture && state !== 'done'" :status="cameraStatus" @touch="touch()" />
    <ResultPanel
      v-if="state === 'done'"
      v-bind="{ record, score, count, peak, gesture, best, total, skin }"
      @choose="choose"
      @home="home"
      @again="reset"
    />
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
</style>
