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
import {
  order,
  wanted,
  complete,
  collect,
  layoutTask,
  menus,
  segment,
  addCut,
  newSwing,
  along,
  type Swing,
  type Task,
} from './missions'
import OrderCard from './OrderCard.vue'
import { promptVoice } from '../../sdk/audio'
import { fruitModes, optionsKey } from './options'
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
import { Kind, comboPoints, waveAt, isCloud } from './kinds'
import {
  type Body,
  make,
  gravityFor,
  launchBatch,
  launchGap,
  batchSize,
  step,
  slice,
  caps,
} from './physics'
const game = useGame(),
  props = defineProps<PlayProps>()
const { gesture, timed, home, mode } = inject(optionsKey)!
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
const special = ['juice', 'training', 'duo'].includes(mode.value)
const mixed = ref(false),
  maxSwipe = ref(0),
  misses = ref(0),
  handPause = ref(false)
const trackingFrames = ref(0)
let trackingAge = 0,
  frameTime = 0
const recipes = () => Math.min(menus.length, game.round.count('recipes') + 1)
const recipe = ref(game.round.count('recipes') % recipes())
const task = ref<Task | null>(special ? order(mode.value, props.level, recipe.value) : null)
const slot = computed(() =>
  special
    ? mode.value + 'best'
    : mixed.value
      ? timed.value
        ? 'mixedtimebest'
        : 'mixedbest'
      : timed.value
        ? gesture.value
          ? 'handbest'
          : 'touchbest'
        : gesture.value
          ? 'airbest'
          : 'freebest',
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
const calm = computed(() => game.calm)
const help = computed(
  () => game.assist && !timed.value && misses.value >= 2 && (!special || props.level === 1),
)
const backdrop = ref(localStorage['orchard:' + profile.id] || 'day')
const savedRound = ref<{ id: string; seconds: number }>()
const missionSlot = mode.value + 'run'
function saveTask() {
  if (!task.value || !game.round.id || state.value === 'done') return
  void game.storage.save(missionSlot, {
    task: task.value,
    id: game.round.id,
    seconds: game.round.seconds,
    score: score.value,
    count: count.value,
    peak: peak.value,
    maxSwipe: maxSwipe.value,
    mixed: mixed.value,
    gesture: gesture.value,
  })
}
if (special)
  game.defer(
    game.storage
      .load<any>(missionSlot)
      .then((saved) => {
        const t = saved?.task
        if (
          !t ||
          t.mode !== mode.value ||
          !menus[t.recipe] ||
          !Array.isArray(t.done) ||
          !t.done.every((x: unknown) => typeof x === 'boolean') ||
          complete(t)
        )
          return
        if (
          ![saved.count, saved.score, saved.maxSwipe, saved.peak].every(
            (x) => Number.isSafeInteger(x) && x >= 0 && x <= 10000000,
          )
        )
          return
        const expected = order(mode.value, props.level, t.recipe)
        if (expected.targets.length !== t.done.length) return
        task.value = { ...expected, done: t.done }
        recipe.value = t.recipe
        savedRound.value = { id: saved.id, seconds: saved.seconds }
        score.value = saved.score
        count.value = saved.count
        peak.value = saved.peak
        maxSwipe.value = saved.maxSwipe
        mixed.value = saved.mixed || saved.gesture !== gesture.value
        ready()
      })
      .catch(() => {}),
  )
const swings = new Map<string, Swing>()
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
const juice = createFx({
  particles: () => game.loop.quality.particles,
  tier: () => game.loop.tier,
  get calm() {
    return calm.value
  },
})
const buzz = (ms: number) => {
  if (!calm.value && navigator.vibrate) navigator.vibrate(ms)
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
  if (task.value) {
    const ids = wanted(task.value)
    bodies = ids.map((i, j) =>
      make(
        task.value!.mode === 'duo'
          ? w * (i % 2 ? 0.74 : 0.26)
          : w / 2 + (j - (ids.length - 1) / 2) * Math.min(r * 2.5, w * 0.46),
        295,
        task.value!.targets[i],
        r,
      ),
    )
    return
  }
  bodies = [2, 0, 1].map((type, i) => make(w / 2 + (i - 1) * r * 2.4, 295, type, r))
}
function reset() {
  if (task.value) {
    recipe.value = (recipe.value + 1) % recipes()
    task.value = order(mode.value, props.level, recipe.value)
  }
  misses.value = maxSwipe.value = 0
  mixed.value = handPause.value = false
  savedRound.value = undefined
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
  swings.clear()
  juice.clear()
  notice.value = ''
  ready()
  connect()
}
function disconnect() {
  stopCamera?.()
  stopCamera = undefined
  strokes.clear()
  swings.clear()
  trackingFrames.value = trackingAge = 0
  connected.value = false
}
function touch(reason = '') {
  disconnect()
  if (gesture.value && state.value === 'playing') mixed.value = true
  if (handPause.value) game.round.resume()
  handPause.value = false
  gesture.value = false
  notice.value = reason
  best.value = game.storage.read<number>(slot.value) || 0
  if (state.value === 'playing') startMusic()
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
      trackingFrames.value = points.length ? trackingFrames.value + 1 : 0
      if (points.length) {
        seen = now
        trackingAge = 0
      }
      cameraStatus.value = points.length ? '已识别 ' + points.length + ' 只手' : '请张开小手'
      for (const id of strokes.keys())
        if (!points.some((p) => 'h' + p.id === id)) {
          strokes.delete(id)
          swings.delete(id)
        }
      points.forEach((p) =>
        move(
          'h' + p.id,
          { x: p.x * w, y: p.y * 600 },
          p.moving && trackingFrames.value >= 3 && !handPause.value,
        ),
      )
    },
    touch,
  )
}
watch(
  () => props.paused,
  (v) => {
    frameTime = 0
    if (v) {
      flush()
      saveTask()
      strokes.clear()
      swings.clear()
      stopMusic()
      disconnect()
    } else {
      connect()
      if (state.value === 'playing' && !handPause.value) startMusic()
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
  if (!special && !mixed.value) allTime.value = Math.max(score.value, allTime.value)
  if (!special || state.value === 'done') void store.save(slot.value, score.value)
  if (!special && !mixed.value) void store.submitScore(score.value)
  void store.save('totalbest', total)
  void store.save('melonbest', melons)
}
game.beforeClose(() => {
  flush()
  saveTask()
})
watch(
  () => game.calm,
  (v) => {
    if (v) shake = hitstop = 0
  },
)
function finish() {
  if (state.value === 'done') return
  state.value = 'done'
  if (task.value) void game.storage.save(missionSlot, null)
  game.round.finish(fruitModes[mode.value], {
    combo: peak.value,
    cuts: count.value,
    recipes: Number(!!task.value && mode.value !== 'training'),
    missions: Number(!!task.value),
  })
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
const cap = () => caps[2]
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
  if (task.value) {
    if (airborne() === 0) {
      const batch = launchBatch({ w, r, gravity, count: 2, easy, wave, clouds: false })
      const required = layoutTask(task.value, batch, w, r, gravity, help.value)
      // Keep a clear diagonal to the requested fruit. Extras give ordinary points.
      if (task.value.mode === 'juice' && required.length === 1 && !help.value && w > r * 7.5) {
        const extra = batch[1]
        extra.type = Kind.Peach
        extra.vx = 0
        extra.x = w * (count.value % 2 ? 0.17 : 0.83)
        required.push(extra)
      }
      bodies.push(...required)
      launchSound()
    }
    next = now + 0.2
    return
  }
  if (n) {
    bodies.push(...launchBatch({ w, r, gravity, count: n, easy, wave, clouds }))
    launchSound()
  }
  next = now + launchGap({ rain: rain > now, easy, elapsed: played, wave, scale })
}
function advance(delta: number) {
  const stamp = performance.now()
  const real = frameTime ? (stamp - frameTime) / 1000 : delta
  frameTime = stamp
  if (state.value === 'done') return
  if (gesture.value && state.value === 'playing') {
    trackingAge += real
    if (trackingAge > 1.5 && !handPause.value) {
      game.round.suspend()
      handPause.value = true
      strokes.clear()
      swings.clear()
      stopMusic()
    }
    if (handPause.value) return
  }
  let dt = delta
  if (hitstop > 0) {
    hitstop -= real
    dt = delta * 0.12
  }
  shake = Math.max(0, shake - real * 5)
  now += dt
  if (double > now || freeze > now || rain > now)
    power.value = [
      double > now ? '双倍积分' : '',
      freeze > now ? '冰冻' : '',
      rain > now ? '水果雨' : '',
    ]
      .filter(Boolean)
      .join(' · ')
  else if (power.value) power.value = ''
  if (state.value === 'playing') {
    played += real

    if (timed.value) {
      remaining -= real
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
  const missed = step(bodies, help.value ? dt * 0.75 : dt, {
    gravity,
    frozen: freeze > now,
    idle: state.value === 'ready',
    now,
  })
  if (missed) {
    misses.value += missed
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
  game.round.start(savedRound.value)
  if (task.value) promptVoice(task.value.mode === 'duo' ? '左边切西瓜，右边切橙子' : '跟着图案切水果')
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
function move(id: string, p: Point, moving: boolean, stamp = performance.now()) {
  if (props.paused || !game.active || handPause.value || state.value === 'done') return
  let s = strokes.get(id)
  if (!s) {
    const used = new Set([...strokes.values()].map((s) => s.color))
    s = { color: colors.find((c) => !used.has(c)) || colors[strokes.size % 4], points: [], live: true }
    strokes.set(id, s)
  }
  const a = s.points.at(-1)
  let swing = swings.get(id)
  const stale = !swing || stamp - swing.at > 220
  if (!moving || !a || !swing || stale) {
    swing = newSwing(p.x, w, stamp)
    swings.set(id, swing)
    s.points = [{ ...p, t: now }]
    if (!moving || !a || id.startsWith('h')) return
  }
  const dx = p.x - a.x,
    dy = p.y - a.y,
    len = Math.hypot(dx, dy)
  if (len < 1) return
  const speed = segment(swing, dx, dy, stamp)
  s.speed = speed
  s.points.push({ ...p, t: now })
  swish(Math.min(1, speed / 2))
  const targets = bodies
    .filter((o) => !o.side && hits(a, p, o, r))
    .sort((l, right) => along(a, p, l, r) - along(a, p, right, r))
  for (const o of targets) {
    if (task.value?.mode === 'duo' && swing.side !== (o.x < w / 2 ? 0 : 1)) continue
    const k = bodies.indexOf(o)
    if (k < 0) continue
    if (state.value === 'ready') begin()
    const i = o.type
    if (isCloud(i)) {
      streak.reset()
      if (timed.value) remaining = Math.max(1, remaining - 3)
      cloudSound()
      shake = calm.value ? 0 : 0.5
      juice.text(o.x, o.y - r, '乌云！-3 秒', '#8f98ab')
      buzz(45)
      bodies.splice(k, 1)
      continue
    }
    const bonus = addCut(swing, i)
    maxSwipe.value = Math.max(maxSwipe.value, swing.count)
    if (bonus) {
      score.value += bonus
      juice.text(p.x, Math.max(90, p.y - r), '一刀' + swing.count + '果 +' + bonus, '#ffd82a', 1.25)
      buzz(35)
    }
    if (!task.value || collect(task.value, i, swing.side, swing.fruit))
      misses.value = Math.max(0, misses.value - 1)
    const combo = streak.hit(played)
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
    splash(i, combo, calm.value)
    if (!calm.value) hitstop = Math.max(hitstop, combo >= 5 ? 0.06 : 0.035)
    if (combo >= 8 && !calm.value) shake = Math.max(shake, 0.25)
    if (now - lastVoice > 7 && (combo === 3 || i === Kind.Double)) {
      game.audio.speak(
        i === Kind.Double ? 'gold' : ['combo', 'again', 'great'][Math.floor(Math.random() * 3)],
      )
      lastVoice = now
    }
    juice.cut(
      { x: o.x, y: o.y, r, color: flesh[i], dx, dy, len, combo, kind: i, speed },
      (powers[i - 8] || (combo > 1 ? combo + ' 连切' : '')) + ' +' + points,
    )
    buzz(combo >= 5 ? 20 : 10)
    bodies.splice(k, 1)
    bodies.push(...slice(o, dx, dy, len, speed))
    if (task.value && complete(task.value)) {
      finish()
      return
    }
  }
  if (targets.length) saveTask()
}
function resumeHands() {
  if (trackingFrames.value < 3) return
  game.round.resume()
  trackingAge = 0
  handPause.value = false
  swings.clear()
  strokes.clear()
  startMusic()
}
function chooseRecipe(i: number) {
  if (savedRound.value || state.value !== 'ready') return
  recipe.value = i
  task.value = order(mode.value, props.level, i)
  ready()
}
function switchScene() {
  backdrop.value = backdrop.value === 'day' ? 'dusk' : 'day'
  localStorage['orchard:' + profile.id] = backdrop.value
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
    swings.clear()
    juice.dirty = true
    if (state.value === 'ready') ready()
  }
  relayout = resize
  const observer = new ResizeObserver(resize)
  observer.observe(el)
  game.own(() => observer.disconnect())
  resize()
  game.input.bind(fx, (e) => {
    if (gesture.value || (e.type !== 'pointerdown' && !swings.has('p' + e.pointerId))) return
    const id = 'p' + e.pointerId
    if (e.type === 'pointerdown') {
      strokes.delete(id)
      move(id, game.input.point(e, el, w, 600), false, e.timeStamp)
    } else if (e.type === 'pointermove') {
      // Fast swipes arrive as one event per frame; coalesced events keep every sample so no fruit is skipped.
      const events = e.getCoalescedEvents?.()
      for (const s of events?.length ? events : [e])
        move(id, game.input.point(s, el, w, 600), true, s.timeStamp)
    } else if (e.type === 'pointerup') move(id, game.input.point(e, el, w, 600), true, e.timeStamp)
    if (e.type !== 'pointerdown' && e.type !== 'pointermove') {
      const s = strokes.get(id)
      if (s) s.live = false
      swings.delete(id)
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
    el.style.transform =
      shake > 0
        ? `translate(${(Math.random() - 0.5) * shake * 14}px,${(Math.random() - 0.5) * shake * 14}px)`
        : ''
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
    if (help.value)
      for (const b of bodies)
        if (
          !b.side &&
          !isCloud(b.type) &&
          (!task.value || wanted(task.value).some((i) => task.value!.targets[i] === b.type))
        ) {
          c.beginPath()
          c.arc(b.x, b.y, r + 6, 0, Math.PI * 2)
          c.lineWidth = 4
          c.strokeStyle = '#fff899'
          c.stroke()
        }
    juice.paint(c, { w, r, now, strokes: strokes.values(), skin: skin.value })
  })
  if (!props.paused) connect()
})
</script>
<template>
  <div ref="field" class="orchard" :class="{ dusk: backdrop === 'dusk', calm }">
    <canvas ref="stainCanvas" class="stain" /><canvas ref="canvas" class="fruit" /><canvas
      ref="overlay"
      class="effect"
    />
    <OrderCard v-if="task && state !== 'done'" :task="task" :help="help" />
    <div
      v-if="task && !gesture && state === 'ready' && mode === 'juice' && !savedRound"
      class="recipe-list"
    >
      <button
        v-for="(m, i) in menus"
        :disabled="i >= recipes()"
        :aria-pressed="i === recipe"
        @click="chooseRecipe(i)"
      >
        {{ i >= recipes() ? '🔒 ' + i + ' 杯' : m.name }}
      </button>
    </div>
    <div v-if="handPause" class="hand-wait">
      <strong>小手回来再继续</strong>
      <button :disabled="!connected || trackingFrames < 3" @click="resumeHands">继续隔空</button>
      <button @click="touch()">切换触屏</button>
    </div>
    <Hud
      :mission="!!task"
      :restored="!!savedRound"
      v-bind="{
        state,
        score,
        seconds,
        timed,
        allTime,
        gesture,
        connected,
        notice,
        showHint,
        big,
        waveName,
        power,
        easy,
        basket,
      }"
      @finish="finish"
      @toggle-big="toggleBig"
    />
    <CameraPanel
      ref="cam"
      :visible="gesture && !handPause && state !== 'done'"
      :status="cameraStatus"
      @touch="touch()"
    />
    <ResultPanel
      v-if="state === 'done'"
      :mixed="mixed"
      :max-swipe="maxSwipe"
      :mission="task?.mode"
      :scene="backdrop"
      @scene="switchScene"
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

.orchard.dusk {
  background:
    url(/park.svg) bottom center/100% auto no-repeat,
    linear-gradient(#7a75c4, #ffb599 74%, #ffdf95);
}
.calm :deep(*) {
  animation: none !important;
  transition: none !important;
}
.recipe-list,
.hand-wait {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  z-index: 3;
}
.recipe-list {
  left: 0;
  right: 0;
  bottom: 2%;
  pointer-events: none;
}
.recipe-list button,
.hand-wait button {
  min-height: 48px;
  padding: 6px 12px;
  background: #fff7df;
  border-radius: 20px;
  pointer-events: auto;
  font-size: clamp(13px, 2vmin, 18px);
}
.recipe-list button[aria-pressed='true'] {
  background: #186847;
  color: white;
}
.hand-wait {
  inset: 0;
  flex-direction: column;
  background: #134f4dda;
  color: white;
}
.hand-wait button {
  color: #134f4d;
}
@media (max-width: 540px) {
  .recipe-list button {
    padding: 3px 6px;
  }
}
</style>
