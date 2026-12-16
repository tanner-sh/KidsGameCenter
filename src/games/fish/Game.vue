<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useGame } from '../../sdk'
import { CANNON_TIERS, FishEngine, type FishMode } from './engine'
import { renderOcean } from './renderer'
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

const modeMeta: Record<FishMode, { label: string; desc: string; icon: string }> = {
  free: { label: '自由漫游', desc: '不限时轻松捉鱼，收集海洋图鉴', icon: '🐠' },
  mission: { label: '海洋探索', desc: '90秒趣味任务，认识更多海洋朋友', icon: '🧭' },
  timed: { label: '限时大丰收', desc: '60秒连击挑战，迎接鱼群大潮', icon: '⚡' },
}

const availableModes = computed<FishMode[]>(() =>
  game.competition ? ['free', 'mission', 'timed'] : ['free', 'mission'],
)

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

function finishRound() {
  if (!engine) return
  const s = engine.state
  const slot = slotForMode(s.mode)
  const prevBest = Number(game.storage.read<number>(slot) || 0)
  isNewRecord.value = s.score > prevBest && s.score > 0
  saveProgress()
  game.round.finish(modeMeta[s.mode].label, {
    hits: s.caught,
    combo: s.maxCombo,
    missions: s.missionsDone,
  })
  showResult.value = true
  sfx.finishSfx(isNewRecord.value)
}

function switchMode(nextMode: FishMode) {
  sfx.tapSfx()
  if (engine && engine.state.caught > 0 && !engine.state.finished) {
    saveProgress()
    game.round.finish(modeMeta[engine.state.mode].label, {
      hits: engine.state.caught,
      combo: engine.state.maxCombo,
      missions: engine.state.missionsDone,
    })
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
  window.addEventListener('keydown', onKeyDown, { signal: game.signal })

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
      game.round.finish(modeMeta[engine.state.mode].label, {
        hits: engine.state.caught,
        combo: engine.state.maxCombo,
        missions: engine.state.missionsDone,
      })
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

    <!-- Mode Switch Modal -->
    <div v-if="showMenu" class="overlay" @click.self="showMenu = false">
      <div class="modal">
        <h3>选择海洋玩法</h3>
        <div class="mode-list">
          <button
            v-for="m in availableModes"
            :key="m"
            class="mode-card"
            :class="{ active: mode === m }"
            @click="switchMode(m)"
          >
            <span class="mode-icon">{{ modeMeta[m].icon }}</span>
            <div>
              <strong>{{ modeMeta[m].label }}</strong>
              <p>{{ modeMeta[m].desc }}</p>
            </div>
          </button>
        </div>
        <button class="close-btn" @click="showMenu = false">继续玩</button>
      </div>
    </div>

    <!-- Ocean Encyclopedia Modal -->
    <div v-if="showDex" class="overlay" @click.self="showDex = false">
      <div class="modal dex-modal">
        <h3>📖 海洋图鉴（已认识 {{ discoveredCount }}/{{ SPECIES.length }}）</h3>
        <div class="dex-grid">
          <div
            v-for="sp in SPECIES"
            :key="sp.id"
            class="dex-item"
            :class="{ found: (dexMap[sp.id] || 0) > 0 }"
          >
            <div class="dex-head">
              <span class="dex-emoji">{{ (dexMap[sp.id] || 0) > 0 ? sp.emoji : '❓' }}</span>
              <div>
                <strong>{{ (dexMap[sp.id] || 0) > 0 ? sp.name : '神秘小鱼' }}</strong>
                <small v-if="(dexMap[sp.id] || 0) > 0">已捉 {{ dexMap[sp.id] }} 次 · {{ sp.points }}⭐</small>
                <small v-else>快去海底发现它吧</small>
              </div>
            </div>
            <p v-if="(dexMap[sp.id] || 0) > 0" class="dex-fact">{{ sp.fact }}</p>
          </div>
        </div>
        <button class="close-btn" @click="showDex = false">返回海洋</button>
      </div>
    </div>

    <!-- Round Result Modal -->
    <div v-if="showResult" class="overlay">
      <div class="modal result-modal">
        <div class="result-emoji">{{ isNewRecord ? '🏆' : '🎉' }}</div>
        <h3>{{ isNewRecord ? '打破新纪录啦！' : '大丰收啦！' }}</h3>
        <div class="result-stats">
          <div>
            <span>获得星星</span>
            <strong>⭐ {{ score }}</strong>
          </div>
          <div>
            <span>捉到小鱼</span>
            <strong>🐟 {{ caught }}</strong>
          </div>
          <div>
            <span>最高连击</span>
            <strong>🔥 {{ maxCombo }}</strong>
          </div>
          <div v-if="missionsDone > 0">
            <span>完成任务</span>
            <strong>🧭 {{ missionsDone }}</strong>
          </div>
        </div>
        <div class="result-actions">
          <button class="primary-btn" @click="startSession(mode)">再来一局</button>
          <button class="close-btn" @click="showResult = false; showMenu = true">换个模式</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fish-root {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  user-select: none;
  background: #063b69;
  color: #f8fafc;
}
.ocean-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: crosshair;
}
.hud-top {
  position: absolute;
  top: 10px;
  left: 12px;
  right: 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}
.pill,
.hud-btn {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 13px;
  border-radius: 999px;
  background: rgba(7, 41, 74, 0.72);
  border: 2px solid rgba(125, 211, 252, 0.45);
  backdrop-filter: blur(6px);
  color: #f8fafc;
  font-weight: 800;
  font-size: 14px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22);
}
.score-pill strong {
  color: #fde047;
  font-size: 18px;
}
.score-pill small {
  opacity: 0.78;
  font-size: 12px;
}
.timer-pill {
  background: rgba(14, 116, 144, 0.85);
}
.timer-pill.urgent {
  background: rgba(225, 29, 72, 0.88);
  border-color: #fda4af;
}
.mission-pill strong {
  color: #7dd3fc;
}
.combo-pill {
  background: linear-gradient(135deg, #f97316, #ef4444);
  border-color: #fde047;
}
.hud-actions {
  margin-left: auto;
  display: flex;
  gap: 8px;
}
.hud-btn {
  cursor: pointer;
  background: rgba(12, 74, 110, 0.85);
}
.hud-btn:active {
  transform: scale(0.96);
}
.ocean-banner {
  position: absolute;
  top: 72px;
  left: 50%;
  transform: translateX(-50%);
  padding: 8px 20px;
  border-radius: 999px;
  background: linear-gradient(135deg, rgba(250, 204, 21, 0.95), rgba(249, 115, 22, 0.95));
  color: #1e293b;
  font-weight: 900;
  font-size: 16px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.28);
  pointer-events: none;
}
.cannon-bar {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 10px;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  pointer-events: none;
}
.tier-box {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 22px;
  background: rgba(7, 41, 74, 0.78);
  border: 2px solid rgba(125, 211, 252, 0.5);
}
.tier-btn {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  background: #38bdf8;
  color: #082f49;
  font-size: 20px;
  font-weight: 900;
  cursor: pointer;
}
.tier-btn:disabled {
  opacity: 0.35;
  cursor: default;
}
.tier-label {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 56px;
  line-height: 1.15;
}
.tier-label strong {
  font-size: 13px;
}
.tier-label small {
  font-size: 11px;
  color: #7dd3fc;
}
.rainbow-btn {
  pointer-events: auto;
  position: relative;
  overflow: hidden;
  min-width: 170px;
  height: 46px;
  padding: 0 16px;
  border-radius: 23px;
  border: 2px solid rgba(255, 255, 255, 0.6);
  background: rgba(7, 41, 74, 0.8);
  color: #ffffff;
  font-weight: 900;
  font-size: 14px;
  cursor: pointer;
}
.rainbow-btn:disabled {
  cursor: default;
}
.rainbow-btn.ready {
  border-color: #fde047;
  box-shadow: 0 0 18px rgba(253, 224, 71, 0.75);
}
.rainbow-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, #38bdf8, #a855f7, #f43f5e, #facc15);
  transition: width 0.2s ease;
}
.rainbow-text {
  position: relative;
  z-index: 1;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.65);
}
.overlay {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(3, 20, 42, 0.72);
  backdrop-filter: blur(6px);
}
.modal {
  width: min(460px, 100%);
  max-height: 84vh;
  overflow-y: auto;
  padding: 22px;
  border-radius: 26px;
  background: linear-gradient(160deg, #0c4a6e, #082f49);
  border: 3px solid rgba(125, 211, 252, 0.65);
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.modal h3 {
  margin: 0;
  text-align: center;
  font-size: 22px;
  color: #fde047;
}
.mode-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.mode-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 18px;
  border: 2px solid rgba(125, 211, 252, 0.35);
  background: rgba(255, 255, 255, 0.08);
  color: #f8fafc;
  text-align: left;
  cursor: pointer;
}
.mode-card.active {
  border-color: #fde047;
  background: rgba(56, 189, 248, 0.22);
}
.mode-icon {
  font-size: 28px;
}
.mode-card p {
  margin: 2px 0 0;
  font-size: 13px;
  opacity: 0.85;
}
.dex-modal {
  width: min(640px, 100%);
}
.dex-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}
.dex-item {
  padding: 10px 12px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(125, 211, 252, 0.25);
  opacity: 0.68;
}
.dex-item.found {
  opacity: 1;
  background: rgba(14, 165, 233, 0.18);
  border-color: rgba(125, 211, 252, 0.65);
}
.dex-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.dex-emoji {
  font-size: 28px;
}
.dex-head small {
  display: block;
  font-size: 12px;
  color: #bae6fd;
}
.dex-fact {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.4;
  color: #e0f2fe;
}
.result-modal {
  text-align: center;
}
.result-emoji {
  font-size: 52px;
}
.result-stats {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}
.result-stats > div {
  padding: 10px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.1);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.result-stats span {
  font-size: 12px;
  opacity: 0.8;
}
.result-stats strong {
  font-size: 20px;
  color: #fde047;
}
.result-actions {
  display: flex;
  gap: 10px;
}
.primary-btn,
.close-btn {
  flex: 1;
  padding: 12px 16px;
  border-radius: 16px;
  border: 0;
  font-weight: 900;
  font-size: 16px;
  cursor: pointer;
}
.primary-btn {
  background: linear-gradient(135deg, #facc15, #f97316);
  color: #1e293b;
}
.close-btn {
  background: rgba(255, 255, 255, 0.16);
  color: #f8fafc;
}
</style>
