<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useGame } from '../../sdk'
import { CANNON_TIERS, FishEngine, type FishMode } from './engine'
import { renderOcean } from './renderer'
import Panels from './Panels.vue'
import { modeMeta } from './modes'
import { SPECIES } from './species'
import * as sfx from './sfx'

const props = defineProps<{ paused: boolean; level: number }>()
const game = useGame()

const stageRef = ref<HTMLElement>()
const canvasRef = ref<HTMLCanvasElement>()

const mode = ref<FishMode>('free')
const showMenu = ref(false)
const showDex = ref(false)
const showResult = ref(false)
const isNewRecord = ref(false)

// Reactive HUD mirrors updated from engine
const score = ref(0)
const best = ref(0)
const caught = ref(0)
const combo = ref(0)
const maxCombo = ref(0)
const cannonTier = ref<1 | 2 | 3>(1)
const rainbowCharge = ref(0)
const timeLeft = ref(0)
const missionsDone = ref(0)
const missionLabel = ref('')
const missionEmoji = ref('🌊')
const missionProgress = ref(0)
const missionTarget = ref(1)
const bannerText = ref('')
const dexMap = ref<Record<string, number>>({})

const discoveredCount = computed(() => SPECIES.filter((s) => (dexMap.value[s.id] || 0) > 0).length)

const tierInfo = computed(() => CANNON_TIERS[cannonTier.value - 1])

let engine: FishEngine | null = null
let pointerDown = false
let pointerPos = { x: 0, y: 0 }
let lastDpr = 1

function slotForMode(m: FishMode) {
  return m === 'timed' ? 'timedbest' : m === 'mission' ? 'missionbest' : 'best'
}

async function loadSavedDex(): Promise<Record<string, number>> {
  const saved = await game.storage.load<Record<string, number>>('dex')
  return saved && typeof saved === 'object' ? { ...saved } : {}
}

function saveProgress() {
  if (!engine) return
  const s = engine.state
  if (Object.keys(s.dex).length > 0) {
    void game.storage.save('dex', { ...s.dex })
  }
  const slot = slotForMode(s.mode)
  const prevBest = Number(game.storage.read<number>(slot) || 0)
  if (s.score > prevBest) {
    void game.storage.save(slot, s.score)
    best.value = s.score
  }
}

function syncHud() {
  if (!engine) return
  const s = engine.state
  score.value = s.score
  caught.value = s.caught
  combo.value = s.combo
  maxCombo.value = s.maxCombo
  cannonTier.value = s.cannonTier
  rainbowCharge.value = Math.round(s.rainbowCharge)
  timeLeft.value = Math.ceil(s.timeLeft)
  missionsDone.value = s.missionsDone
  bannerText.value = s.bannerText
  if (s.mission) {
    missionLabel.value = s.mission.label
    missionEmoji.value = s.mission.emoji
    missionProgress.value = s.mission.progress
    missionTarget.value = s.mission.target
  } else {
    missionLabel.value = ''
  }
}

function startSession(nextMode: FishMode = mode.value, initialDex?: Record<string, number>) {
  mode.value = nextMode
  showMenu.value = false
  showResult.value = false
  isNewRecord.value = false

  const el = stageRef.value
  const w = el?.clientWidth || window.innerWidth
  const h = el?.clientHeight || window.innerHeight
  const savedDex = initialDex ? { ...initialDex } : { ...dexMap.value }
  dexMap.value = { ...savedDex }
  best.value = Number(game.storage.read<number>(slotForMode(nextMode)) || 0)

  engine = new FishEngine(w, h, {
    mode: nextMode,
    difficulty: props.level || game.difficulty || 1,
    calm: game.calm,
    dex: savedDex,
    events: {
      onFire: (tier) => sfx.fireSfx(tier),
      onNet: (rainbow) => sfx.netSfx(rainbow),
      onHit: () => sfx.hitSfx(),
      onCatch: (sp, _pts, curCombo) => {
        sfx.catchSfx(sp, curCombo)
        if (engine) dexMap.value = { ...engine.state.dex }
        game.achievements.emit('初次捉鱼')
        if (curCombo >= 5) game.achievements.emit('泡泡连击')
        if (sp.id === 'whale') game.achievements.emit('鲸鱼朋友')
        if (discoveredCount.value >= 6) game.achievements.emit('海洋图鉴家')
        if (engine && engine.state.score >= 500) game.achievements.emit('深海小达人')
      },
      onMissionComplete: () => sfx.missionSfx(),
      onRainbowReady: () => sfx.rainbowReadySfx(),
      onRainbowBurst: () => game.achievements.emit('彩虹大潮'),
      onSchoolIncoming: () => sfx.schoolSfx(),
      onRoundEnd: () => finishRound(),
    },
  })

  game.round.start()
  syncHud()
}

function recordRound() {
  if (!engine) return
  const s = engine.state
  game.round.finish(modeMeta[s.mode].label, {
    hits: s.caught,
    combo: s.maxCombo,
    missions: s.missionsDone,
  })
}
function finishRound() {
  if (!engine) return
  const s = engine.state
  const slot = slotForMode(s.mode)
  const prevBest = Number(game.storage.read<number>(slot) || 0)
  isNewRecord.value = s.score > prevBest && s.score > 0
  saveProgress()
  recordRound()
  showResult.value = true
  sfx.finishSfx(isNewRecord.value)
}

function switchMode(nextMode: FishMode) {
  sfx.tapSfx()
  if (engine && engine.state.caught > 0 && !engine.state.finished) {
    saveProgress()
    recordRound()
  }
  startSession(nextMode)
}

function stepTier(delta: 1 | -1) {
  if (!engine) return
  engine.stepCannonTier(delta)
  cannonTier.value = engine.state.cannonTier
  sfx.tapSfx()
}

function triggerRainbow() {
  if (!engine || props.paused || showDex.value || showMenu.value || showResult.value) return
  engine.triggerRainbowWave()
  syncHud()
}

function resizeCanvas() {
  const el = stageRef.value
  const canvas = canvasRef.value
  if (!el || !canvas) return
  const w = Math.max(320, el.clientWidth)
  const h = Math.max(320, el.clientHeight)
  const dpr = game.performance.ratio
  lastDpr = dpr
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  engine?.resize(w, h)
}

function onPointer(e: PointerEvent) {
  const canvas = canvasRef.value
  if (!canvas || !engine || props.paused || showDex.value || showMenu.value || showResult.value) {
    pointerDown = false
    return
  }
  const rect = canvas.getBoundingClientRect()
  const x = e.clientX - rect.left
  const y = e.clientY - rect.top
  pointerPos = { x, y }
  engine.aimAt(x, y)

  if (e.type === 'pointerdown') {
    pointerDown = true
    engine.fireAt(x, y)
  } else if (e.type === 'pointerup' || e.type === 'pointercancel' || e.type === 'lostpointercapture') {
    pointerDown = false
  }
}

function onKeyDown(e: KeyboardEvent) {
  if (!engine || props.paused || showDex.value || showMenu.value || showResult.value) return
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
    engine.rotateCannon(-0.14)
  } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
    engine.rotateCannon(0.14)
  } else if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    engine.fireAt()
  } else if (e.key === '1' || e.key === '2' || e.key === '3') {
    engine.setCannonTier(Number(e.key) as 1 | 2 | 3)
    cannonTier.value = engine.state.cannonTier
    sfx.tapSfx()
  } else if (e.key === 'r' || e.key === 'R') {
    triggerRainbow()
  }
}

watch(
  () => game.competition,
  (allowed) => {
    if (!allowed && mode.value === 'timed') switchMode('free')
  },
)

onMounted(() => {
  const canvas = canvasRef.value!
  const el = stageRef.value!

  resizeCanvas()
  const ro = new ResizeObserver(resizeCanvas)
  ro.observe(el)
  game.own(() => ro.disconnect())

  game.input.bind(canvas, onPointer)
  game.input.keyboard(onKeyDown)

  startSession('free')
  game.defer(
    loadSavedDex().then((saved) => {
      if (game.signal.aborted) return
      dexMap.value = { ...saved, ...dexMap.value }
      if (engine) engine.state.dex = { ...dexMap.value }
    }),
  )

  game.beforeClose(() => {
    saveProgress()
    if (engine && engine.state.caught > 0 && !engine.state.finished) {
      recordRound()
    }
    sfx.stopSfx()
  })

  const ctx2d = canvas.getContext('2d')
  game.loop.frame((dt) => {
    if (!engine || !ctx2d) return
    const overlayOpen = showDex.value || showMenu.value || showResult.value
    if (!overlayOpen && !props.paused) {
      if (pointerDown) engine.fireAt(pointerPos.x, pointerPos.y)
      engine.update(dt)
      syncHud()
    }
    ctx2d.save()
    ctx2d.setTransform(lastDpr, 0, 0, lastDpr, 0, 0)
    renderOcean(ctx2d, engine, { assist: game.assist, calm: game.calm })
    ctx2d.restore()
  })
})

onBeforeUnmount(() => {
  sfx.stopSfx()
})
</script>

<template>
  <div ref="stageRef" class="fish-root" :class="{ calm: game.calm }">
    <canvas ref="canvasRef" class="ocean-canvas" aria-label="泡泡捕鱼海洋画布" />

    <!-- Top HUD -->
    <div class="hud-top">
      <div class="pill score-pill">
        <span class="star-icon">⭐</span>
        <strong>{{ score }}</strong>
        <small v-if="best > 0">最高 {{ best }}</small>
      </div>

      <div v-if="timeLeft > 0" class="pill timer-pill" :class="{ urgent: timeLeft <= 10 }">
        ⏱ {{ timeLeft }}s
      </div>

      <div v-if="missionLabel" class="pill mission-pill">
        <span>{{ missionEmoji }} {{ missionLabel }}</span>
        <strong>{{ missionProgress }}/{{ missionTarget }}</strong>
      </div>

      <div v-if="combo >= 2" class="pill combo-pill">🔥 {{ combo }} 连击</div>

      <div class="hud-actions">
        <button class="hud-btn" @click="showDex = true" aria-label="海洋图鉴">
          📖 图鉴 {{ discoveredCount }}/{{ SPECIES.length }}
        </button>
        <button class="hud-btn" @click="showMenu = true" aria-label="切换模式">
          {{ modeMeta[mode].icon }} {{ modeMeta[mode].label }}
        </button>
      </div>
    </div>

    <!-- Center announcement banner -->
    <transition name="pop">
      <div v-if="bannerText" class="ocean-banner">{{ bannerText }}</div>
    </transition>

    <!-- Bottom Cannon Controls -->
    <div class="cannon-bar">
      <div class="tier-box">
        <button
          class="tier-btn"
          :disabled="cannonTier <= 1"
          @click="stepTier(-1)"
          aria-label="减小泡泡网"
        >
          −
        </button>
        <div class="tier-label">
          <strong>{{ tierInfo.name }}</strong>
          <small>Lv.{{ cannonTier }}</small>
        </div>
        <button
          class="tier-btn"
          :disabled="cannonTier >= 3"
          @click="stepTier(1)"
          aria-label="增大泡泡网"
        >
          +
        </button>
      </div>

      <button
        class="rainbow-btn"
        :class="{ ready: rainbowCharge >= 100 }"
        :disabled="rainbowCharge < 100"
        @click="triggerRainbow"
      >
        <span class="rainbow-fill" :style="{ width: rainbowCharge + '%' }" />
        <span class="rainbow-text">
          {{ rainbowCharge >= 100 ? '🌈 释放彩虹大潮！' : `🌈 彩虹能量 ${rainbowCharge}%` }}
        </span>
      </button>
    </div>

    <Panels
      v-model:showMenu="showMenu"
      v-model:showDex="showDex"
      v-model:showResult="showResult"
      :mode="mode"
      :discoveredCount="discoveredCount"
      :dexMap="dexMap"
      :score="score"
      :isNewRecord="isNewRecord"
      :maxCombo="maxCombo"
      :missionsDone="missionsDone"
      :caught="caught"
      @switch="switchMode"
      @restart="startSession(mode)"
    />
  </div>
</template>

<style scoped src="./game.css"></style>
