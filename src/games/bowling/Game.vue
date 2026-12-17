<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { RotateCcw, Shield, Target, ChevronLeft, ChevronRight } from '@lucide/vue'
import { useGame, type PlayProps } from '../../sdk'
import * as B from '../../../shared/bowling.mjs'
import {
  LANE_HALF_W,
  HEAD_PIN_Z,
  createWorld,
  launchBall,
  stepPhysics,
  fallenPinIds,
  type PhysicsWorld,
} from './physics'
import { createBowlingRenderer, type BowlingRenderer, type BallSkin, type AimOverlay } from './scene'
import {
  modes,
  sweep,
  release,
  trajectory,
  flick,
  clamp,
  drillWorld,
  objective,
  direction,
  type Point,
  type Sample,
  type Drill,
  type Mode,
} from './challenges'
import { promptVoice } from '../../sdk/audio'
import Scoreboard from './Scoreboard.vue'
import {
  throwSfx,
  rollSfx,
  pinHitSfx,
  bumperSfx,
  gutterSfx,
  strikeSfx,
  spareSfx,
  finishSfx,
  encourageSfx,
  tapSfx,
  stopSfx,
} from './sfx'

import Setup from './Setup.vue'
import { useRecords, type Attempt, type BowlingState } from './records'

const game = useGame()
const props = defineProps<PlayProps>()

const selection = ref<Mode>('classic')
const seats = ref(2),
  seat = ref(0)
const mint = ref(false)
const party = ref<BowlingState[]>([])
const family = computed(() => selection.value === 'family')
const drill = computed<Drill | null>(() =>
  selection.value === 'classic' || selection.value === 'family' ? null : selection.value,
)
const attempts = ref<Attempt[]>([])
const achieved = computed(() => attempts.value.filter((a) => a.hit).length)
const hint = ref(''),
  target = ref(0),
  focus = ref(false)
const trainingGoal = ref(''),
  aimSpin = ref(0),
  aimSpeed = ref(9.6)
const misses = ref(0)
let marked: number[] = [],
  trace: Point[] = [],
  lastRoll: Point[] = [],
  slow = 0,
  rumble = 0
const screen = ref<'setup' | 'play' | 'result'>('setup')
const level = ref<number>(props.level === 2 ? 2 : 1)
const skin = ref<BallSkin>('cyan')
const control = ref<'swipe' | 'tap'>('swipe')

const state = ref<BowlingState>(B.createGame(level.value))
const {
  savedState,
  previous,
  bestScore,
  isNewRecord,
  meta,
  loadSaved,
  recordExtra,
  saveSnapshot,
  saveClassic,
} = useRecords(game, level, selection)
const familyScores = computed(() => party.value.map((p) => B.scoreBoard(p.rolls, p.level).total))
// 阶段：ready(待投) / tapPower(两步轻点蓄力中) / rolling(球滚动) / pauseAfterRoll(结算停顿)
const phase = ref<'ready' | 'tapPower' | 'rolling' | 'pauseAfterRoll'>('ready')
const aimX = ref(0)
const aimAngle = ref(0)
const aimPower = ref(0.76)
const callout = ref('')
const calloutKind = ref<'strike' | 'spare' | 'info' | 'gutter'>('info')

const stageRef = ref<HTMLElement>()
const canvasRef = ref<HTMLCanvasElement>()

let renderer: BowlingRenderer | null = null
let world: PhysicsWorld = createWorld(level.value, B.fullRack(B.configFor(level.value).pins), 0)
let sweepTime = 0
let powerTime = 0
let pointer: number | null = null,
  laneWidth = 1,
  positioning = true
let samples: Sample[] = []
let lastRatio = 0
let calloutTimer: (() => void) | undefined
let nextRollTimer: (() => void) | undefined

const cfg = computed(() => B.configFor(state.value.level))
const board = computed(() => B.scoreBoard(state.value.rolls, state.value.level))
const turn = computed(() => B.currentTurn(state.value.rolls, state.value.level))

function showCallout(text: string, kind: 'strike' | 'spare' | 'info' | 'gutter' = 'info', ms = 1600) {
  callout.value = text
  calloutKind.value = kind
  calloutTimer?.()
  calloutTimer = game.clock.delay(() => {
    callout.value = ''
  }, ms)
}

function saveExtra(done: boolean) {
  saveSnapshot(
    done
      ? null
      : {
          mode: selection.value,
          state: state.value,
          seat: seat.value,
          party: party.value,
          attempts: attempts.value,
          round: { id: game.round.id, seconds: game.round.seconds },
          mint: mint.value,
        },
  )
}
function makeWorld() {
  return drill.value
    ? drillWorld(drill.value, attempts.value.length, level.value, aimX.value)
    : createWorld(state.value.level, state.value.standing, aimX.value)
}
function finishStats(players: BowlingState[]) {
  const rolls = players.flatMap((p) => p.rolls as number[])
  game.round.finish(modes[selection.value], {
    rolls: rolls.length,
    hits: rolls.filter(Boolean).length,
    pins: rolls.reduce((sum, n) => sum + n, 0),
    strikes: players.reduce((sum, p) => sum + p.strikes, 0),
    spares: players.reduce((sum, p) => sum + p.spares, 0),
  })
}
function nextTurn(done: boolean) {
  nextRollTimer?.()
  nextRollTimer = game.clock.delay(
    () => {
      if (done) {
        finishSfx(isNewRecord.value)
        screen.value = 'result'
        renderer?.destroy()
        renderer = null
      } else resetWorldForCurrentTurn()
    },
    game.flag('fast') ? 150 : done ? 850 : 450,
  )
}
function practiceResult(knocked: number[]) {
  const goal = objective(drill.value!, attempts.value.length, world)
  const hit = knocked.filter((id) => goal.goals.includes(id)).length >= goal.required
  attempts.value.push({
    hit,
    pins: knocked.length,
    title: goal.title,
    tip: hint.value || '先对准光圈，再直直向上划',
  })
  if (hit) {
    spareSfx()
    renderer?.burst(0, HEAD_PIN_Z, '#ffca43', 25)
  } else encourageSfx()
  showCallout(hit ? '⭐ 做到了！' : '试试跟着光圈移位', hit ? 'spare' : 'info', 750)
  const done = attempts.value.length === 3
  if (done) {
    game.round.finish(modes[selection.value], {
      missions: achieved.value,
      rolls: 3,
      hits: attempts.value.filter((a) => a.pins).length,
      pins: attempts.value.reduce((n, a) => n + a.pins, 0),
    })
    recordExtra(achieved.value)
  }
  saveExtra(done)
  nextTurn(done)
}
function resetWorldForCurrentTurn() {
  cancelDrag()
  slow = rumble = 0
  focus.value = false
  aimX.value = aimAngle.value = aimSpin.value = 0
  target.value = 0
  aimPower.value = 0.5
  aimSpeed.value = 9.6
  phase.value = 'ready'
  world = makeWorld()
  const goal = drill.value ? objective(drill.value, attempts.value.length, world) : null
  trainingGoal.value = goal?.title || ''
  const show =
    game.assist &&
    ((turn.value.rollInFrame > 0 && state.value.standing.length < cfg.value.pins) ||
      misses.value >= 2 ||
      (turn.value.rollInFrame === 1 && state.value.rolls.at(-1) === 0))
  marked = goal?.goals ?? (show ? world.pins.map((p) => p.id) : [])
  trace = show ? lastRoll : []
  hint.value =
    game.assist && marked.length
      ? direction(
          aimX.value,
          world.pins.filter((p) => marked.includes(p.id)),
        )
      : ''
  if (family.value && turn.value.rollInFrame === 0) promptVoice('轮到' + (seat.value + 1) + '号')
  else if (hint.value) promptVoice(hint.value.slice(2))
  renderer?.setBumpers(world.bumpers)
  renderer?.setSkin(state.value.skin as BallSkin)
}
function mountRenderer() {
  if (!canvasRef.value || !stageRef.value) return
  renderer?.destroy()
  renderer = createBowlingRenderer(canvasRef.value, state.value.skin as BallSkin)
  const rect = stageRef.value.getBoundingClientRect()
  lastRatio = game.loop.ratio
  renderer.resize(rect.width || window.innerWidth, rect.height || window.innerHeight, lastRatio)
  renderer.setBumpers(world.bumpers)
}

function startNewGame(chosenLevel = level.value) {
  if (props.paused || !game.active || (family.value && !game.competition)) return
  attempts.value = []
  seat.value = misses.value = 0
  lastRoll = []
  party.value = family.value
    ? Array.from({ length: seats.value }, () =>
        B.createGame(chosenLevel, { skin: skin.value, control: control.value }),
      )
    : []
  game.round.start()
  tapSfx()
  level.value = chosenLevel
  state.value = B.createGame(chosenLevel, { skin: skin.value, control: control.value })
  isNewRecord.value = false
  screen.value = 'play'
  resetWorldForCurrentTurn()
  nextTick(() => {
    mountRenderer()
    if (drill.value) return
    if (!family.value) promptVoice(control.value === 'tap' ? '先选方向，再选力度' : '向上划球')
    showCallout(
      control.value === 'tap'
        ? '点一下定方向，再点一下选力度'
        : chosenLevel === 1
          ? '护栏已开启！向上一划开球'
          : '标准 10 瓶！瞄准球道中心',
      'info',
      2000,
    )
  })
}

function resumeSavedGame(extra = false) {
  if (props.paused || !game.active) return
  const prev = extra ? previous.value : null
  if (extra && !prev) return
  const saved = prev?.state ?? savedState.value
  if (!saved || (prev?.mode === 'family' && !game.competition)) return
  tapSfx()
  selection.value = prev?.mode || 'classic'
  state.value = B.deserialize(JSON.stringify(saved))!
  level.value = saved.level
  seat.value = prev?.seat || 0
  party.value = prev ? JSON.parse(JSON.stringify(prev.party)) : []
  seats.value = party.value.length || 2
  attempts.value = prev ? [...prev.attempts] : []
  mint.value = prev?.mint ?? mint.value
  game.round.start(prev?.round || meta.value[level.value])
  skin.value = saved.skin as BallSkin
  control.value = saved.control as 'swipe' | 'tap'
  isNewRecord.value = false
  lastRoll = []
  misses.value = 0
  screen.value = 'play'
  resetWorldForCurrentTurn()
  nextTick(mountRenderer)
}
function doThrow(angle: number, speed: number, spin = 0) {
  if (phase.value !== 'ready' && phase.value !== 'tapPower') return
  if (props.paused || !game.active) return
  world = makeWorld()
  if (drill.value && game.assist)
    hint.value = direction(
      aimX.value,
      world.pins.filter((p) => marked.includes(p.id)),
    )
  lastRoll = [{ x: aimX.value, z: 0.4 }]
  launchBall(world, { angle, speed, spin })
  phase.value = 'rolling'
  const powerNorm = Math.max(0, Math.min(1, (speed - 5.5) / 8))
  throwSfx(powerNorm)
}

function handleRollSettled() {
  phase.value = 'pauseAfterRoll'
  const knocked = fallenPinIds(world)
  misses.value = knocked.length ? 0 : misses.value + 1
  if (drill.value) return practiceResult(knocked)
  const before = turn.value.frameIndex
  const res = B.applyRoll(state.value, knocked)
  state.value = res.state

  // 成就触发
  game.achievements.emit('初次开球')
  if (res.event === 'strike') {
    game.achievements.emit('星际全中')
    if (state.value.streak >= 2) game.achievements.emit('双连全中')
    strikeSfx(state.value.streak)
    renderer?.burst(0, HEAD_PIN_Z, '#ffe066', 42)
    renderer?.burst(0, HEAD_PIN_Z + 0.4, '#38f5ff', 32)
    showCallout(
      state.value.streak >= 2 ? `🔥 ${state.value.streak} 连全中！太厉害啦！` : '⚡ 星际全中！STRIKE!',
      'strike',
      2000,
    )
  } else if (res.event === 'spare') {
    game.achievements.emit('补中能手')
    spareSfx()
    renderer?.burst(0, HEAD_PIN_Z, '#ff6cf0', 30)
    showCallout('✨ 补中成功！SPARE!', 'spare', 1800)
  } else if (res.event === 'gutter') {
    encourageSfx()
    showCallout('🌌 小球去逛太空啦，再来一次！', 'gutter', 1700)
  } else {
    showCallout(`🚀 击倒 ${res.knocked} 个太空瓶！`, 'info', 1400)
  }

  if (family.value) {
    party.value[seat.value] = res.state
    const done = party.value.every((p) => p.done)
    if (done) {
      finishStats(party.value)
      const high = Math.max(...familyScores.value)
      recordExtra(high)
    } else if (res.state.done || turn.value.frameIndex !== before) {
      seat.value = (seat.value + 1) % party.value.length
      state.value = party.value[seat.value]
      state.value.control = control.value
      lastRoll = []
      misses.value = 0
    }
    saveExtra(done)
    return nextTurn(done)
  }
  saveClassic(state.value, res.board.total)
  if (state.value.done) finishStats([state.value])
  nextTurn(state.value.done)
}
// 指针操作：左右移位 + 向上一划投球
function cancelDrag(ev?: PointerEvent) {
  if (ev && ev.pointerId !== pointer) return
  pointer = null
  samples = []
  if (phase.value === 'ready' && control.value === 'swipe') {
    aimAngle.value = aimSpin.value = 0
    aimSpeed.value = 9.6
  }
}
watch(
  () => props.paused,
  (v) => {
    if (v) cancelDrag()
  },
)
watch(
  () => game.competition,
  (v) => {
    if (!v && family.value) {
      nextRollTimer?.()
      game.round.stop()
      renderer?.destroy()
      renderer = null
      screen.value = 'setup'
      selection.value = 'classic'
    }
  },
)
function onPointerDown(ev: PointerEvent) {
  if (
    props.paused ||
    !game.active ||
    pointer !== null ||
    screen.value !== 'play' ||
    control.value !== 'swipe' ||
    phase.value !== 'ready' ||
    ev.button !== 0
  )
    return
  pointer = ev.pointerId
  positioning = true
  laneWidth = renderer?.laneWidth() || 200
  samples = [{ x: ev.clientX, y: ev.clientY, t: ev.timeStamp }]
  ;(ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId)
}
function onPointerMove(ev: PointerEvent) {
  if (ev.pointerId !== pointer || phase.value !== 'ready' || props.paused || !game.active) return
  const sample = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp }
  const first = samples[0]
  const dy = first.y - sample.y,
    dx = sample.x - first.x
  if (positioning && Math.abs(dx) > Math.max(3, Math.abs(dy) * 2.5) && dy < 8) {
    aimX.value = clamp(
      aimX.value + (dx / laneWidth) * LANE_HALF_W * 2,
      LANE_HALF_W - world.ball.radius - 0.04,
    )
    world.ball.x = aimX.value
    if (hint.value)
      hint.value = direction(
        aimX.value,
        world.pins.filter((p) => marked.includes(p.id)),
      )
    samples = [sample]
    trace = []
    return
  }
  if (positioning && dy < 7) return
  positioning = false
  trace = []
  samples.push(sample)
  if (samples.length > 100) samples.splice(1, 1)
  const shot = flick(samples, laneWidth, level.value)
  aimAngle.value = shot.angle
  aimSpeed.value = shot.speed
  aimSpin.value = shot.spin
}
function onPointerUp(ev: PointerEvent) {
  if (ev.pointerId !== pointer) return
  onPointerMove(ev)
  if (!positioning && samples[0].y - ev.clientY > Math.max(24, laneWidth * 0.13)) {
    doThrow(aimAngle.value, aimSpeed.value, aimSpin.value)
  }
  cancelDrag()
}

function nudgePosition(dir: -1 | 1) {
  if (props.paused || !game.active || pointer !== null) return
  trace = []
  if (phase.value !== 'ready') return
  tapSfx()
  const maxPos = LANE_HALF_W - world.ball.radius - 0.04
  aimX.value = Math.max(-maxPos, Math.min(maxPos, aimX.value + dir * 0.1))
  world.ball.x = aimX.value
  if (hint.value)
    hint.value = direction(
      aimX.value,
      world.pins.filter((p) => marked.includes(p.id)),
    )
}

function handleTapAction() {
  if (props.paused || !game.active || pointer !== null) return
  if (screen.value !== 'play') return
  if (phase.value === 'ready') {
    tapSfx()
    if (control.value === 'tap') {
      phase.value = 'tapPower'
      powerTime = 0
      trace = []
    } else {
      // 划球模式下的快捷投球按钮
      doThrow(aimAngle.value, 9.6, 0)
    }
  } else if (phase.value === 'tapPower') {
    const speed = 6.8 + aimPower.value * 5.6
    doThrow(release(level.value, aimX.value, target.value, speed), speed, 0)
  }
}

function toggleControl() {
  if (props.paused || !game.active) return
  cancelDrag()
  aimAngle.value = aimSpin.value = 0
  aimSpeed.value = 9.6
  tapSfx()
  control.value = control.value === 'swipe' ? 'tap' : 'swipe'
  state.value.control = control.value
  if (phase.value === 'tapPower') phase.value = 'ready'
}

function onKeyDown(ev: KeyboardEvent) {
  if (!game.active || props.paused || screen.value !== 'play') return
  if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') {
    ev.preventDefault()
    nudgePosition(-1)
  } else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') {
    ev.preventDefault()
    nudgePosition(1)
  } else if (ev.key === ' ' || ev.key === 'Enter') {
    ev.preventDefault()
    if (!ev.repeat) handleTapAction()
  }
}

function handleResize() {
  cancelDrag()
  if (!stageRef.value || !renderer) return
  const rect = stageRef.value.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0) {
    lastRatio = game.loop.ratio
    renderer.resize(rect.width, rect.height, lastRatio)
  }
}

watch(
  () => game.viewport,
  () => handleResize(),
  { deep: true },
)

onMounted(() => {
  game.defer(loadSaved().catch(() => undefined))
  game.input.keyboard(onKeyDown)
  window.addEventListener('resize', handleResize)

  game.loop.fixed((dt) => {
    if (screen.value !== 'play') return

    if (control.value === 'tap' && phase.value === 'ready') {
      sweepTime += dt * (level.value === 1 ? 0.95 : 1.4)
      target.value = sweep(sweepTime + 1, level.value)
      aimAngle.value = release(level.value, aimX.value, target.value, aimSpeed.value)
    } else if (phase.value === 'tapPower') {
      powerTime += dt * 3.1
      aimPower.value = 0.25 + ((Math.sin(powerTime) + 1) / 2) * 0.75
      aimSpeed.value = 6.8 + aimPower.value * 5.6
      aimAngle.value = release(level.value, aimX.value, target.value, aimSpeed.value)
    } else if (phase.value === 'rolling') {
      // Slow the presentation by skipping ticks. The solver always receives 1/60 s.
      if (slow > 0 && slow-- % 2 === 0) return
      const ev = stepPhysics(world, dt)
      const ball = world.ball
      if (!world.hitOnce && ball.z <= HEAD_PIN_Z + 1) lastRoll.push({ x: ball.x, z: ball.z })
      if (world.elapsed >= rumble && !world.hitOnce && !ball.inGutter) {
        rumble = world.elapsed + 0.16
        rollSfx(ball.vz)
      }
      if (ev.newlyFallen.length && world.pins.every((p) => p.fallen) && !focus.value) {
        focus.value = true
        if (!game.calm && !game.flag('fast') && game.flag('slowmo')) slow = 26
      }
      if (ev.bumperHits.length) {
        bumperSfx()
        for (const bh of ev.bumperHits) {
          renderer?.flashBumper(bh.x < 0 ? -1 : 1)
          renderer?.burst(bh.x, bh.z, '#38f5ff', 10)
        }
      }
      if (ev.gutterEntered) {
        gutterSfx()
      }
      if (ev.pinHits.length) {
        const peak = Math.max(...ev.pinHits.map((p) => p.intensity))
        pinHitSfx(peak)
        for (const ph of ev.pinHits.slice(0, 3)) {
          renderer?.burst(ph.x, ph.z, '#ff6cf0', 8)
        }
      }
      if (ev.settled) {
        handleRollSettled()
      }
    }
  })

  let cached = '',
    line: Point[] = []
  game.loop.frame((dt) => {
    if (screen.value !== 'play' || !renderer) return
    if (lastRatio !== game.loop.ratio && pointer === null) handleResize()
    const visible = phase.value === 'ready' || phase.value === 'tapPower'
    if (visible) {
      const depth = Math.min(...world.pins.map((p) => p.z))
      const id = [level.value, aimX.value, aimAngle.value, aimSpeed.value, aimSpin.value, depth].join(
        '/',
      )
      if (id !== cached) {
        cached = id
        line = trajectory(level.value, aimX.value, aimAngle.value, aimSpeed.value, aimSpin.value, depth)
      }
    }
    const aim: AimOverlay = {
      visible,
      x: aimX.value,
      path: visible ? line : [],
      trace: visible ? trace : [],
      targets: marked,
      star: selection.value === 'target',
      calm: game.calm,
      follow: !game.calm && game.flag('cameraMotion'),
      focus: focus.value,
      mint: mint.value,
      particles: game.loop.quality.particles,
    }
    renderer.render(world, aim, dt)
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  calloutTimer?.()
  nextRollTimer?.()
  stopSfx()
  renderer?.destroy()
  renderer = null
})
</script>

<template>
  <div ref="stageRef" class="bowling-root" :class="{ calm: game.calm }">
    <Setup
      v-if="screen === 'setup'"
      v-model:selection="selection"
      v-model:level="level"
      v-model:seats="seats"
      v-model:mint="mint"
      v-model:skin="skin"
      v-model:control="control"
      :previous="previous"
      :saved-state="savedState"
      :best-score="bestScore"
      @resume="resumeSavedGame"
      @start="startNewGame"
    />
    <!-- 2. 3D 球道实战界面 -->
    <div v-else-if="screen === 'play'" class="play-screen">
      <canvas
        ref="canvasRef"
        class="lane-canvas"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="cancelDrag"
        @lostpointercapture="cancelDrag"
      />

      <div class="top-hud">
        <div v-if="drill" class="task-title">
          {{ modes[drill] }} · 第 {{ Math.min(attempts.length + 1, 3) }} 球 · {{ trainingGoal }}　⭐
          {{ achieved }}
        </div>
        <Scoreboard
          v-else
          :frames="board.frames"
          :active-index="turn.frameIndex"
          :total="board.total"
          :done="board.done"
        />
        <div class="status-bar">
          <span v-if="family" class="chip">{{ seat + 1 }} 号 · {{ familyScores.join(' / ') }}</span>
          <span v-if="!drill" class="chip">
            第 {{ turn.frameIndex + 1 }}/{{ cfg.frames }} 轮 · 第 {{ turn.rollInFrame + 1 }} 投
          </span>
          <span v-if="cfg.bumpers" class="chip bumper-on"><Shield :size="14" /> 护栏已开启</span>
          <button class="chip toggle-btn" @click="toggleControl">
            <Target :size="14" /> {{ control === 'swipe' ? '切换两步轻点' : '切换一划投球' }}
          </button>
        </div>
      </div>

      <transition name="pop">
        <div v-if="callout" class="callout" :class="calloutKind">{{ callout }}</div>
      </transition>

      <div class="bottom-dock">
        <span class="chip guide" v-if="hint && phase === 'ready'">{{ hint }}</span>
        <div v-if="control === 'tap' && phase === 'tapPower'" class="power-wrap">
          <span>能量</span>
          <div class="power-track">
            <div class="power-fill" :style="{ width: Math.round(aimPower * 100) + '%' }" />
          </div>
        </div>

        <div class="dock-row">
          <button
            class="nudge-btn"
            aria-label="向左移动"
            :disabled="phase !== 'ready'"
            @click="nudgePosition(-1)"
          >
            <ChevronLeft :size="24" />
          </button>

          <button
            class="throw-btn"
            :disabled="phase === 'rolling' || phase === 'pauseAfterRoll'"
            @click="handleTapAction"
          >
            <template v-if="phase === 'rolling'">滚球中…</template>
            <template v-else-if="control === 'tap' && phase === 'ready'">定方向！</template>
            <template v-else-if="control === 'tap' && phase === 'tapPower'">发射投球！</template>
            <template v-else>向上划球 · 或点此发射</template>
          </button>

          <button
            class="nudge-btn"
            aria-label="向右移动"
            :disabled="phase !== 'ready'"
            @click="nudgePosition(1)"
          >
            <ChevronRight :size="24" />
          </button>
        </div>
      </div>
    </div>

    <!-- 3. 结算界面 -->
    <div v-else class="result-screen">
      <div class="result-card">
        <div class="result-emoji" aria-hidden="true">{{ isNewRecord ? '🏆' : '🌟' }}</div>
        <h2>{{ isNewRecord ? '打破星际纪录啦！' : '本局挑战完成！' }}</h2>
        <template v-if="drill">
          <strong>⭐ {{ achieved }} / 3</strong>
          <div v-for="a in attempts">{{ a.hit ? '✅' : '◯' }} {{ a.title }}</div>
          <strong v-if="game.assist || achieved === 3">{{
            attempts.find((a) => !a.hit)?.tip || '三个目标都做到了！'
          }}</strong>
        </template>
        <template v-else-if="family">
          <strong v-for="(n, i) in familyScores"
            >{{ n === Math.max(...familyScores) ? '🏆' : '' }}{{ i + 1 }} 号 · {{ n }} 分</strong
          >
        </template>
        <template v-else>
          <div class="final-score">{{ board.total }} <small>分</small></div>
          <div class="stat-grid">
            <div>
              <strong>{{ state.strikes }}</strong>
              <span>全中 (X)</span>
            </div>
            <div>
              <strong>{{ state.spares }}</strong>
              <span>补中 (/)</span>
            </div>
            <div>
              <strong>{{ state.maxStreak }}</strong>
              <span>最长连全中</span>
            </div>
          </div>
        </template>
        <div class="result-actions">
          <button
            class="secondary-btn"
            @click="
              () => {
                screen = 'setup'
                tapSfx()
              }
            "
          >
            更换球道
          </button>
          <button class="launch-btn" @click="startNewGame(state.level)">
            <RotateCcw :size="18" /> 再来一局
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped src="./panels.css"></style>
<style scoped src="./game.css"></style>
