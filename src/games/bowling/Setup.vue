<script setup lang="ts">
import { Sparkles, Play, Hand, Pointer, Trophy } from '@lucide/vue'
import { useGame } from '../../sdk'
import * as B from '../../../shared/bowling.mjs'
import { modes, type Mode } from './challenges'
import type { BallSkin } from './scene'
import type { BowlingState, Resume } from './records'
import { tapSfx } from './sfx'
const game = useGame()
defineProps<{ previous?: Resume; savedState: BowlingState | null; bestScore: number }>()
const emit = defineEmits<{ start: [level: number]; resume: [extra: boolean] }>()
const selection = defineModel<Mode>('selection', { required: true })
const level = defineModel<number>('level', { required: true })
const seats = defineModel<number>('seats', { required: true })
const mint = defineModel<boolean>('mint', { required: true })
const skin = defineModel<BallSkin>('skin', { required: true })
const control = defineModel<'tap' | 'swipe'>('control', { required: true })
const SKIN_OPTIONS: { id: BallSkin; name: string; color: string }[] = [
  { id: 'cyan', name: '极光青', color: '#22f2ff' },
  { id: 'nebula', name: '星云紫', color: '#c45cff' },
  { id: 'solar', name: '太阳金', color: '#ffb830' },
  { id: 'jade', name: '翡翠绿', color: '#00bf83' },
  { id: 'coral', name: '珊瑚红', color: '#ff4866' },
]
</script>
<template>
  <!-- 1. 开球准备界面 -->
  <div class="setup-screen">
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
        <div class="variants" v-if="selection === 'family'">
          <button v-for="n in [2, 3, 4]" :aria-pressed="seats === n" @click="seats = n">
            {{ n }} 人
          </button>
        </div>
        <button
          v-if="selection !== 'classic' && previous"
          class="resume-btn"
          @click="emit('resume', true)"
        >
          继续上次{{ modes[previous.mode] }}
        </button>
        <button
          v-if="selection === 'classic' && savedState"
          class="resume-btn"
          @click="emit('resume', false)"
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
          ><Trophy :size="16" />
          {{ selection !== 'classic' && selection !== 'family' ? '最多星星' : '最高分' }}
          {{ bestScore }}</span
        >
        <button class="launch-btn" @click="emit('start', level)">
          <Sparkles :size="20" /> 开始开球
        </button>
      </div>
    </div>
  </div>
</template>
<style scoped src="./panels.css"></style>
<style scoped>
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
@media (max-width: 520px) {
  .diff-grid {
    grid-template-columns: 1fr;
  }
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
.setup-scroll * {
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
.variants {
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
.setup-screen button {
  min-height: 48px;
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
}
</style>
