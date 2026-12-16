<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import {
  Sparkles,
  Play,
  RotateCcw,
  Shield,
  Target,
  Hand,
  Pointer,
  ChevronLeft,
  ChevronRight,
  Trophy,
} from '@lucide/vue'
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

type BowlingState = ReturnType<typeof B.createGame>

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
const attempts = ref<{ hit: boolean; pins: number; title: string; tip: string }[]>([])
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
type Meta = { id?: string; seconds?: number }
type Resume = {
  mode: Mode
  state: BowlingState
  seat: number
  party: BowlingState[]
  attempts: typeof attempts.value
  round: Meta
  mint: boolean
}
const resume = ref<Record<string, Resume>>({})
const meta = ref<Record<number, Meta>>({})
const screen = ref<'setup' | 'play' | 'result'>('setup')
const level = ref<number>(props.level === 2 ? 2 : 1)
const skin = ref<BallSkin>('cyan')
const control = ref<'swipe' | 'tap'>('swipe')

const state = ref<BowlingState>(B.createGame(level.value))
const stores = [game.storageForLevel(1), game.storageForLevel(2)]
const store = computed(() => stores[level.value - 1])
const saves = ref<(BowlingState | null)[]>([null, null])
const savedState = computed(() => saves.value[level.value - 1])
const bestScores = ref(stores.map((s) => s.read<number>('best') || 0))
const extraBest = ref<Record<string, number>>({})
const bestScore = computed(() =>
  selection.value === 'classic'
    ? bestScores.value[level.value - 1]
    : (extraBest.value[selection.value + level.value] ??
      (store.value.read<number>(selection.value + 'best') || 0)),
)
function recordExtra(value: number) {
  isNewRecord.value = value > bestScore.value
  if (!isNewRecord.value) return
  extraBest.value[selection.value + level.value] = value
  void store.value.save(selection.value + 'best', value)
}
const extraKey = computed(() => (family.value ? 'family' : selection.value + 'run'))
const previous = computed(() => resume.value[extraKey.value + level.value])
const familyScores = computed(() => party.value.map((p) => B.scoreBoard(p.rolls, p.level).total))
const isNewRecord = ref(false)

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

const SKIN_OPTIONS: { id: BallSkin; name: string; color: string }[] = [
  { id: 'cyan', name: '极光青', color: '#22f2ff' },
  { id: 'nebula', name: '星云紫', color: '#c45cff' },
  { id: 'solar', name: '太阳金', color: '#ffb830' },
  { id: 'jade', name: '翡翠绿', color: '#00bf83' },
  { id: 'coral', name: '珊瑚红', color: '#ff4866' },
]

async function loadSaved() {
  const raw = await Promise.all(stores.map((s) => s.load<unknown>('progress')))
  for (const [i, s] of stores.entries()) {
    const data = raw[i] as { round?: Meta } | null
    if (data?.round) meta.value[i + 1] = data.round
    for (const slot of ['trainingrun', 'targetrun', 'patternrun', 'sparerun', 'family']) {
      const save = await s.load<Resume>(slot)
      if (
        !save ||
        !Object.hasOwn(modes, save.mode) ||
        save.state?.level !== i + 1 ||
        !Array.isArray(save.attempts) ||
        save.attempts.length >= 3 ||
        !Array.isArray(save.party)
      )
        continue
      const current = B.deserialize(JSON.stringify(save.state))
      const players = save.party.map((p) => B.deserialize(JSON.stringify(p)))
      if (!current || current.done || players.some((p) => !p || p.level !== i + 1)) continue
      if (
        slot === 'family'
          ? save.mode !== 'family' || players.length < 2 || players.length > 4 || !players[save.seat]
          : save.mode + 'run' !== slot
      )
        continue
      resume.value[slot + (i + 1)] = { ...save, state: current, party: players as BowlingState[] }
    }
  }
  const parsed = raw.map((data) => B.deserialize(typeof data === 'string' ? data : JSON.stringify(data)))
  for (const [i, saved] of parsed.entries()) {
    if (!saved || saved.done || !saved.rolls.length) continue
    const target = saved.level - 1
    // 旧版可能将进度写到默认难度。优先保留正确槽位的记录。
    if (target !== i && parsed[target]?.level === saved.level) continue
    saves.value[target] = saved
  }
  // 写入并确认成功后再清除错位副本，避免存储失败时丢失进度。
  for (const [i, saved] of saves.value.entries()) {
    if (!saved || parsed[i]?.level === saved.level) continue
    await stores[i].save('progress', saved)
    const copy = await stores[i].load('progress')
    if (!saves.value[1 - i] && JSON.stringify(copy) === JSON.stringify(saved)) {
      await stores[1 - i].save('progress', null)
    }
  }
}

function showCallout(text: string, kind: 'strike' | 'spare' | 'info' | 'gutter' = 'info', ms = 1600) {
  callout.value = text
  calloutKind.value = kind
  calloutTimer?.()
  calloutTimer = game.clock.delay(() => {
    callout.value = ''
  }, ms)
}

function saveExtra(done: boolean) {
  const key = extraKey.value + level.value
  if (done) delete resume.value[key]
  else
    resume.value[key] = JSON.parse(
      JSON.stringify({
        mode: selection.value,
        state: state.value,
        seat: seat.value,
        party: party.value,
        attempts: attempts.value,
        round: { id: game.round.id, seconds: game.round.seconds },
        mint: mint.value,
      }),
    )
  void store.value.save(extraKey.value, resume.value[key] || null)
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
    game.settings?.fast ? 150 : done ? 850 : 450,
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
  // 自动存档与高分同步
  if (state.value.done) {
    void store.value.save('progress', null)
    const finalScore = res.board.total
    const prevBest = store.value.read<number>('best') || 0
    isNewRecord.value = finalScore > prevBest
    if (finalScore > prevBest) {
      bestScores.value[level.value - 1] = finalScore
      void store.value.submitScore(finalScore)
    }
    const prevStrikes = store.value.read<number>('strikesbest') || 0
    if (state.value.strikes > prevStrikes) {
      void store.value.save('strikesbest', state.value.strikes)
    }
    if (
      (state.value.level === 1 && finalScore >= 45) ||
      (state.value.level === 2 && finalScore >= 100)
    ) {
      game.achievements.emit('银河高手')
    }
    saves.value[level.value - 1] = null
    finishStats([state.value])
  } else {
    meta.value[level.value] = { id: game.round.id, seconds: game.round.seconds }
    void store.value.save('progress', { ...state.value, round: meta.value[level.value] })
    saves.value[level.value - 1] = state.value
  }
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
  if (ev.target instanceof HTMLElement && ev.target.closest('button, input, select, textarea')) return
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
  window.addEventListener('keydown', onKeyDown)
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
        if (!game.calm && !game.settings?.fast && game.settings?.slowmo !== false) slow = 26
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
      follow: !game.calm && game.settings?.cameraMotion !== false,
      focus: focus.value,
      mint: mint.value,
      particles: game.loop.quality.particles,
    }
    renderer.render(world, aim, dt)
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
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
    <!-- 1. 开球准备界面 -->
    <div v-if="screen === 'setup'" class="setup-screen">
      <div class="setup-card">
        <div class="setup-scroll">
          <div class="setup-head">
            <span class="badge-icon" aria-hidden="true">🎳</span>
            <div>
              <h2>星际保龄球</h2>
              <p>霓虹太空 3D 球道 · 一划击倒太空瓶</p>
            </div>
          </div>

          <div class="variants">
            <button
              v-for="(name, id) in modes"
              v-show="id !== 'family' || game.competition"
              :aria-pressed="selection === id"
              @click="selection = id"
            >
              {{ name }}
            </button>
          </div>
          <div class="variants" v-if="family">
            <button v-for="n in [2, 3, 4]" :aria-pressed="seats === n" @click="seats = n">
              {{ n }} 人
            </button>
          </div>
          <button
            v-if="selection !== 'classic' && previous"
            class="resume-btn"
            @click="resumeSavedGame(true)"
          >
            继续上次{{ modes[previous.mode] }}
          </button>
          <button
            v-if="selection === 'classic' && savedState"
            class="resume-btn"
            @click="resumeSavedGame()"
          >
            <Play :size="20" />
            继续上次星际挑战（{{ B.configFor(savedState.level).name }} · 已投
            {{ savedState.rolls.length }} 球）
          </button>

          <div class="section">
            <label>选择球道难度</label>
            <div class="diff-grid">
              <button
                :class="{ active: level === 1 }"
                @click="
                  () => {
                    level = 1
                    tapSfx()
                  }
                "
              >
                <strong>🌱 萌芽球道（3–5岁）</strong>
                <small>6 瓶 · 5 轮 · 能量护栏防洗沟</small>
              </button>
              <button
                :class="{ active: level === 2 }"
                @click="
                  () => {
                    level = 2
                    tapSfx()
                  }
                "
              >
                <strong>🚀 标准球道（6–9岁）</strong>
                <small>10 瓶 · 10 轮 · 完整计分与弧线球</small>
              </button>
            </div>
          </div>

          <div class="section">
            <label>挑选能量球皮肤</label>
            <div class="skin-row">
              <button
                v-for="s in SKIN_OPTIONS"
                :key="s.id"
                :disabled="
                  (s.id === 'jade' && game.round.count('pins') < 30) ||
                  (s.id === 'coral' && game.round.count('missions') < 3)
                "
                :class="{ active: skin === s.id }"
                @click="
                  () => {
                    skin = s.id
                    tapSfx()
                  }
                "
              >
                <span class="dot" :style="{ background: s.color }" />
                {{ s.name }}
                {{
                  s.id === 'jade' && game.round.count('pins') < 30
                    ? '🔒 30 瓶'
                    : s.id === 'coral' && game.round.count('missions') < 3
                      ? '🔒 3 星'
                      : ''
                }}
              </button>
              <button
                :disabled="game.round.count('games') < 3"
                :class="{ active: mint }"
                @click="mint = !mint"
              >
                薄荷星海 {{ game.round.count('games') < 3 ? '🔒 3 局' : '' }}
              </button>
            </div>
          </div>

          <div class="section">
            <label>操作方式</label>
            <div class="ctrl-row">
              <button
                :class="{ active: control === 'swipe' }"
                @click="
                  () => {
                    control = 'swipe'
                    tapSfx()
                  }
                "
              >
                <Hand :size="18" /> 一划投球
              </button>
              <button
                :class="{ active: control === 'tap' }"
                @click="
                  () => {
                    control = 'tap'
                    tapSfx()
                  }
                "
              >
                <Pointer :size="18" /> 两步轻点
              </button>
            </div>
          </div>
        </div>
        <div class="setup-foot">
          <span v-if="bestScore > 0" class="best-pill"
            ><Trophy :size="16" /> {{ drill ? '最多星星' : '最高分' }} {{ bestScore }}</span
          >
          <button class="launch-btn" @click="startNewGame(level)">
            <Sparkles :size="20" /> 开始开球
          </button>
        </div>
      </div>
    </div>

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

<style scoped>
.bowling-root {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: radial-gradient(circle at 50% 18%, #151e54 0%, #070b1f 70%);
  color: #f3f7ff;
  user-select: none;
  touch-action: none;
}

.setup-screen,
.result-screen {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 16px;
  overflow-y: auto;
}

.setup-card,
.result-card {
  width: min(560px, 100%);
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: clamp(18px, 3.2vmin, 28px);
  border-radius: 28px;
  background: rgba(11, 16, 44, 0.92);
  border: 2px solid rgba(56, 245, 255, 0.48);
  box-shadow:
    0 20px 50px rgba(0, 0, 0, 0.55),
    0 0 28px rgba(56, 245, 255, 0.16);
}

.setup-head {
  display: flex;
  align-items: center;
  gap: 14px;
}
.badge-icon {
  width: 58px;
  height: 58px;
  border-radius: 18px;
  display: grid;
  place-items: center;
  font-size: 32px;
  background: linear-gradient(145deg, rgba(56, 245, 255, 0.2), rgba(255, 70, 235, 0.25));
  border: 1.5px solid rgba(56, 245, 255, 0.5);
}
.setup-head h2 {
  margin: 0;
  font-size: clamp(22px, 3.6vmin, 30px);
  color: #38f5ff;
  font-weight: 1000;
}
.setup-head p {
  margin: 4px 0 0;
  color: #b7c9ff;
  font-size: 0.94rem;
}

.resume-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px 16px;
  border-radius: 16px;
  border: 1.5px solid #ffe066;
  background: rgba(255, 224, 102, 0.14);
  color: #ffe885;
  font-weight: 900;
  font-size: 0.98rem;
  cursor: pointer;
}

.section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.section label {
  font-size: 0.88rem;
  font-weight: 800;
  color: #9cb5ff;
}

.diff-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.diff-grid button,
.skin-row button,
.ctrl-row button {
  padding: 12px;
  border-radius: 16px;
  border: 1.5px solid rgba(145, 175, 255, 0.26);
  background: rgba(255, 255, 255, 0.05);
  color: #e6efff;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: left;
  transition:
    transform 0.12s,
    border-color 0.15s,
    background 0.15s;
}
.diff-grid button small {
  color: #9fb7f5;
  font-size: 0.8rem;
}
.diff-grid button.active,
.skin-row button.active,
.ctrl-row button.active {
  border-color: #38f5ff;
  background: rgba(56, 245, 255, 0.16);
  box-shadow: 0 0 16px rgba(56, 245, 255, 0.26);
}

.skin-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.skin-row button,
.ctrl-row button {
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-weight: 800;
}
.dot {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  box-shadow: 0 0 10px currentColor;
}
.ctrl-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.setup-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.best-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(255, 224, 102, 0.14);
  color: #ffe066;
  font-weight: 900;
}
.launch-btn {
  flex: 1;
  min-height: 54px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px 24px;
  border-radius: 18px;
  border: none;
  background: linear-gradient(135deg, #22f2ff 0%, #8c52ff 52%, #ff46eb 100%);
  color: #ffffff;
  font-size: 1.1rem;
  font-weight: 1000;
  cursor: pointer;
  box-shadow: 0 10px 24px rgba(140, 82, 255, 0.42);
}

.play-screen {
  container-type: size;
  position: relative;
  width: 100%;
  height: 100%;
}
.lane-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.top-hud {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  pointer-events: none;
  z-index: 5;
}
.top-hud > * {
  pointer-events: auto;
}
.status-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(11, 16, 44, 0.8);
  border: 1px solid rgba(145, 175, 255, 0.3);
  color: #dce8ff;
  font-size: 0.82rem;
  font-weight: 800;
}
.bumper-on {
  border-color: rgba(56, 245, 255, 0.6);
  color: #6df8ff;
}
.toggle-btn {
  cursor: pointer;
  border-color: rgba(255, 82, 229, 0.55);
  color: #ff9af4;
}

.callout {
  position: absolute;
  top: 34%;
  left: 50%;
  transform: translate(-50%, -50%);
  padding: 12px 24px;
  border-radius: 999px;
  font-size: clamp(18px, 3.2vmin, 28px);
  font-weight: 1000;
  background: rgba(9, 14, 42, 0.88);
  border: 2px solid #38f5ff;
  color: #ffffff;
  box-shadow:
    0 12px 32px rgba(0, 0, 0, 0.55),
    0 0 24px rgba(56, 245, 255, 0.35);
  pointer-events: none;
  white-space: nowrap;
  z-index: 6;
}
.callout.strike {
  border-color: #ffe066;
  color: #ffe87a;
}
.callout.spare {
  border-color: #ff52e5;
  color: #ffa6f4;
}

.bottom-dock {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: max(12px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
  z-index: 5;
}
.power-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  width: min(340px, 100%);
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(10, 15, 42, 0.86);
  border: 1px solid rgba(56, 245, 255, 0.5);
  font-size: 0.85rem;
  font-weight: 800;
}
.power-track {
  flex: 1;
  height: 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}
.power-fill {
  height: 100%;
  background: linear-gradient(90deg, #22f2ff, #ff46eb, #ffe066);
}

.dock-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: min(440px, 100%);
  pointer-events: auto;
}
.nudge-btn {
  width: 56px;
  height: 56px;
  border-radius: 18px;
  border: 1.5px solid rgba(56, 245, 255, 0.55);
  background: rgba(11, 17, 48, 0.86);
  color: #38f5ff;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.nudge-btn:disabled,
.throw-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.throw-btn {
  flex: 1;
  min-height: 56px;
  padding: 0 18px;
  border-radius: 18px;
  border: 1.5px solid rgba(255, 255, 255, 0.4);
  background: linear-gradient(135deg, rgba(34, 242, 255, 0.92), rgba(162, 74, 255, 0.92));
  color: #070b1f;
  font-size: clamp(15px, 2.3vmin, 18px);
  font-weight: 1000;
  cursor: pointer;
  box-shadow: 0 8px 22px rgba(34, 242, 255, 0.35);
}

.result-card {
  text-align: center;
  align-items: center;
}
.result-emoji {
  font-size: 56px;
}
.result-card h2 {
  margin: 0;
  color: #38f5ff;
  font-size: 1.6rem;
}
.final-score {
  font-size: 3.4rem;
  font-weight: 1000;
  color: #ffe066;
  line-height: 1;
}
.final-score small {
  font-size: 1.2rem;
  color: #c8dcff;
}
.stat-grid {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.stat-grid > div {
  padding: 12px 8px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.stat-grid strong {
  font-size: 1.5rem;
  color: #38f5ff;
}
.stat-grid span {
  font-size: 0.82rem;
  color: #a9bff7;
}
.result-actions {
  width: 100%;
  display: flex;
  gap: 10px;
}
.secondary-btn {
  padding: 12px 18px;
  border-radius: 18px;
  border: 1.5px solid rgba(145, 175, 255, 0.4);
  background: rgba(255, 255, 255, 0.07);
  color: #e6efff;
  font-weight: 800;
  cursor: pointer;
}

.pop-enter-active,
.pop-leave-active {
  transition:
    opacity 0.2s,
    transform 0.2s;
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translate(-50%, -62%) scale(0.9);
}

/* 手机横屏时将操作区移到球道右侧。 */
@container (height < 480px) and (width >= 560px) {
  .bottom-dock {
    left: auto;
    width: min(28%, 210px);
  }
  .dock-row {
    flex-wrap: wrap;
  }
  .throw-btn {
    order: -1;
    flex-basis: 100%;
    padding: 0 6px;
  }
  .status-bar {
    align-self: flex-start;
    flex-direction: column;
  }
  .callout {
    top: 60%;
    font-size: 15px;
    padding: 6px 12px;
  }
}

@media (max-width: 520px) {
  .diff-grid {
    grid-template-columns: 1fr;
  }
}

.setup-screen,
.result-screen {
  align-items: safe center;
  touch-action: pan-y;
}
.setup-card,
.result-card {
  margin-block: auto;
  min-width: 0;
  max-width: 100%;
  gap: 10px;
}
.setup-screen {
  display: flex;
  align-items: center;
  justify-content: center;
}
.setup-card {
  max-height: 100%;
  padding: 14px;
}
.setup-scroll {
  overflow-y: auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overscroll-behavior: contain;
  padding: 4px;
}
.setup-scroll > * {
  flex-shrink: 0;
}
.setup-scroll,
.setup-scroll *,
.result-screen * {
  touch-action: pan-y;
}
.setup-foot {
  flex-shrink: 0;
  background: #141c49;
  box-shadow: 0 0 0 7px #141c49;
  border-radius: 16px;
  z-index: 3;
}
.skin-row,
.variants,
.status-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.variants button {
  color: #e6e6ff;
  border: 1px solid #7799de77;
  background: #ffffff12;
  padding: 6px 13px;
  border-radius: 15px;
  font-weight: bold;
}
.variants button[aria-pressed='true'] {
  background: #323473;
  border-color: #5dfff8;
  color: #80fffd;
}
.setup-screen button,
.nudge-btn,
.toggle-btn {
  min-height: 48px;
}
.task-title {
  padding: 10px 14px;
  border-radius: 20px;
  font-size: clamp(14px, 2.6vmin, 22px);
  text-align: center;
  background: #101942ec;
  color: #fff2bc;
  font-weight: 800;
}
.guide {
  background: #141c49da;
  color: #fff4b3;
  white-space: normal;
}
.calm * {
  animation: none !important;
  transition: none !important;
}
@media (max-width: 480px) {
  .setup-card {
    padding: 14px;
  }
  .variants button,
  .skin-row button {
    padding: 6px;
    font-size: 14px;
  }
  .status-bar {
    gap: 2px;
  }
  .chip {
    font-size: 12px;
    padding: 4px 6px;
  }
}
</style>
