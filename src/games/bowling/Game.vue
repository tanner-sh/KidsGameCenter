<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { Sparkles, Play, RotateCcw, Shield, Target, Hand, Pointer, ChevronLeft, ChevronRight, Trophy } from '@lucide/vue'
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
import Scoreboard from './Scoreboard.vue'
import {
  throwSfx,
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
const bestScore = computed(() => bestScores.value[level.value - 1])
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
let dragActive = false
let dragStartX = 0
let dragStartY = 0
let dragStartTime = 0
let dragLastX = 0
let dragMovedUp = false
let calloutTimer: (() => void) | undefined
let nextRollTimer: (() => void) | undefined

const cfg = computed(() => B.configFor(state.value.level))
const board = computed(() => B.scoreBoard(state.value.rolls, state.value.level))
const turn = computed(() => B.currentTurn(state.value.rolls, state.value.level))

const SKIN_OPTIONS: { id: BallSkin; name: string; color: string }[] = [
  { id: 'cyan', name: '极光青', color: '#22f2ff' },
  { id: 'nebula', name: '星云紫', color: '#c45cff' },
  { id: 'solar', name: '太阳金', color: '#ffb830' },
]

async function loadSaved() {
  const raw = await Promise.all(stores.map((s) => s.load<unknown>('progress')))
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

function resetWorldForCurrentTurn() {
  aimX.value = 0
  aimAngle.value = 0
  aimPower.value = 0.78
  phase.value = 'ready'
  world = createWorld(state.value.level, state.value.standing, aimX.value)
  renderer?.setBumpers(world.bumpers)
  renderer?.setSkin(state.value.skin as BallSkin)
}

function mountRenderer() {
  if (!canvasRef.value || !stageRef.value) return
  renderer?.destroy()
  renderer = createBowlingRenderer(canvasRef.value, state.value.skin as BallSkin)
  const rect = stageRef.value.getBoundingClientRect()
  renderer.resize(rect.width || window.innerWidth, rect.height || window.innerHeight)
  renderer.setBumpers(world.bumpers)
}

function startNewGame(chosenLevel = level.value) {
  tapSfx()
  level.value = chosenLevel
  state.value = B.createGame(chosenLevel, { skin: skin.value, control: control.value })
  isNewRecord.value = false
  screen.value = 'play'
  resetWorldForCurrentTurn()
  nextTick(() => {
    mountRenderer()
    showCallout(chosenLevel === 1 ? '护栏已开启！向上一划开球' : '标准 10 瓶！瞄准球道中心', 'info', 2000)
  })
}

function resumeSavedGame() {
  if (!savedState.value) return
  tapSfx()
  state.value = savedState.value
  level.value = savedState.value.level
  skin.value = savedState.value.skin as BallSkin
  control.value = savedState.value.control as 'swipe' | 'tap'
  isNewRecord.value = false
  screen.value = 'play'
  resetWorldForCurrentTurn()
  nextTick(() => {
    mountRenderer()
    showCallout(`继续第 ${turn.value.frameIndex + 1} 轮挑战！`, 'info', 1800)
  })
}

function doThrow(angle: number, speed: number, spin = 0) {
  if (phase.value !== 'ready' && phase.value !== 'tapPower') return
  world = createWorld(state.value.level, state.value.standing, aimX.value)
  launchBall(world, { angle, speed, spin })
  phase.value = 'rolling'
  const powerNorm = Math.max(0, Math.min(1, (speed - 5.5) / 8))
  throwSfx(powerNorm)
}

function handleRollSettled() {
  phase.value = 'pauseAfterRoll'
  const knocked = fallenPinIds(world)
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
    showCallout(state.value.streak >= 2 ? `🔥 ${state.value.streak} 连全中！太厉害啦！` : '⚡ 星际全中！STRIKE!', 'strike', 2000)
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
    if ((state.value.level === 1 && finalScore >= 45) || (state.value.level === 2 && finalScore >= 100)) {
      game.achievements.emit('银河高手')
    }
    saves.value[level.value - 1] = null
    nextRollTimer?.()
    nextRollTimer = game.clock.delay(() => {
      finishSfx(isNewRecord.value)
      screen.value = 'result'
    }, 1500)
  } else {
    void store.value.save('progress', state.value)
    saves.value[level.value - 1] = state.value
    nextRollTimer?.()
    nextRollTimer = game.clock.delay(() => {
      resetWorldForCurrentTurn()
    }, 1350)
  }
}

// 指针操作：左右移位 + 向上一划投球
function onPointerDown(ev: PointerEvent) {
  if (screen.value !== 'play') return
  if (control.value === 'tap') return
  if (phase.value !== 'ready') return
  dragActive = true
  dragMovedUp = false
  dragStartX = ev.clientX
  dragStartY = ev.clientY
  dragLastX = ev.clientX
  dragStartTime = performance.now()
  ;(ev.currentTarget as HTMLElement)?.setPointerCapture?.(ev.pointerId)
}

function onPointerMove(ev: PointerEvent) {
  if (!dragActive || phase.value !== 'ready') return
  const rect = stageRef.value?.getBoundingClientRect()
  const w = rect?.width || 400
  const dx = ev.clientX - dragStartX
  const dy = dragStartY - ev.clientY // 向上为正
  if (dy > 26) {
    dragMovedUp = true
    aimAngle.value = Math.max(-0.36, Math.min(0.36, (dx / Math.max(180, w * 0.45)) * 0.55))
    aimPower.value = Math.max(0.4, Math.min(1, dy / 220))
  } else {
    // 水平微调发球站位
    const step = (ev.clientX - dragLastX) / Math.max(220, w * 0.52)
    const maxPos = LANE_HALF_W - world.ball.radius - 0.04
    aimX.value = Math.max(-maxPos, Math.min(maxPos, aimX.value + step))
    world.ball.x = aimX.value
  }
  dragLastX = ev.clientX
}

function onPointerUp(ev: PointerEvent) {
  if (!dragActive) return
  dragActive = false
  if (phase.value !== 'ready') return
  const dy = dragStartY - ev.clientY
  const dx = ev.clientX - dragStartX
  const dt = Math.max(40, performance.now() - dragStartTime)
  if (dragMovedUp || dy > 38) {
    const rect = stageRef.value?.getBoundingClientRect()
    const w = rect?.width || 400
    const angle = Math.max(-0.36, Math.min(0.36, (dx / Math.max(180, w * 0.45)) * 0.52))
    const speed = Math.max(6.8, Math.min(12.8, 6.2 + (dy / dt) * 4.2))
    const spin = state.value.level === 2 ? Math.max(-1.3, Math.min(1.3, (dx / Math.max(160, w * 0.4)) * 1.1)) : 0
    doThrow(angle, speed, spin)
  }
}

function nudgePosition(dir: -1 | 1) {
  if (phase.value !== 'ready') return
  tapSfx()
  const maxPos = LANE_HALF_W - world.ball.radius - 0.04
  aimX.value = Math.max(-maxPos, Math.min(maxPos, aimX.value + dir * 0.1))
  world.ball.x = aimX.value
}

function handleTapAction() {
  if (screen.value !== 'play') return
  if (phase.value === 'ready') {
    tapSfx()
    if (control.value === 'tap') {
      phase.value = 'tapPower'
      powerTime = 0
    } else {
      // 划球模式下的快捷投球按钮
      doThrow(aimAngle.value, 9.6, 0)
    }
  } else if (phase.value === 'tapPower') {
    const speed = 6.8 + aimPower.value * 5.6
    doThrow(aimAngle.value, speed, 0)
  }
}

function toggleControl() {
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
  if (!stageRef.value || !renderer) return
  const rect = stageRef.value.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0) {
    renderer.resize(rect.width, rect.height)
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
      sweepTime += dt * (state.value.level === 1 ? 1.7 : 2.3)
      aimAngle.value = Math.sin(sweepTime) * (state.value.level === 1 ? 0.24 : 0.34)
    } else if (phase.value === 'tapPower') {
      powerTime += dt * 3.1
      aimPower.value = 0.25 + ((Math.sin(powerTime) + 1) / 2) * 0.75
    } else if (phase.value === 'rolling') {
      const ev = stepPhysics(world, dt)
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

  game.loop.frame((dt) => {
    if (screen.value !== 'play' || !renderer) return
    const aim: AimOverlay = {
      visible: phase.value === 'ready' || phase.value === 'tapPower',
      x: aimX.value,
      angle: aimAngle.value,
      power: aimPower.value,
      longGuide: state.value.level === 1,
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
  <div ref="stageRef" class="bowling-root">
    <!-- 1. 开球准备界面 -->
    <div v-if="screen === 'setup'" class="setup-screen">
      <div class="setup-card">
        <div class="setup-head">
          <span class="badge-icon" aria-hidden="true">🎳</span>
          <div>
            <h2>星际保龄球</h2>
            <p>霓虹太空 3D 球道 · 一划击倒太空瓶</p>
          </div>
        </div>

        <button v-if="savedState" class="resume-btn" @click="resumeSavedGame">
          <Play :size="20" />
          继续上次星际挑战（{{ B.configFor(savedState.level).name }} · 已投 {{ savedState.rolls.length }} 球）
        </button>

        <div class="section">
          <label>选择球道难度</label>
          <div class="diff-grid">
            <button :class="{ active: level === 1 }" @click="level = 1; tapSfx()">
              <strong>🌱 萌芽球道（3–5岁）</strong>
              <small>6 瓶 · 5 轮 · 能量护栏防洗沟</small>
            </button>
            <button :class="{ active: level === 2 }" @click="level = 2; tapSfx()">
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
              :class="{ active: skin === s.id }"
              @click="skin = s.id; tapSfx()"
            >
              <span class="dot" :style="{ background: s.color }" />
              {{ s.name }}
            </button>
          </div>
        </div>

        <div class="section">
          <label>操作方式</label>
          <div class="ctrl-row">
            <button :class="{ active: control === 'swipe' }" @click="control = 'swipe'; tapSfx()">
              <Hand :size="18" /> 一划投球
            </button>
            <button :class="{ active: control === 'tap' }" @click="control = 'tap'; tapSfx()">
              <Pointer :size="18" /> 两步轻点
            </button>
          </div>
        </div>

        <div class="setup-foot">
          <span v-if="bestScore > 0" class="best-pill"><Trophy :size="16" /> 最高分 {{ bestScore }}</span>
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
        @pointercancel="onPointerUp"
      />

      <div class="top-hud">
        <Scoreboard
          :frames="board.frames"
          :active-index="turn.frameIndex"
          :total="board.total"
          :done="board.done"
        />
        <div class="status-bar">
          <span class="chip">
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
        <div class="result-actions">
          <button class="secondary-btn" @click="screen = 'setup'; tapSfx()">更换球道</button>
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
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55), 0 0 28px rgba(56, 245, 255, 0.16);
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
  transition: transform 0.12s, border-color 0.15s, background 0.15s;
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
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55), 0 0 24px rgba(56, 245, 255, 0.35);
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
  transition: opacity 0.2s, transform 0.2s;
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
</style>
