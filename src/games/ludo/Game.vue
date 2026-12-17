<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { RotateCcw, Zap } from '@lucide/vue'
import { useSaves } from './saves'
import { useSetup, sizeName, shipIcon } from './setup'
import { usePlayback } from './playback'
import { useRoom } from './room'
import type { LudoState, RoomView } from './types'
import Lobby from './Lobby.vue'
import { useGame, type PlayProps } from '../../sdk'
import { promptVoice } from '../../sdk/audio'
import Animal from '../../Animal.vue'
import Board, { PALETTE } from './Board.vue'
import Dice from './Dice.vue'
import * as L from '../../../shared/ludo.mjs'
import { winSfx, tapSfx, voiceCue, stopSay } from './sfx'

const game = useGame()
const props = defineProps<PlayProps>()

const screen = ref<'setup' | 'room' | 'play'>('setup')
const setup = useSetup(game, props.level)
const { playType, level, count, size, ai, fast, onlineCoop, myShip, theme, err } = setup
const flown = computed(
  () => state.value?.players.flatMap((p) => p.pos).filter((x) => x === L.GOAL).length || 0,
)
const { savedState, archived, loadSaves, saveTurn } = useSaves(game, level, err)
let localSlot = 'progress'

// 对局状态
const state = ref<LudoState | null>(null)
const {
  displayPlayers,
  diceFace,
  rolling,
  animating,
  nudge,
  banner,
  toast,
  bumping,
  boosting,
  syncDisplay,
  cancelAnimation,
  playEvents,
} = usePlayback(game, fast, state, {
  persist,
  handleDone,
  clearTimers,
  updateTurnPrompt,
  scheduleTurnHelpers,
})
const achievedWin = ref(false)

// 联机房间状态
const { room, sending, reconnect, fetchRoom, roomAction, createRoom, joinRoom, leaveRoom } = useRoom(
  game,
  props,
  setup,
  {
    changed: applyRoom,
    lost: backToSetup,
    idle: () => {
      if (!animating.value) scheduleTurnHelpers()
    },
  },
)
let aiTimer: (() => void) | undefined
let autoMoveTimer: (() => void) | undefined
let idleTimer: (() => void) | undefined
const BOTS = [
  { name: '太空熊', avatar: 'bear', ship: 'ufo' },
  { name: '月兔号', avatar: 'bunny', ship: 'whale' },
  { name: '星际猫', avatar: 'cat', ship: 'comet' },
  { name: '小熊猫', avatar: 'panda', ship: 'rocket' },
]
const KIDS = [
  { name: '小伙伴', avatar: 'bunny', ship: 'ufo' },
  { name: '星际兔', avatar: 'cat', ship: 'whale' },
  { name: '太空熊', avatar: 'bear', ship: 'comet' },
]

const currentPlayer = computed(() => (state.value ? state.value.players[state.value.turn] : null))
const currentColor = computed(() =>
  currentPlayer.value ? PALETTE[currentPlayer.value.color].fill : '#ffd147',
)
const movable = computed(() => (state.value && !animating.value ? L.legalMoves(state.value) : []))
const isMyTurn = computed(() => {
  if (props.paused || sending.value || !state.value || state.value.phase === 'done' || animating.value)
    return false
  const p = state.value.players[state.value.turn]
  if (!p || p.ai > 0) return false
  if (room.value) return room.value.mySeats.includes(state.value.turn)
  return true
})
const canRoll = computed(() => isMyTurn.value && state.value?.phase === 'roll' && !rolling.value)
const canBoost = computed(
  () =>
    canRoll.value && (currentPlayer.value?.stars || 0) >= L.BOOST_COST && !currentPlayer.value?.boost,
)
const canPick = computed(
  () => isMyTurn.value && state.value?.phase === 'move' && movable.value.length > 0,
)

function clearTimers() {
  aiTimer?.()
  aiTimer = undefined
  autoMoveTimer?.()
  autoMoveTimer = undefined
  idleTimer?.()
  idleTimer = undefined
  nudge.value = false
}

function persist() {
  if (room.value || !state.value) return
  saveTurn(state.value, localSlot, diceFace.value)
}
function handleDone(s: LudoState) {
  if (achievedWin.value) return
  achievedWin.value = true
  const store = game.storageForLevel(s.level)
  const n = s.players[0].pos.length
  const won =
    s.mode === 'coop' ||
    (room.value ? room.value.mySeats.includes(s.result!.order[0]) : !s.players[s.result!.order[0]].ai)
  game.round.finish((s.mode === 'coop' ? '合作' : '竞速') + sizeName(n), {
    goals: s.players.flatMap((p) => p.pos).filter((x) => x === L.GOAL).length,
    helps: s.players.reduce((a, p) => a + (p.helps || 0), 0),
    wins: Number(won),
    rolls: s.rolls || s.moves,
    missions: Number(s.mode === 'coop'),
  })
  const marker = 'ludo-win:' + game.playerId
  if (room.value?.roundId && localStorage[marker] === room.value.roundId) return
  if (room.value?.roundId) localStorage[marker] = room.value.roundId
  const score = (value: number) => {
    void store.save(n === 1 ? 'quickbest' : n === 2 ? 'journeybest' : 'classicbest', value)
    if (n === L.config(s).planes) void store.submitScore(value)
  }
  winSfx()
  voiceCue('finish')
  if (s.mode === 'coop') {
    banner.value = '太棒啦！全员一起回到太空站！'
    game.achievements.emit('太空合作')
    const prevCoop = (store.read<number>('coopbest') || 0) + 1
    void store.save('coopbest', prevCoop)
    score(Math.max(100, 300 - s.moves))
  } else {
    const winnerIdx = s.result?.order?.[0] ?? 0
    const winner = s.players[winnerIdx]
    const iWon = room.value ? room.value.mySeats.includes(winnerIdx) : winner.ai === 0
    banner.value = `${winner.name} 到达太空站啦！`
    if (iWon) {
      game.achievements.emit('星际首胜')
      const wins = (store.read<number>('winsbest') || 0) + 1
      void store.save('winsbest', wins)
      if (wins >= 3) game.achievements.emit('星际常胜')
      score(Math.max(100, 320 - s.moves))
    } else {
      score(Math.max(50, 180 - s.moves))
    }
  }
}

function updateTurnPrompt() {
  const s = state.value
  if (!s || s.phase === 'done') return
  const p = s.players[s.turn]
  if (p.ai > 0) {
    banner.value = `${p.name} 正在思考…`
    return
  }
  if (room.value && !room.value.mySeats.includes(s.turn)) {
    banner.value = `等待 ${p.name} 行动…`
    return
  }
  if (s.phase === 'roll') {
    if (!game.calm && s.moves > 0 && s.players.filter((x) => !x.ai).length > 1)
      promptVoice('轮到' + p.name)
    banner.value = p.boost ? `⚡ 超级推进就绪，点骰子！` : `轮到 ${p.name} 啦，点骰子！`
  } else {
    banner.value = `点一架发光的小飞船！`
  }
}

function scheduleTurnHelpers() {
  clearTimers()
  const s = state.value
  if (!s || s.phase === 'done' || animating.value) return
  const p = s.players[s.turn]

  if (p.ai > 0) {
    if (room.value && !room.value.host) return
    aiTimer = game.clock.delay(
      () => {
        void runAiStep()
      },
      fast.value || game.flag('fast') ? 120 : s.phase === 'roll' ? 660 : 500,
    )
    return
  }

  if (room.value && !room.value.mySeats.includes(s.turn)) return

  // 幼儿友好：小星星难度下只有 1 架可走，或所有可走飞船都在停机坪时自动起飞
  if (s.phase === 'move') {
    const moves = L.legalMoves(s)
    const allInHangar = moves.length > 0 && moves.every((i) => p.pos[i] === L.HANGAR)
    if (moves.length === 1 || (s.level === 1 && allInHangar && game.assist)) {
      autoMoveTimer = game.clock.delay(() => {
        if (canPick.value) void doMove(moves[0])
      }, 480)
      return
    }
  }

  idleTimer = game.clock.delay(() => {
    if (game.assist) {
      nudge.value = true
      promptVoice(s.phase === 'roll' ? p.name + '，点骰子' : '点亮着的飞船')
    }
  }, 8000)
}

async function act(action: string, extra: Record<string, unknown>, run: (s: LudoState) => any[]) {
  if (!state.value || props.paused || !game.active || animating.value || sending.value) return
  clearTimers()
  if (room.value) return roomAction(action, extra)
  const next = L.clone(state.value)
  const events = run(next)
  await playEvents(state.value, next, events)
}
function activateBoost() {
  if (canBoost.value) return act('boost', {}, L.useBoost)
}
function doRoll() {
  if (canRoll.value) return act('roll', {}, L.rollDice)
}
function doMove(plane: number) {
  if (canPick.value && movable.value.includes(plane))
    return act('move', { plane }, (s) => L.move(s, plane))
}
function support(to: number, kind: string) {
  if (canRoll.value) return act('support', { to, kind }, (s) => L.support(s, to, kind))
}
function runAiStep() {
  if (state.value?.phase === 'done' || (room.value && !room.value.host)) return
  return act('aiStep', {}, L.autoStep)
}

// ---------- 本地开局 / 读档 ----------
function startLocal() {
  if (
    props.paused ||
    !game.active ||
    playType.value === 'online' ||
    (!game.competition && playType.value !== 'coop')
  )
    return
  cancelAnimation()
  leaveRoom()
  localSlot = 'progress'
  game.round.start()
  promptVoice('点骰子，出发吧')
  tapSfx()
  err.value = ''
  achievedWin.value = false
  const isCoop = playType.value === 'coop'
  const isSolo = playType.value === 'solo'
  const players = [{ name: game.playerName, avatar: game.avatar, ship: myShip.value, ai: 0 }]
  for (let i = 1; i < count.value; i++) {
    if (isSolo) {
      const bot = BOTS[(i - 1) % BOTS.length]
      players.push({ name: bot.name, avatar: bot.avatar, ship: bot.ship, ai: ai.value })
    } else {
      const kid = KIDS[(i - 1) % KIDS.length]
      players.push({ name: `${kid.name}${i + 1}`, avatar: kid.avatar, ship: kid.ship, ai: 0 })
    }
  }
  const s = L.create({
    level: level.value,
    size: size.value,
    mode: isCoop ? 'coop' : 'race',
    theme: theme.value,
    players,
  }) as LudoState
  state.value = s
  syncDisplay(s)
  screen.value = 'play'
  diceFace.value = 6
  persist()
  updateTurnPrompt()
  scheduleTurnHelpers()
}

function resumeSaved(source = savedState.value) {
  if (!source || props.paused || !game.active || (!game.competition && source.mode === 'race')) return
  cancelAnimation()
  leaveRoom()
  tapSfx()
  achievedWin.value = false
  localSlot = source === archived.value[source.level] ? 'archive' : 'progress'
  const s: LudoState = L.clone(source)
  L.resumeTurn(s)
  game.round.start(s.round)
  level.value = s.level
  size.value = s.players[0].pos.length
  count.value = s.players.length
  ai.value = s.players.find((p) => p.ai)?.ai || s.level
  myShip.value = s.players[0].ship || 'rocket'
  theme.value = s.theme || 'cosmos'
  playType.value = s.mode === 'coop' ? 'coop' : s.players.some((p) => p.ai) ? 'solo' : 'local'
  diceFace.value = s.roll || s.face || 6
  state.value = s
  syncDisplay(s)
  screen.value = 'play'
  updateTurnPrompt()
  scheduleTurnHelpers()
}

function restartGame() {
  tapSfx()
  if (room.value) {
    if (room.value.host) void roomAction('restart')
    return
  }
  startLocal()
}

function backToSetup() {
  persist()
  leaveRoom()
  cancelAnimation()
  game.round.stop()
  tapSfx()
  clearTimers()
  toast.value = ''
  stopSay()
  state.value = null
  screen.value = 'setup'
}

// ---------- 在线联机房间 ----------
function applyRoom(next: RoomView, fresh: boolean, replay: boolean) {
  if (next.status === 'waiting') {
    screen.value = 'room'
    return
  }
  if (!next.state) return
  if (fresh) {
    achievedWin.value = false
    game.round.start({ id: next.roundId })
    diceFace.value = 6
  }
  screen.value = 'play'
  if (replay && state.value && !animating.value) {
    void playEvents(state.value, next.state, next.events)
    return
  }
  cancelAnimation()
  state.value = next.state
  diceFace.value = next.state.roll || diceFace.value
  syncDisplay(next.state)
  if (next.state.phase === 'done') void handleDone(next.state)
  else {
    updateTurnPrompt()
    scheduleTurnHelpers()
  }
}
function onKey(e: KeyboardEvent) {
  if (e.repeat || props.paused) return
  if (screen.value === 'play' && (e.code === 'Space' || e.code === 'Enter') && canRoll.value) {
    e.preventDefault()
    void doRoll()
  }
}
watch(
  () => props.paused,
  (p) => {
    if (p) {
      stopSay()
      persist()
    } else if (room.value) void fetchRoom()
  },
)

onMounted(() => {
  game.input.keyboard(onKey)
  game.own(() => {
    clearTimers()
    stopSay()
  })
  game.defer(
    loadSaves().catch(() => {
      err.value = '旧进度读取失败，请稍后重试'
    }),
  )
})
watch(
  () => game.competition,
  (allowed) => {
    if (!allowed) {
      if (state.value?.mode === 'race' || room.value?.mode === 'race') backToSetup()
      playType.value = 'coop'
      onlineCoop.value = true
    }
  },
)
</script>

<template>
  <div class="ludo-root" :class="{ calm: game.calm }">
    <Lobby
      v-if="screen !== 'play'"
      :setup="setup"
      :room="room"
      :saved-state="savedState"
      :archived="archived[level]"
      :reconnect="reconnect"
      @start="startLocal"
      @resume="resumeSaved"
      @create="createRoom"
      @join="joinRoom"
      @action="roomAction"
      @leave="backToSetup"
    />
    <!-- 3. 太空棋盘对局 -->
    <section v-else-if="screen === 'play' && state" class="play-shell" :data-rolls="state.rolls">
      <div class="board-wrap">
        <Board
          :players="displayPlayers"
          :turn="state.turn"
          :roll="state.roll"
          :level="state.level"
          :theme="state.theme"
          :movable="movable"
          :can-pick="canPick"
          :nudge="nudge"
          :bumping="bumping"
          :boosting="boosting"
          :toast="err || toast"
          @pick="doMove"
        />
      </div>

      <aside class="deck">
        <div class="turn-card" :style="{ '--accent': currentColor }">
          <Animal v-if="currentPlayer" :kind="currentPlayer.avatar" />
          <div class="turn-text">
            <strong>{{ shipIcon(currentPlayer?.ship) }} {{ currentPlayer?.name }}</strong>
            <span>{{ banner }}</span>
          </div>
          <span v-if="room" class="code-tag">#{{ room.code }}</span>
        </div>

        <div class="dice-zone">
          <Dice
            :value="diceFace"
            :rolling="rolling"
            :active="canRoll"
            :color="currentColor"
            :nudge="nudge && canRoll"
            @roll="doRoll"
          />
          <div class="dice-meta">
            <span class="dice-hint">
              {{
                canRoll
                  ? '点我掷骰子'
                  : canPick
                    ? '点发光的小飞船'
                    : state.phase === 'done'
                      ? '冒险完成！'
                      : '飞行中…'
              }}
            </span>
            <button
              type="button"
              class="boost-btn"
              :class="{ ready: canBoost, active: currentPlayer?.boost }"
              :disabled="!canBoost"
              @click="activateBoost"
            >
              <Zap :size="16" />
              {{
                currentPlayer?.boost
                  ? '超级推进已开启！'
                  : `超级推进 (${Math.min(currentPlayer?.stars || 0, L.BOOST_COST)}/${L.BOOST_COST}⚡)`
              }}
            </button>
          </div>
        </div>

        <div v-if="canPick && movable.length > 1" class="seg choices">
          <button v-for="i in movable" :key="i" @click="doMove(i)">
            {{ shipIcon(currentPlayer?.ship) }} {{ i + 1 }}
          </button>
        </div>
        <div v-if="state.mode === 'coop'" class="team">
          <strong
            >🛰️ 回家 {{ flown }} / {{ state.players.length * state.players[0].pos.length }} ·
            {{ state.energy || 0 }} ⭐</strong
          >
          <span v-if="currentPlayer?.from != null">
            {{ state.players[currentPlayer.from].name }} 送来助力</span
          >
          <template v-for="(ally, i) in state.players">
            <div
              v-if="canRoll && state.energy && state.turn !== i && ally.pos.some((x) => x !== L.GOAL)"
              class="seg"
            >
              <button v-if="!ally.boost" @click="support(i, 'boost')">送{{ ally.name }}推进 ⭐</button>
              <button v-if="state.level === 2 && !ally.landingShield" @click="support(i, 'shield')">
                送{{ ally.name }}免反弹 🛡
              </button>
            </div>
          </template>
        </div>
        <div class="roster">
          <div
            v-for="(pl, idx) in displayPlayers"
            :key="idx"
            class="roster-item"
            :class="{ active: idx === state.turn && state.phase !== 'done' }"
            :style="{ '--c': PALETTE[pl.color].fill }"
          >
            <span class="dot" />
            <span class="rname">{{ shipIcon(pl.ship) }} {{ pl.name }}</span>
            <span class="rstars"
              >{{ state.players[idx]?.landingShield ? '🛡' : '' }}⚡{{ pl.stars || 0 }}</span
            >
            <span class="rgoal">
              {{ pl.pos.filter((x) => x === L.GOAL).length }}/{{ pl.pos.length }} ⭐
            </span>
          </div>
        </div>

        <button type="button" class="mini-back" @click="backToSetup">换个玩法</button>
      </aside>

      <!-- 胜利庆祝遮罩 -->
      <div v-if="state.phase === 'done' && !animating" class="win-veil">
        <div class="win-card">
          <div class="win-stars">⭐ 🚀 ⭐</div>
          <h2>{{ state.mode === 'coop' ? '太空合作大胜利！' : '到达太空站啦！' }}</h2>
          <div class="rank-list">
            <div v-for="(pi, rank) in state.result?.order || []" :key="pi" class="rank-row">
              <span class="medal">{{
                state.mode === 'coop' ? '🌟' : ['🥇', '🥈', '🥉', '⭐'][rank] || '⭐'
              }}</span>
              <Animal :kind="state.players[pi].avatar" />
              <strong
                >{{ shipIcon(state.players[pi].ship) }} {{ state.players[pi].name }}
                <small v-if="state.mode === 'coop'"
                  >助力 {{ state.players[pi].helps || 0 }} 次</small
                ></strong
              >
            </div>
          </div>
          <div class="win-actions">
            <button v-if="!room || room.host" type="button" class="launch-btn" @click="restartGame">
              <RotateCcw :size="20" /> 再来一局
            </button>
            <button type="button" class="ghost-btn" @click="backToSetup">换个玩法</button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped src="./controls.css"></style>
<style scoped src="./game.css"></style>
