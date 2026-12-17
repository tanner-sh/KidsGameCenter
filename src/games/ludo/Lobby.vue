<script setup lang="ts">
import { Rocket, Users, HeartHandshake, Wifi, Sparkles, Play, Plus, X } from '@lucide/vue'
import { useGame } from '../../sdk'
import { THEME_STYLES, SHIP_META } from './Board.vue'
import Animal from '../../Animal.vue'
import { sizeName, shipIcon, type Setup } from './setup'
import type { LudoState, RoomView } from './types'
import { tapSfx } from './sfx'
const game = useGame()
const props = defineProps<{
  setup: Setup
  room: RoomView | null
  savedState?: LudoState | null
  archived?: LudoState | null
  reconnect: string
}>()
const {
  playType,
  level,
  count,
  size,
  ai,
  fast,
  onlineCoop,
  myShip,
  theme,
  joinCode,
  err,
  chooseLevel,
  relay,
} = props.setup
const emit = defineEmits<{
  start: []
  resume: [state?: LudoState | null]
  create: []
  join: []
  action: [name: string, data?: Record<string, unknown>]
  leave: []
}>()
</script>
<template>
  <!-- 1. 出发大厅 -->
  <section v-if="!room" class="setup-shell">
    <div class="setup-options">
      <div class="hero">
        <span class="badge-pill"><Sparkles :size="16" /> 太空飞行棋 · 奇遇版</span>
        <h1>小飞船大冒险</h1>
      </div>

      <button
        v-if="savedState && (game.competition || savedState.mode === 'coop')"
        type="button"
        class="resume-card"
        @click="emit('resume')"
      >
        <Play :size="22" />
        <span>继续上次的太空冒险 · {{ sizeName(savedState.players[0].pos.length) }}</span>
      </button>

      <button
        v-if="archived && (game.competition || archived?.mode === 'coop')"
        class="resume-card"
        @click="emit('resume', archived)"
      >
        查看旧档备份
      </button>
      <button
        v-if="reconnect && !game.offline"
        class="resume-card"
        @click="
          () => {
            joinCode = reconnect
            emit('join')
          }
        "
      >
        找回房间 {{ reconnect }}
      </button>
      <div class="mode-grid">
        <button
          type="button"
          v-if="game.competition"
          class="mode-btn"
          :class="{ on: playType === 'solo' }"
          @click="playType = 'solo'"
        >
          <Rocket :size="24" />
          <strong>单人冒险</strong>
          <small>和太空伙伴玩</small>
        </button>
        <button
          type="button"
          v-if="game.competition"
          class="mode-btn"
          :class="{ on: playType === 'local' }"
          @click="playType = 'local'"
        >
          <Users :size="24" />
          <strong>同屏一起玩</strong>
          <small>2–4 人轮流点</small>
        </button>
        <button
          type="button"
          class="mode-btn"
          :class="{ on: playType === 'coop' && size !== 1 }"
          @click="
            () => {
              playType = 'coop'
              size = level === 1 ? 2 : 4
            }
          "
        >
          <HeartHandshake :size="24" />
          <strong>亲子合作</strong>
          <small>击掌加速回基地</small>
        </button>
        <button
          type="button"
          class="mode-btn"
          :class="{ on: playType === 'online' }"
          :disabled="game.offline"
          @click="playType = 'online'"
        >
          <Wifi :size="24" />
          <strong>联机房间</strong>
          <small>{{ game.offline ? '联网后可用' : '两台设备同玩' }}</small>
        </button>
      </div>

      <div class="seg config-row">
        <button
          :aria-pressed="playType === 'coop' && size === 1 && count === 2 && level === 1"
          @click="relay"
        >
          ⭐ 双人星际接力
        </button>
        <button v-for="n in [1, 2, 4]" :key="n" :aria-pressed="size === n" @click="size = n">
          {{ sizeName(n) }} · {{ n }} 架
        </button>
      </div>
      <div v-if="playType === 'solo'" class="seg config-row">
        <button
          v-for="(name, i) in ['好奇宝宝', '稳健机长', '策略高手']"
          :aria-pressed="ai === i + 1"
          @click="ai = i + 1"
        >
          {{ name }}
        </button>
        <button :aria-pressed="fast" @click="fast = !fast">电脑快进</button>
      </div>
      <div class="config-row">
        <div class="seg">
          <button type="button" :aria-pressed="level === 1" @click="chooseLevel(1)">
            ⭐ 小星星（3–5岁）
          </button>
          <button type="button" :aria-pressed="level === 2" @click="chooseLevel(2)">
            🚀 大机长（6岁+）
          </button>
        </div>

        <div v-if="playType !== 'online'" class="seg">
          <button
            v-for="n in [2, 3, 4]"
            :key="n"
            type="button"
            :aria-pressed="count === n"
            @click="count = n"
          >
            {{ n }} 人
          </button>
        </div>
      </div>

      <!-- 选飞船 + 选星系主题 -->
      <div class="pick-row">
        <div class="seg ship-seg" aria-label="选择飞船造型">
          <button
            v-for="s in SHIP_META"
            :key="s.id"
            :disabled="s.id === 'saturn' && game.round.count('goals') < 2"
            type="button"
            :aria-pressed="myShip === s.id"
            @click="((myShip = s.id), tapSfx())"
          >
            {{ s.icon }} {{ s.label }}
            {{ s.id === 'saturn' && game.round.count('goals') < 2 ? '🔒 送回 2 架' : '' }}
          </button>
        </div>
        <div class="seg" aria-label="选择星系主题">
          <button
            v-for="(info, id) in THEME_STYLES"
            :key="id"
            type="button"
            :disabled="id === 'aurora' && game.round.count('games') < 3"
            :aria-pressed="theme === id"
            @click="((theme = String(id)), tapSfx())"
          >
            {{ info.name }}
            {{ id === 'aurora' && game.round.count('games') < 3 ? '🔒 完成 3 局' : '' }}
          </button>
        </div>
      </div>
    </div>
    <div v-if="playType === 'online'" class="online-box">
      <button v-if="game.competition" class="ghost-btn" @click="onlineCoop = !onlineCoop">
        {{ onlineCoop ? '🤝 合作' : '🏁 竞速' }} · 点此切换
      </button>
      <button type="button" class="launch-btn" @click="emit('create')">
        <Rocket :size="22" /> 创建太空房间
      </button>
      <div class="join-bar">
        <input
          v-model="joinCode"
          type="text"
          inputmode="numeric"
          maxlength="4"
          placeholder="输入 4 位房间号"
          aria-label="输入 4 位房间号"
        />
        <button type="button" class="join-btn" @click="emit('join')">加入</button>
      </div>
    </div>

    <button v-else type="button" class="launch-btn" @click="emit('start')">
      <Rocket :size="24" /> 发射出发！
    </button>

    <p v-if="err" class="err-msg">{{ err }}</p>
  </section>

  <!-- 2. 联机等候室 -->
  <section v-else class="setup-shell">
    <div class="room-header">
      <span class="badge-pill">太空房间号</span>
      <div class="room-code" aria-label="房间号">{{ room.code }}</div>
      <small>让另一台设备输入这 4 位数字加入</small>
    </div>

    <div class="seat-list">
      <div v-for="m in room.members" :key="m.index" class="seat-card">
        <Animal :kind="m.avatar" />
        <div class="seat-info">
          <strong>{{ shipIcon(m.ship) }} {{ m.name }}</strong>
          <small>{{ m.ai ? '电脑伙伴' : m.mine ? '你' : '在线伙伴' }}</small>
        </div>
        <button
          v-if="room.host && m.index > 0"
          type="button"
          class="icon-btn"
          aria-label="移除座位"
          @click="emit('action', 'removeSeat', { index: m.index })"
        >
          <X :size="18" />
        </button>
      </div>
      <button
        v-if="room.host && room.members.length < 4"
        type="button"
        class="add-ai-btn"
        @click="emit('action', 'addAi')"
      >
        <Plus :size="20" /> 加一个电脑伙伴
      </button>
    </div>

    <div v-if="room.host" class="config-row">
      <div class="seg">
        <button
          type="button"
          v-if="game.competition"
          :aria-pressed="room.mode === 'race'"
          @click="emit('action', 'config', { mode: 'race' })"
        >
          竞速比赛
        </button>
        <button
          type="button"
          :aria-pressed="room.mode === 'coop'"
          @click="emit('action', 'config', { mode: 'coop' })"
        >
          亲子合作
        </button>
      </div>
      <div class="seg">
        <button
          type="button"
          :aria-pressed="room.level === 1"
          @click="emit('action', 'config', { level: 1 })"
        >
          小星星
        </button>
        <button
          type="button"
          :aria-pressed="room.level === 2"
          @click="emit('action', 'config', { level: 2 })"
        >
          大机长
        </button>
      </div>
    </div>

    <div v-if="room.host" class="seg">
      <button
        v-for="n in [1, 2, 4]"
        :aria-pressed="room.size === n"
        @click="emit('action', 'config', { size: n })"
      >
        {{ sizeName(n) }} · {{ n }} 架
      </button>
    </div>
    <div class="room-actions">
      <button type="button" class="ghost-btn" @click="emit('leave')">退出房间</button>
      <button v-if="room.host" type="button" class="launch-btn" @click="emit('action', 'start')">
        <Rocket :size="22" /> 开始发射！
      </button>
      <div v-else class="wait-pill">等待房主发射…</div>
    </div>
    <p v-if="err" class="err-msg">{{ err }}</p>
  </section>
</template>
<style scoped src="./controls.css"></style>
<style scoped>
.setup-shell {
  width: min(680px, 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 13px;
  padding: 18px;
  border-radius: 28px;
  background: rgba(18, 27, 64, 0.84);
  border: 2px solid rgba(130, 165, 255, 0.25);
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.45);
}
.hero {
  text-align: center;
}
.hero h1 {
  text-shadow: none;
  -webkit-text-stroke: 0;
  filter: none;
  margin: 4px 0 0;
  font-size: clamp(1.6rem, 3.8vw, 2.2rem);
  color: #fff;
  letter-spacing: 0.04em;
}
.badge-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 14px;
  border-radius: 999px;
  background: rgba(255, 209, 71, 0.18);
  color: #ffd147;
  font-weight: 700;
  font-size: 0.9rem;
}
.resume-card {
  width: 100%;
  min-height: 52px;
  border: 2px solid #56e39f;
  border-radius: 18px;
  background: rgba(86, 227, 159, 0.16);
  color: #d8ffec;
  font-size: 1.02rem;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  cursor: pointer;
}
.mode-grid {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.mode-btn {
  min-height: 78px;
  padding: 10px;
  border-radius: 18px;
  border: 2px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: #f4f7ff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  cursor: pointer;
  transition:
    transform 0.14s ease,
    border-color 0.14s ease,
    background 0.14s ease;
}
.mode-btn strong {
  font-size: 1.02rem;
}
.mode-btn small {
  color: #b7c6f0;
  font-size: 0.8rem;
}
.mode-btn.on {
  border-color: #ffd147;
  background: rgba(255, 209, 71, 0.18);
  transform: translateY(-2px);
}
.mode-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.pick-row,
.config-row {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
}
.online-box {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.join-bar {
  display: flex;
  gap: 10px;
}
.join-bar input {
  flex: 1;
  min-height: 50px;
  padding: 0 16px;
  border-radius: 16px;
  border: 2px solid rgba(255, 255, 255, 0.22);
  background: rgba(9, 13, 36, 0.85);
  color: #fff;
  font-size: 1.15rem;
  font-weight: 700;
  letter-spacing: 0.18em;
  text-align: center;
}
.join-btn {
  min-width: 92px;
  min-height: 50px;
  border: 0;
  border-radius: 16px;
  background: #45c7ff;
  color: #08122b;
  font-size: 1.02rem;
  font-weight: 800;
  cursor: pointer;
}
.err-msg {
  margin: 0;
  color: #ff94a2;
  font-weight: 700;
}

/* 联机等候室 */
.room-header {
  text-align: center;
}
.room-code {
  font-size: 2.8rem;
  font-weight: 900;
  letter-spacing: 0.28em;
  color: #ffd147;
  margin: 6px 0;
}
.seat-list {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.seat-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.08);
}
.seat-card :deep(svg) {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
}
.seat-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.seat-info small {
  color: #b7c6f0;
}
.icon-btn {
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.add-ai-btn {
  min-height: 64px;
  border: 2px dashed rgba(255, 255, 255, 0.26);
  border-radius: 18px;
  background: transparent;
  color: #cde0ff;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
}
.room-actions {
  width: 100%;
  display: flex;
  gap: 12px;
  align-items: center;
}
.room-actions .launch-btn {
  flex: 1;
}
.wait-pill {
  flex: 1;
  text-align: center;
  padding: 14px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.08);
  font-weight: 700;
  color: #ffd147;
}

.setup-shell {
  margin-block: auto;
  max-width: 100%;
  flex-shrink: 0;
}
.setup-shell:has(.setup-options) {
  max-height: 100%;
  padding: 12px;
}
.setup-options {
  width: 100%;
  min-height: 0;
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.setup-options > * {
  flex-shrink: 0;
}
.setup-options,
.setup-options *,
.setup-shell,
.setup-shell * {
  touch-action: pan-y;
}
.setup-shell > .launch-btn,
.online-box,
.room-actions {
  flex-shrink: 0;
}
.room-actions {
  position: sticky;
  bottom: 0;
}
@media (min-width: 700px) {
  .mode-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@media (max-height: 540px) {
  .hero .badge-pill {
    display: none;
  }
  .hero h1 {
    font-size: 20px;
  }
  .mode-btn {
    padding: 5px;
    min-height: 54px;
  }
  .mode-btn small {
    display: none;
  }
  .online-box {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
  }
  .online-box .launch-btn {
    width: auto;
    min-height: 48px;
    font-size: 15px;
    padding: 5px;
  }
  .online-box .join-bar {
    flex: 1;
    min-width: 210px;
  }
}

.online-box,
.room-actions {
  background: #131e46;
  border-radius: 20px;
  padding: 6px;
}
@media (max-height: 540px) {
  .setup-shell {
    gap: 6px;
  }
  .setup-shell > .launch-btn {
    box-shadow: 0 0 0 8px #15234a;
  }
}
</style>
