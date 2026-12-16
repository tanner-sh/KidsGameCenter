<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import {
  Rocket,
  Users,
  HeartHandshake,
  Wifi,
  Sparkles,
  Play,
  RotateCcw,
  Plus,
  X,
  Zap,
} from '@lucide/vue'
import { useGame, type PlayProps } from '../../sdk'
import { profile, offline } from '../../core/profile'
import { promptVoice } from '../../sdk/audio'
import { request } from '../../client'
import Animal from '../../Animal.vue'
import Board, { PALETTE, THEME_STYLES, SHIP_META, type PlayerView } from './Board.vue'
import Dice from './Dice.vue'
import * as L from '../../../shared/ludo.mjs'
import {
  diceTick,
  diceLand,
  takeoffSfx,
  hopSfx,
  boostSfx,
  magicSfx,
  highFiveSfx,
  bumpSfx,
  goalSfx,
  winSfx,
  tapSfx,
  voiceCue,
  stopSay,
} from './sfx'

type LudoState = {
  version: number
  size?: number
  rolls?: number
  energy?: number
  round?: { id: string; seconds: number }
  face?: number
  level: number
  mode: 'race' | 'coop'
  theme?: string
  seed: number
  players: {
    color: number
    name: string
    avatar: string
    ship?: string
    ai: number
    pos: number[]
    shield?: boolean[]
    stars?: number
    boost?: boolean
    from?: number
    helps?: number
    landingShield?: boolean
    rank: number
    stuck: number
  }[]
  turn: number
  roll: number
  sixes: number
  phase: 'roll' | 'move' | 'done'
  finished: number
  captures: number
  moves: number
  result: { coop?: boolean; order: number[] } | null
}

type RoomView = {
  roundId?: string
  size: number
  code: string
  host: boolean
  level: number
  mode: 'race' | 'coop'
  theme?: string
  status: 'waiting' | 'playing'
  seq: number
  events: any[]
  members: { index: number; name: string; avatar: string; ship?: string; ai: number; mine: boolean }[]
  mySeats: number[]
  state: LudoState | null
}

const game = useGame()
const props = defineProps<PlayProps>()

const screen = ref<'setup' | 'room' | 'play'>('setup')
const playType = ref<'solo' | 'local' | 'coop' | 'online'>(game.competition ? 'solo' : 'coop')
const level = ref<number>(props.level === 2 ? 2 : 1)
const count = ref<number>(2)
const size = ref(level.value === 1 ? 2 : 4),
  ai = ref(level.value),
  fast = ref(!!game.settings?.fast)
const onlineCoop = ref(!game.competition)
const flown = computed(
  () => state.value?.players.flatMap((p) => p.pos).filter((x) => x === L.GOAL).length || 0,
)
const roomKey = 'ludo-room:' + profile.id
const reconnect = ref(localStorage[roomKey] || '')
const sending = ref(false)
let epoch = 0,
  session = 0
function cancelAnimation() {
  epoch++
  clearTimers()
  rolling.value = animating.value = false
  bumping.value = boosting.value = null
  toast.value = ''
}
function chooseLevel(n: number) {
  level.value = n
  size.value = n === 1 ? 2 : 4
  ai.value = n
}
function relay() {
  playType.value = 'coop'
  chooseLevel(1)
  size.value = 1
  count.value = 2
}
const myShip = ref<string>('rocket')
const theme = ref<string>('cosmos')
const joinCode = ref('')
const err = ref('')

// 存档恢复
const saves = ref<Record<number, LudoState | null>>({})
const savedState = computed(() => saves.value[level.value])
const archived = ref<Record<number, LudoState | null>>({})
async function loadSaves() {
  const [a, b] = await Promise.all(
    [1, 2].map(async (n) => {
      const store = game.storageForLevel(n)
      const old = await store.load<LudoState>('archive')
      if (old && L.valid(old)) archived.value[n] = old
      return store.load<LudoState>('progress')
    }),
  )
  const active = [a, b].filter((s): s is LudoState => !!s && L.valid(s) && s.phase !== 'done')
  const updates: { level: number; name: string; data: LudoState | null }[] = []
  for (const [i, s] of [a, b].entries()) {
    const n = i + 1
    const proper = s?.level === n && active.includes(s) ? s : active.find((x) => x.level === n) || null
    saves.value[n] = proper
    if (proper !== s && (!s || active.includes(s)))
      updates.push({ level: n, name: 'progress', data: proper })
    const other = active.find((x) => x.level === n && x !== proper)
    if (other && JSON.stringify(other) !== JSON.stringify(proper)) {
      if (archived.value[n] && JSON.stringify(archived.value[n]) !== JSON.stringify(other)) {
        err.value = '发现多个旧进度，已保留原档'
        return
      }
      updates.push({ level: n, name: 'archive', data: other })
      archived.value[n] = other
    }
  }
  await game.storage.migrateSlots(updates)
}
let localSlot = 'progress'

// 对局状态
const state = ref<LudoState | null>(null)
const displayPlayers = ref<PlayerView[]>([])
const diceFace = ref(6)
const rolling = ref(false)
const animating = ref(false)
const nudge = ref(false)
const banner = ref('点骰子，出发去太空站！')
const toast = ref('')
const bumping = ref<string | null>(null)
const boosting = ref<string | null>(null)
const achievedWin = ref(false)

// 联机房间状态
const room = ref<RoomView | null>(null)
let lastSeq = 0
let roomPoll: (() => void) | undefined
let aiTimer: (() => void) | undefined
let autoMoveTimer: (() => void) | undefined
let idleTimer: (() => void) | undefined
let toastTimer: (() => void) | undefined
let alive = true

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

function shipIcon(id?: string) {
  return SHIP_META.find((s) => s.id === id)?.icon || '🚀'
}

function showToast(text: string, ms = 1700) {
  toastTimer?.()
  toast.value = text
  toastTimer = game.clock.delay(() => {
    toast.value = ''
  }, ms)
}

function clearTimers() {
  aiTimer?.()
  aiTimer = undefined
  autoMoveTimer?.()
  autoMoveTimer = undefined
  idleTimer?.()
  idleTimer = undefined
  nudge.value = false
}

function wait(ms: number) {
  if (game.calm) ms = 25
  else if (game.settings?.fast || (fast.value && state.value?.players.some((p) => p.ai))) ms *= 0.35
  return new Promise<void>((resolve) => {
    game.clock.delay(() => resolve(), ms)
  })
}

function syncDisplay(s: LudoState) {
  displayPlayers.value = s.players.map((p) => ({
    ...p,
    pos: [...p.pos],
    shield: [...(p.shield || p.pos.map(() => false))],
  }))
}

function persist() {
  if (room.value || !state.value) return
  const s = state.value
  const copy =
    s.phase === 'done'
      ? null
      : {
          ...L.clone(s),
          round: { id: game.round.id, seconds: game.round.seconds },
          face: s.roll || diceFace.value,
        }
  const local = localSlot === 'archive' ? archived : saves
  local.value[s.level] = copy
  void game.storageForLevel(s.level).save(localSlot, copy)
}
const sizeName = (n: number) => (n === 1 ? '快局' : n === 2 ? '欢乐局' : '经典局')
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
  const marker = 'ludo-win:' + profile.id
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

// 逐步播放动画事件，配合自然木琴/风铃音效与奇遇气泡
async function playEvents(prev: LudoState | null, next: LudoState, events: any[]) {
  const token = ++epoch
  state.value = next
  for (const e of events) {
    if (e.t === 'takeoff') game.achievements.emit('星际起航')
    if (e.t === 'fly') game.achievements.emit('虫洞跃迁')
  }
  const rolled = events.find((e) => e.t === 'roll')
  if (rolled) diceFace.value = rolled.n
  persist()
  if (next.phase === 'done') void handleDone(next)
  animating.value = true
  clearTimers()
  if (prev) syncDisplay(prev)
  else syncDisplay(next)

  for (const ev of events) {
    if (!alive || game.signal.aborted) return
    if (ev.t === 'support' || ev.t === 'linked') {
      magicSfx()
      showToast(
        ev.t === 'linked'
          ? '⭐ 能量点亮，可以送给伙伴了！'
          : next.players[ev.p].name + ' 送出' + (ev.kind === 'shield' ? '护盾' : '推进星'),
      )
      await wait(320)
      if (epoch !== token || !alive) return
    } else if (ev.t === 'boostReady') {
      magicSfx()
      showToast('⚡ 超级推进已开启！必出 4–6 点！')
      banner.value = '超级推进就绪，点骰子起飞！'
      await wait(320)
      if (epoch !== token || !alive) return
    } else if (ev.t === 'roll') {
      rolling.value = true
      for (let i = 0; i < 6; i++) {
        diceFace.value = 1 + ((i + ev.n) % 6)
        diceTick(i)
        await wait(65)
        if (epoch !== token || !alive) return
      }
      rolling.value = false
      diceFace.value = ev.n
      diceLand(ev.n)
      const who = next.players[ev.p]?.name || ''
      banner.value = ev.super ? `⚡ ${who} 超级掷出了 ${ev.n}！` : `${who} 掷出了 ${ev.n}！`
      if (!prev?.players[ev.p].ai && !game.calm) promptVoice(ev.n + '点')
      await wait(240)
      if (epoch !== token || !alive) return
    } else if (ev.t === 'takeoff') {
      takeoffSfx()
      if (displayPlayers.value[ev.p]) displayPlayers.value[ev.p].pos[ev.i] = 0
      banner.value = '小飞船发射起飞，获得 +1 ⚡！'
      await wait(320)
      if (epoch !== token || !alive) return
    } else if (ev.t === 'step') {
      const cur = displayPlayers.value[ev.p]
      if (cur) {
        const steps = ev.bounce ? L.GOAL - ev.from + (L.GOAL - ev.to) : Math.abs(ev.to - ev.from)
        let pos = ev.from
        let dir = 1
        for (let k = 0; k < steps; k++) {
          pos += dir
          if (pos > L.GOAL) {
            pos = L.GOAL - 1
            dir = -1
          }
          cur.pos[ev.i] = pos
          hopSfx(k)
          await wait(160)
          if (epoch !== token || !alive) return
        }
        cur.pos[ev.i] = ev.to
      }
    } else if (ev.t === 'jump') {
      boostSfx()
      boosting.value = `${ev.p}-${ev.i}`
      if (displayPlayers.value[ev.p]) displayPlayers.value[ev.p].pos[ev.i] = ev.to
      showToast('✨ 同色星际加速，向前跳 4 格！')
      banner.value = '同色星际加速！'
      await wait(380)
      if (epoch !== token || !alive) return
      boosting.value = null
    } else if (ev.t === 'fly') {
      boostSfx()
      voiceCue('combo')
      boosting.value = `${ev.p}-${ev.i}`
      if (displayPlayers.value[ev.p]) displayPlayers.value[ev.p].pos[ev.i] = ev.to
      showToast('🌀 虫洞大飞跃！咻——')
      banner.value = '穿过太空虫洞啦！'
      await wait(460)
      if (epoch !== token || !alive) return
      boosting.value = null
    } else if (ev.t === 'star') {
      magicSfx()
      showToast('⚡ 收集到能量星 +1！', 1300)
      await wait(280)
      if (epoch !== token || !alive) return
    } else if (ev.t === 'mystery') {
      magicSfx()
      voiceCue('gold')
      boosting.value = `${ev.p}-${ev.i}`
      if (ev.kind === 'rocket') {
        showToast('🚀 太空奇遇：火箭喷射 +3 格！')
        if (displayPlayers.value[ev.p]) displayPlayers.value[ev.p].pos[ev.i] = ev.to
      } else if (ev.kind === 'shield') {
        showToast('🛡️ 太空奇遇：获得能量泡泡护盾！')
        const cur = displayPlayers.value[ev.p]
        if (cur?.shield) cur.shield[ev.i] = true
      } else if (ev.kind === 'stars') {
        showToast('🌟 幸运星雨：+2 ⚡ 再掷一次！')
      } else {
        showToast('🛸 UFO 顺风车：瞬间前移 +5 格！')
        if (displayPlayers.value[ev.p]) displayPlayers.value[ev.p].pos[ev.i] = ev.to
      }
      await wait(520)
      if (epoch !== token || !alive) return
      boosting.value = null
    } else if (ev.t === 'highfive') {
      highFiveSfx()
      voiceCue('great')
      boosting.value = `${ev.p}-${ev.i}`
      showToast('🤝 亲子太空击掌！双方 +1 ⚡ 且前进 +2 格！')
      if (displayPlayers.value[ev.p]) displayPlayers.value[ev.p].pos[ev.i] = ev.to
      await wait(480)
      if (epoch !== token || !alive) return
      boosting.value = null
    } else if (ev.t === 'shieldBlock') {
      magicSfx()
      showToast('🛡️ 能量护盾挡住了碰碰船！')
      await wait(420)
      if (epoch !== token || !alive) return
    } else if (ev.t === 'capture') {
      bumpSfx()
      bumping.value = `${ev.victim}-${ev.k}`
      showToast('💫 哎呀碰碰船，飞回停机坪啦！')
      await wait(340)
      if (epoch !== token || !alive) return
      if (displayPlayers.value[ev.victim]) displayPlayers.value[ev.victim].pos[ev.k] = L.HANGAR
      await wait(240)
      if (epoch !== token || !alive) return
      bumping.value = null
    } else if (ev.t === 'bounced') {
      bumpSfx()
      bumping.value = `${ev.p}-${ev.i}`
      showToast('🛡️ 遇到双飞船护盾，弹回停机坪啦！')
      await wait(360)
      if (epoch !== token || !alive) return
      if (displayPlayers.value[ev.p]) displayPlayers.value[ev.p].pos[ev.i] = L.HANGAR
      bumping.value = null
    } else if (ev.t === 'goal') {
      goalSfx()
      voiceCue('great')
      showToast('🎉 一架小飞船回到太空站啦！')
      await wait(460)
      if (epoch !== token || !alive) return
    } else if (ev.t === 'pass') {
      banner.value = '没有能飞的船，换下一位！'
      await wait(360)
      if (epoch !== token || !alive) return
    } else if (ev.t === 'triple') {
      banner.value = '连掷三个 6，休息一回合！'
      await wait(440)
      if (epoch !== token || !alive) return
    } else if (ev.t === 'again') {
      voiceCue('again')
      banner.value = '奖励再掷一次！'
      await wait(240)
      if (epoch !== token || !alive) return
    }
  }

  syncDisplay(next)
  animating.value = false

  if (next.phase === 'done') return

  updateTurnPrompt()
  scheduleTurnHelpers()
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
      fast.value || game.settings?.fast ? 120 : s.phase === 'roll' ? 660 : 500,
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
  session++
  localSlot = 'progress'
  game.round.start()
  promptVoice('点骰子，出发吧')
  tapSfx()
  err.value = ''
  room.value = null
  achievedWin.value = false
  const isCoop = playType.value === 'coop'
  const isSolo = playType.value === 'solo'
  const players = [{ name: profile.name, avatar: profile.avatar, ship: myShip.value, ai: 0 }]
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
  session++
  tapSfx()
  room.value = null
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
  session++
  sending.value = false
  cancelAnimation()
  game.round.stop()
  tapSfx()
  clearTimers()
  toastTimer?.()
  toast.value = ''
  stopSay()
  if (room.value) {
    const code = room.value.code
    reconnect.value = localStorage[roomKey] = ''
    room.value = null
    stopRoomSync()
    void request('ludo', { action: 'leave', code }).catch(() => {})
  }
  state.value = null
  screen.value = 'setup'
}

// ---------- 在线联机房间 ----------
function applyRoom(next: RoomView) {
  if (!alive || next.seq <= lastSeq || (room.value && next.code !== room.value.code)) return
  const fresh = room.value?.roundId !== next.roundId
  const replay =
    !fresh && next.seq === lastSeq + 1 && next.events?.length && state.value && !animating.value
  room.value = next
  reconnect.value = localStorage[roomKey] = next.code
  lastSeq = next.seq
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
  if (replay) {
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
let fetching = false
async function fetchRoom() {
  if (!room.value || fetching || props.paused || !alive) return
  fetching = true
  const id = session
  try {
    const r = (await request('ludo', { action: 'state', code: room.value.code })) as RoomView
    if (id !== session) return
    err.value = ''
    applyRoom(r)
  } catch (e: any) {
    if (id !== session || !alive) return
    if (e.status === 404 || e.status === 403) {
      backToSetup()
      err.value = e.message
    } else err.value = '正在找回棋盘…'
  } finally {
    fetching = false
  }
}
function startRoomSync() {
  stopRoomSync()
  roomPoll = game.clock.every(() => {
    void fetchRoom()
  }, 2500)
}

function stopRoomSync() {
  roomPoll?.()
  roomPoll = undefined
}

async function createRoom() {
  tapSfx()
  err.value = ''
  if (sending.value || props.paused) return
  const id = session
  sending.value = true
  try {
    const r = (await request('ludo', {
      action: 'create',
      name: profile.name,
      avatar: profile.avatar,
      ship: myShip.value,
      theme: theme.value,
      level: level.value,
      size: size.value,
      mode: onlineCoop.value || !game.competition ? 'coop' : 'race',
    })) as RoomView
    if (id !== session || !alive) return
    lastSeq = 0
    applyRoom(r)
    startRoomSync()
  } catch (e: any) {
    err.value = e.message || '创建房间失败'
  } finally {
    if (id === session) sending.value = false
  }
}

async function joinRoom() {
  tapSfx()
  err.value = ''
  const code = joinCode.value.replace(/\D/g, '').slice(0, 4)
  if (code.length !== 4) {
    err.value = '请输入 4 位数字房间号'
    return
  }
  if (sending.value || props.paused) return
  const id = session
  sending.value = true
  try {
    const r = (await request('ludo', {
      action: 'join',
      code,
      name: profile.name,
      avatar: profile.avatar,
      ship: myShip.value,
    })) as RoomView
    if (id !== session || !alive) return
    lastSeq = 0
    applyRoom(r)
    startRoomSync()
  } catch (e: any) {
    if (e.status === 404 || e.status === 403 || e.message?.includes('已经开始'))
      reconnect.value = localStorage[roomKey] = ''
    err.value = e.message || '加入房间失败'
  } finally {
    if (id === session) sending.value = false
  }
}

async function roomAction(action: string, extra: Record<string, unknown> = {}) {
  if (!room.value) return
  tapSfx()
  err.value = ''
  if (sending.value || props.paused) return
  const id = session
  sending.value = true
  try {
    const r = (await request('ludo', {
      action,
      code: room.value.code,
      seq: room.value.seq,
      roundId: room.value.roundId,
      ...extra,
    })) as RoomView
    if (id === session && alive) applyRoom(r)
  } catch (e: any) {
    if (id === session) {
      err.value = e.status ? e.message : '正在找回棋盘…'
      if (!e.status) void fetchRoom()
    }
  } finally {
    if (id === session && alive) {
      sending.value = false
      if (!animating.value) scheduleTurnHelpers()
    }
  }
}

function onKey(e: KeyboardEvent) {
  if (
    e.repeat ||
    e.defaultPrevented ||
    props.paused ||
    !game.active ||
    (e.target as HTMLElement)?.closest('button,input,select')
  )
    return
  if (screen.value === 'play' && (e.code === 'Space' || e.code === 'Enter') && canRoll.value) {
    e.preventDefault()
    void doRoll()
  }
}
function onWs(e: Event) {
  const detail = (e as CustomEvent<string>).detail
  if (room.value && detail === 'ludo:' + room.value.code) void fetchRoom()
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
  window.addEventListener('keydown', onKey, { signal: game.signal })
  window.addEventListener('forest-ws', onWs, { signal: game.signal })
  game.own(() => {
    alive = false
    clearTimers()
    toastTimer?.()
    stopRoomSync()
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
    <!-- 1. 出发大厅 -->
    <section v-if="screen === 'setup'" class="setup-shell">
      <div class="setup-options">
        <div class="hero">
          <span class="badge-pill"><Sparkles :size="16" /> 太空飞行棋 · 奇遇版</span>
          <h1>小飞船大冒险</h1>
        </div>

        <button
          v-if="savedState && (game.competition || savedState.mode === 'coop')"
          type="button"
          class="resume-card"
          @click="resumeSaved()"
        >
          <Play :size="22" />
          <span>继续上次的太空冒险 · {{ sizeName(savedState.players[0].pos.length) }}</span>
        </button>

        <button
          v-if="archived[level] && (game.competition || archived[level]?.mode === 'coop')"
          class="resume-card"
          @click="resumeSaved(archived[level])"
        >
          查看旧档备份
        </button>
        <button
          v-if="reconnect && !offline"
          class="resume-card"
          @click="
            () => {
              joinCode = reconnect
              joinRoom()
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
            :disabled="offline"
            @click="playType = 'online'"
          >
            <Wifi :size="24" />
            <strong>联机房间</strong>
            <small>{{ offline ? '联网后可用' : '两台设备同玩' }}</small>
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
        <button type="button" class="launch-btn" @click="createRoom">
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
          <button type="button" class="join-btn" @click="joinRoom">加入</button>
        </div>
      </div>

      <button v-else type="button" class="launch-btn" @click="startLocal">
        <Rocket :size="24" /> 发射出发！
      </button>

      <p v-if="err" class="err-msg">{{ err }}</p>
    </section>

    <!-- 2. 联机等候室 -->
    <section v-else-if="screen === 'room' && room" class="setup-shell">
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
            @click="roomAction('removeSeat', { index: m.index })"
          >
            <X :size="18" />
          </button>
        </div>
        <button
          v-if="room.host && room.members.length < 4"
          type="button"
          class="add-ai-btn"
          @click="roomAction('addAi')"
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
            @click="roomAction('config', { mode: 'race' })"
          >
            竞速比赛
          </button>
          <button
            type="button"
            :aria-pressed="room.mode === 'coop'"
            @click="roomAction('config', { mode: 'coop' })"
          >
            亲子合作
          </button>
        </div>
        <div class="seg">
          <button
            type="button"
            :aria-pressed="room.level === 1"
            @click="roomAction('config', { level: 1 })"
          >
            小星星
          </button>
          <button
            type="button"
            :aria-pressed="room.level === 2"
            @click="roomAction('config', { level: 2 })"
          >
            大机长
          </button>
        </div>
      </div>

      <div v-if="room.host" class="seg">
        <button
          v-for="n in [1, 2, 4]"
          :aria-pressed="room.size === n"
          @click="roomAction('config', { size: n })"
        >
          {{ sizeName(n) }} · {{ n }} 架
        </button>
      </div>
      <div class="room-actions">
        <button type="button" class="ghost-btn" @click="backToSetup">退出房间</button>
        <button v-if="room.host" type="button" class="launch-btn" @click="roomAction('start')">
          <Rocket :size="22" /> 开始发射！
        </button>
        <div v-else class="wait-pill">等待房主发射…</div>
      </div>
      <p v-if="err" class="err-msg">{{ err }}</p>
    </section>

    <!-- 3. 太空棋盘对局 -->
    <section v-else-if="screen === 'play' && state" class="play-shell">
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

<style scoped>
.ludo-root {
  width: 100%;
  height: 100%;
  color: #f4f7ff;
  background: radial-gradient(circle at 20% 15%, #1d2b66 0%, #0b1026 60%, #070a1a 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  box-sizing: border-box;
  overflow: auto;
}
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
.seg {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
  padding: 4px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.08);
}
.seg button {
  min-height: 40px;
  padding: 0 12px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: #d0dcff;
  font-weight: 700;
  font-size: 0.88rem;
  cursor: pointer;
}
.seg button[aria-pressed='true'] {
  background: #45c7ff;
  color: #09122e;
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
.launch-btn {
  width: 100%;
  min-height: 56px;
  padding: 0 24px;
  border: 0;
  border-radius: 20px;
  background: linear-gradient(135deg, #ffd147, #ff8f3f);
  color: #1f1400;
  font-size: 1.18rem;
  font-weight: 900;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  cursor: pointer;
  box-shadow: 0 10px 24px rgba(255, 165, 59, 0.35);
}
.ghost-btn {
  min-height: 50px;
  padding: 0 20px;
  border: 2px solid rgba(255, 255, 255, 0.24);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.08);
  color: #f4f7ff;
  font-size: 1rem;
  font-weight: 700;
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

/* 对局界面 */
.play-shell {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 18px;
}
.board-wrap {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  min-height: 0;
}
.deck {
  width: min(312px, 35vw);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 15px;
  border-radius: 26px;
  background: rgba(18, 27, 64, 0.86);
  border: 2px solid rgba(130, 165, 255, 0.25);
}
.turn-card {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.08);
  border-left: 6px solid var(--accent, #ffd147);
}
.turn-card :deep(svg) {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
}
.turn-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.turn-text strong {
  font-size: 1.02rem;
}
.turn-text span {
  font-size: 0.86rem;
  color: #d6e2ff;
}
.code-tag {
  padding: 4px 8px;
  border-radius: 10px;
  background: rgba(255, 209, 71, 0.2);
  color: #ffd147;
  font-weight: 800;
  font-size: 0.82rem;
}
.dice-zone {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
}
.dice-meta {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.dice-hint {
  font-size: 0.96rem;
  font-weight: 800;
  color: #ffe066;
}
.boost-btn {
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 14px;
  border: 2px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: #b7c6f0;
  font-size: 0.88rem;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: not-allowed;
}
.boost-btn.ready {
  border-color: #ffe066;
  background: linear-gradient(135deg, #7c5cff, #45c7ff);
  color: #ffffff;
  cursor: pointer;
  box-shadow: 0 6px 16px rgba(124, 92, 255, 0.45);
  animation: pulseBtn 1.2s ease-in-out infinite;
}
.boost-btn.active {
  border-color: #56e39f;
  background: rgba(86, 227, 159, 0.22);
  color: #d8ffec;
}
@keyframes pulseBtn {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.03);
  }
}
.roster {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.roster-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
  border: 2px solid transparent;
  font-size: 0.88rem;
}
.roster-item.active {
  border-color: var(--c);
  background: rgba(255, 255, 255, 0.12);
}
.dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--c);
  flex-shrink: 0;
}
.rname {
  flex: 1;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rstars {
  font-weight: 800;
  color: #9ce5ff;
}
.rgoal {
  font-weight: 800;
  color: #ffd147;
}
.mini-back {
  width: 100%;
  min-height: 42px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 14px;
  background: transparent;
  color: #c8d6ff;
  font-weight: 700;
  cursor: pointer;
}

@media (max-aspect-ratio: 1/1) {
  .play-shell {
    flex-direction: column;
    gap: 10px;
  }
  .deck {
    width: min(560px, 100%);
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: space-between;
    padding: 12px 14px;
    gap: 10px;
  }
  .turn-card {
    flex: 1 1 200px;
  }
  .dice-zone {
    flex-direction: row;
    width: auto;
    flex: 1 1 240px;
    gap: 12px;
  }
  .roster {
    flex-direction: row;
    flex-wrap: wrap;
  }
  .roster-item {
    flex: 1 1 125px;
  }
  .mini-back {
    width: auto;
    padding: 0 14px;
  }
}

.win-veil {
  position: absolute;
  inset: 0;
  background: rgba(5, 8, 22, 0.78);
  display: grid;
  place-items: center;
  padding: 16px;
  z-index: 10;
}
.win-card {
  width: min(440px, 100%);
  padding: 24px;
  border-radius: 28px;
  background: linear-gradient(160deg, #1f2f70, #121a42);
  border: 3px solid #ffd147;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.win-stars {
  font-size: 2rem;
}
.win-card h2 {
  margin: 0;
  color: #ffe066;
}
.rank-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rank-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.08);
}
.rank-row :deep(svg) {
  width: 40px;
  height: 40px;
}
.medal {
  font-size: 1.5rem;
}
.win-actions {
  display: flex;
  gap: 10px;
}
.win-actions .launch-btn {
  flex: 1;
}

.ludo-root {
  align-items: safe center;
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
.setup-shell *,
.ludo-root,
.deck,
.deck *,
.win-veil,
.win-veil * {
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
.seg,
.pick-row,
.config-row {
  flex-wrap: wrap;
  max-width: 100%;
  justify-content: center;
}
.seg button,
.mini-back,
.boost-btn,
.ghost-btn {
  min-height: 48px;
  min-width: 48px;
}
.seg button:disabled {
  opacity: 0.65;
}
.team {
  font-size: 14px;
  text-align: center;
  color: #ffe683;
}
.team .seg {
  margin-top: 4px;
}
.deck {
  max-height: 100%;
  overflow: auto;
  flex-shrink: 0;
}
.deck > * {
  flex-shrink: 0;
}
.win-veil {
  overflow: auto;
  align-items: safe center;
}
.calm :deep(*) {
  animation: none !important;
  transition: none !important;
}
@media (max-aspect-ratio: 1/1) {
  .deck {
    max-height: 49%;
    padding: 8px;
    gap: 6px;
  }
  .board-wrap {
    width: 100%;
  }
  .deck .dice-zone {
    justify-content: center;
  }
  .team {
    width: 100%;
  }
}
@media (max-height: 540px) {
  .deck {
    gap: 5px;
    padding: 6px;
  }
  .dice-zone {
    flex-direction: row;
    justify-content: center;
  }
  .turn-card {
    padding: 5px;
  }
  .roster {
    display: none;
  }
  .setup-shell {
    gap: 6px;
  }
  .setup-shell > .launch-btn {
    box-shadow: 0 0 0 8px #15234a;
  }
}
</style>
