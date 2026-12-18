<script setup lang="ts">
import {
  computed,
  ref,
  watch,
  watchEffect,
  provide,
  onMounted,
  onUnmounted,
  defineAsyncComponent,
} from 'vue'
import {
  Speech,
  MessageCircleOff,
  LockKeyhole,
  Volume2,
  VolumeX,
  Timer,
  House,
  Pause,
  Play,
  RotateCcw,
} from '@lucide/vue'
import { createPad, padKey } from './sdk/gamepad'
import GameHost from './runtime/GameHost.vue'

import Animal from './Animal.vue'
import GameCard from './GameCard.vue'
import type { Launch } from './sdk'
const OrchardMenu = defineAsyncComponent(() => import('./OrchardMenu.vue'))

import { silence, sound, note, speak, voice, toggleVoice } from './sdk/audio'
import { compatible, games, setting, type Game } from './core/registry'
import { sync, save, resetRound, grantedDays } from './core/sync'
import {
  profile as p,
  day,
  totals,
  allowed,
  gameLimit,
  difficulty,
  mode,
  offline,
  playing,
  opened,
  stars,
  badges,
  shop,
  message,
} from './core/profile'
import { request, enterParent } from './client'
import { ready, downloaded, autoDownload, prefetch } from './offline'
import { buildVersion, checkNow, label, lobbyHint, scene } from './updates/client'
import { blocked } from './updates/barrier'
const rewards = ref(false)
async function switchPlayer() {
  await sync()
  await sync('list')
}
async function manage() {
  await sync()
  await enterParent()
}
async function buy(item: string) {
  try {
    await request('buy', { id: p.id, item })
    await sync()
    alert('兑换成功，请找家长领取')
  } catch (e: any) {
    alert(e.message)
  }
}
import { limits, tick } from './rules'

const current = ref<Game>(),
  paused = ref(false),
  launch = ref<Launch>({ mode: '', gesture: false }),
  round = ref(0)
const visibleGames = computed(() => games.filter((g) => allowed(g.id)))
const selections = ref<Record<string, string>>({})
const competition = (g: Game) => setting(g, p.options[g.id], 'competition')
function selectedMode(g: Game) {
  const modes = g.lobby.modes
  return (
    modes?.find((m) => m.id === selections.value[g.id] && (!m.competitive || competition(g))) ??
    modes?.[0]
  )
}
watch(
  () => current.value && selectedMode(current.value)?.id,
  (id) => {
    if (current.value && (id ?? '') !== launch.value.mode) home()
  },
)
// 档案在每次同步时都会刷新，只在允许下载的游戏集合变化时启动任务。
watch(
  () =>
    ready.value && grantedDays.value && autoDownload.value && !offline.value
      ? games
          .filter((g) => g.offline && allowed(g.id))
          .map((g) => g.id)
          .join(',')
      : '',
  (ids, _, cleanup) => {
    if (!ids) return
    const abort = new AbortController()
    const timer = setTimeout(() => void prefetch(ids.split(','), abort.signal), 500)
    cleanup(() => {
      clearTimeout(timer)
      abort.abort()
    })
  },
  { immediate: true },
)
const clock = ref(Date.now()),
  today = computed(() => day(new Date(clock.value)))
const status = computed(() => limits(p, totals(today.value), clock.value, today.value))
const remaining = computed(() =>
  Math.min(status.value.left, current.value ? gameLimit(current.value.id, today.value) : Infinity),
)
watch(remaining, (n) => {
  if (n <= 0 && current.value && !status.value.reason) {
    home()
    message.value = '今天的游戏时间用完啦'
  }
})
watch(resetRound, () => round.value++)
const locked = computed(() => !!status.value.reason)
const loaded = ref(false)
watchEffect(
  () => {
    scene.value = current.value ? 'game' : locked.value || rewards.value ? 'busy' : 'home'
  },
  { flush: 'sync' },
)
const active = computed(
  () => loaded.value && current.value && !paused.value && !rewards.value && !locked.value,
)
const error = ref(false)
function failed() {
  error.value = true
  loaded.value = false
}
watch(
  () => current.value && difficulty(current.value.id),
  () => {
    loaded.value = false
    error.value = false
  },
)
watch(round, () => {
  loaded.value = false
  error.value = false
})
const pad = createPad(
  () => {
    if (locked.value || rewards.value || document.hidden) return 'off'
    if (!current.value)
      return visibleGames.value.some((g) => g.input.includes('gamepad')) ? 'lobby' : 'off'
    if (!current.value.input.includes('gamepad') || !loaded.value) return 'off'
    return paused.value ? 'menu' : 'game'
  },
  () => {
    if (current.value?.input.includes('gamepad')) paused.value = true
  },
)
provide(padKey, pad)
const confirmRestart = ref(false)
watch(paused, () => {
  pad.reset()
  confirmRestart.value = false
})
watch(
  [paused, confirmRestart, () => pad.state.lost, locked],
  () => {
    if (paused.value && pad.state.active && !locked.value)
      document.querySelector<HTMLElement>('.game .veil [data-default]')?.focus()
  },
  { flush: 'post' },
)
function useTouch() {
  pad.touch()
  paused.value = false
}
function restart() {
  if (pad.restart && !confirmRestart.value) {
    confirmRestart.value = true
    return
  }
  pad.restart?.()
  round.value++
  paused.value = false
}
function toggleSound() {
  sound.value = !sound.value
  localStorage.mute = sound.value ? 'no' : 'yes'
  silence()
  note()
}
function openGame(g: Game, air = false) {
  if (blocked() || !allowed(g.id) || (air && !p.camera)) return
  if (
    offline.value &&
    (!g.offline || (ready.value && !downloaded.value.includes(g.id) && !g.input.includes('gesture')))
  ) {
    message.value = '请联网后打开这款游戏'
    return
  }
  if (locked.value) return
  if (gameLimit(g.id) <= 0) {
    message.value = '今天的游戏时间用完啦'
    return
  }
  if (offline.value && ready.value && air && !downloaded.value.includes(g.id)) {
    message.value = '请联网下载手势模型，或选择触屏切切'
    return
  }
  if (!compatible(g)) {
    message.value = '当前设备缺少需要的输入方式'
    return
  }
  if (g.orientation !== 'any' && !matchMedia('(orientation: ' + g.orientation + ')').matches) {
    message.value = g.orientation === 'portrait' ? '请竖屏打开' : '请横屏打开'
    return
  }

  const counts = (p.plays[today.value] ??= {})
  counts[g.id] = (counts[g.id] || 0) + 1
  save()
  loaded.value = false
  launch.value = { mode: selectedMode(g)?.id ?? '', gesture: air }
  current.value = g
  paused.value = false
  error.value = false
  note()
  if (g.lobby.voice && !air) speak(g.lobby.voice)
}
function home() {
  pad.state.lost = false
  current.value = undefined
  paused.value = false
  silence()
  save()
}
watch(
  () => current.value && !allowed(current.value.id),
  (v) => {
    if (v) home()
  },
)
watch(
  () => p.id,
  () => {
    home()
    selections.value = {}
  },
)
watch(locked, (v) => {
  if (v && current.value) paused.value = true
})
watch(active, (playing) => {
  if (!playing) {
    silence()
    save()
  }
})
watch(
  () => current.value?.id,
  (id) => document.body.classList.toggle('playing', !!id),
)
watch(active, (value) => {
  playing.value = value ? current.value!.id : ''
  void sync()
})
watch(current, (g) => (opened.value = g?.id || ''))
onMounted(() => {
  const abort = new AbortController()
  pad.mount(abort.signal)
  window.addEventListener(
    'keydown',
    (e) => {
      if (current.value?.input.includes('gamepad') && e.key === 'Escape' && !e.repeat && !locked.value) {
        if (paused.value && !pad.state.lost) paused.value = false
        else paused.value = true
      }
    },
    { signal: abort.signal },
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        rewards.value = false
        if (current.value) paused.value = true
      } else void sync()
      clock.value = Date.now()
      save()
    },
    { signal: abort.signal },
  )
  window.addEventListener('pagehide', save, { signal: abort.signal })
  const timer = setInterval(() => {
    clock.value = Date.now()
    if (active.value && !document.hidden) {
      const records = (p.usage[today.value] ??= {}),
        id = current.value!.id
      records[id] = (records[id] || 0) + 1
      tick(p, clock.value)
      if (remaining.value === 60 || remaining.value === 300)
        speak(remaining.value === 60 ? 'minute' : 'five')
      save()
    }
  }, 1000)
  onUnmounted(() => {
    clearInterval(timer)
    abort.abort()
    playing.value = opened.value = ''
    document.body.classList.remove('playing')
  })
})
</script>
<template>
  <div v-if="!current" class="lobby" :inert="locked || rewards">
    <OrchardMenu :active="!locked && !rewards" />
    <main>
      <header>
        <button class="player" @click="rewards = true">
          <Animal :kind="p.avatar" wink /><span
            >{{ p.name }} · ⭐ {{ stars }}<small>我的奖励</small></span
          >
        </button>
        <div class="time"><Timer />{{ Math.ceil(remaining / 60) }} 分钟</div>
        <button
          class="circle"
          aria-label="语音"
          title="语音提示"
          :aria-pressed="voice"
          @click="toggleVoice"
        >
          <Speech v-if="voice" /><MessageCircleOff v-else />
        </button>
        <button class="circle" aria-label="声音" @click="toggleSound">
          <Volume2 v-if="sound" /><VolumeX v-else />
        </button>
        <button class="circle" aria-label="家长中心" @click="manage"><LockKeyhole /></button>
      </header>
      <section class="hub">
        <div class="hub-title">
          <h1>森林<span>游乐园</span></h1>
          <span v-if="offline" class="offline-tag">离线游玩</span>
          <small v-else-if="lobbyHint" role="status" class="update-hint">{{ lobbyHint }}</small>
        </div>

        <p
          v-if="visibleGames.some((g) => g.input.includes('gamepad')) && pad.state.status === 'ready'"
          class="pad-note"
        >
          {{ pad.state.active ? '十字键选择 · A 确认' : '按 A 使用手柄' }}
        </p>
        <div class="game-grid" :class="{ paired: visibleGames.length % 2 === 0 }">
          <GameCard
            v-for="g in visibleGames"
            :key="g.id"
            :game="g"
            :mode="selectedMode(g)"
            :camera="p.camera"
            :competition="competition(g)"
            @select="selections[g.id] = $event"
            @launch="openGame(g, $event)"
          />
        </div>

        <p v-if="!visibleGames.length" class="empty-msg">游戏暂未开放</p>
        <button class="notice" v-if="message" @click="message = ''">{{ message }} ×</button>
      </section>
    </main>
  </div>
  <div
    v-else
    class="game"
    :class="{ dark: current.lobby.theme !== 'garden' }"
    :style="{ background: current.bg }"
    @contextmenu.prevent
  >
    <header>
      <button class="circle" aria-label="回到大厅" @click="home"><House /></button>
      <h2>{{ selectedMode(current)?.name || current.name }}</h2>
      <button
        class="circle"
        aria-label="语音"
        title="语音提示"
        :aria-pressed="voice"
        @click="toggleVoice"
      >
        <Speech v-if="voice" /><MessageCircleOff v-else />
      </button>
      <div class="time"><Timer />{{ Math.ceil(remaining / 60) }} 分钟</div>
      <button class="circle" aria-label="声音" @click="toggleSound">
        <Volume2 v-if="sound" /><VolumeX v-else />
      </button>
      <button class="circle" aria-label="暂停" @click="paused = true"><Pause /></button>
    </header>
    <div class="stage" :inert="!active">
      <GameHost
        :game="current"
        :launch="launch"
        @home="home"
        :key="current.id + '-' + round + '-' + difficulty(current.id)"
        :paused="!active"
        :level="difficulty(current.id)"
        @ready="loaded = true"
        @failed="failed"
      />
      <div v-if="!loaded && !error" class="center">正在打开…</div>
      <div v-if="error" class="center">请联网下载游戏后重试</div>
    </div>
    <div v-if="paused && !locked" class="veil">
      <div class="panel mini">
        <Animal kind="bear" />
        <template v-if="pad.state.lost">
          <h2>手柄断开了</h2>
          <p>重新连接手柄后，按 A 绑定</p>
          <button class="primary" @click="useTouch">用触屏继续</button>
          <button class="secondary" @click="home">回到大厅</button>
        </template>
        <template v-else-if="confirmRestart">
          <h2>放弃这局重新开始？</h2>
          <button data-pad data-default data-back class="secondary" @click="confirmRestart = false">
            取消
          </button>
          <button data-pad class="primary" @click="restart">放弃并重开</button>
        </template>
        <template v-else>
          <h2>休息一下</h2>
          <small v-if="lobbyHint">回到大厅后自动更新</small>
          <div class="actions">
            <button data-pad class="circle" aria-label="回到大厅" @click="home"><House /></button>
            <button data-pad data-default data-back class="primary" @click="paused = false">
              <Play />继续玩
            </button>
            <button data-pad class="circle" aria-label="重新开始" @click="restart"><RotateCcw /></button>
          </div>
        </template>
      </div>
    </div>
  </div>
  <div v-if="locked" class="veil">
    <div class="panel mini">
      <Animal kind="bunny" />
      <h2>小眼睛要休息啦</h2>
      <p>{{ status.reason }}</p>
      <button v-if="mode === 'shared'" @click="switchPlayer">切换玩家</button>
      <button class="primary" @click="manage()"><LockKeyhole />家长中心</button>
    </div>
  </div>
  <div class="veil" v-if="rewards">
    <div class="panel mini">
      <h2>{{ p.name }} · ⭐ {{ stars }}</h2>
      <p>今天玩了 {{ Math.floor(totals() / 60) }} 分钟</p>
      <div
        v-for="g in games.filter((x) => p.usage[day()]?.[x.id] || p.others[day()]?.[x.id])"
        :key="g.id"
      >
        {{ g.name }} ·
        {{ Math.ceil(((p.usage[day()]?.[g.id] || 0) + (p.others[day()]?.[g.id] || 0)) / 60) }} 分钟
      </div>
      <p>{{ badges.join(' · ') || '在游戏中完成挑战就能获得徽章哦' }}</p>
      <button
        class="secondary"
        v-for="i in shop"
        :key="i.id"
        :disabled="stars < i.cost || offline"
        @click="buy(i.id)"
      >
        {{ i.name }} · {{ i.cost }} ⭐ 兑换
      </button>
      <button v-if="mode === 'shared'" class="secondary" @click="switchPlayer">切换玩家</button>
      <small>版本 {{ buildVersion }} · {{ label }}</small>
      <button class="secondary" @click="checkNow()">检查更新</button>
      <button class="primary" @click="rewards = false">回到大厅</button>
    </div>
  </div>
</template>
<style scoped>
.update-hint {
  font-size: clamp(12px, 1.6vmin, 16px);
  color: #175344;
  padding: 5px 10px;
  border-radius: 20px;
  background: #fffde7;
}
.lobby {
  background: linear-gradient(#67d5fb, #dffff5 63%, #acef8a);
  overflow-x: hidden;
  overflow-y: auto;
}
main {
  pointer-events: none;
  position: relative;
  min-height: 100dvh;
  padding: max(12px, env(safe-area-inset-top)) 0;
  display: flex;
  flex-direction: column;
  width: 94%;
}
button,
.time {
  pointer-events: auto;
}
.player {
  display: flex;
  align-items: center;
  justify-content: center;
}
.player {
  background: #fffff1;
  border-radius: 50px;
  padding: 3px 17px 3px 5px;
  gap: 7px;
  margin-right: auto;
  box-shadow: 0 4px #20646022;
  font-size: clamp(12px, 2vmin, 17px);
  max-width: 40%;
}
.player span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.player svg {
  width: clamp(34px, 7vmin, 58px);
  flex: none;
}
small {
  display: block;
  font-size: 0.78em;
}
.hub {
  margin: auto;
  width: min(980px, 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: clamp(14px, 2.8vmin, 26px);
  padding: 6px 0 clamp(14px, 4vh, 36px);
}
.hub-title {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  flex-wrap: wrap;
}
h1 {
  font-size: clamp(32px, 6.4vmin, 64px);
  line-height: 1.15;
  color: #07694f;
  filter: drop-shadow(0 4px #114c4233);
  -webkit-text-stroke: 0.08em white;
  text-shadow: none;
  letter-spacing: 0.04em;
  font-weight: 1000;
  margin: 0;
}
h1 span {
  color: #ff622c;
}
.offline-tag {
  padding: 6px 14px;
  border-radius: 999px;
  background: #fffde5ee;
  color: #144e3d;
  font-weight: 800;
  font-size: 0.9rem;
  box-shadow: 0 3px #114c4222;
}
.game-grid {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
  gap: clamp(14px, 2.8vmin, 26px);
  align-items: stretch;
}
@media (min-width: 670px) {
  .game-grid.paired {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.empty-msg {
  color: #144e3d;
  background: #fffde5df;
  padding: 0.55em 1.2em;
  border-radius: 22px;
  font-weight: 700;
}
@media (max-height: 560px) {
  .hub {
    gap: 10px;
    padding-bottom: 10px;
  }
  .player svg {
    width: 32px;
  }
  .circle,
  .time {
    height: 38px;
    min-width: 38px;
  }
}
@media (max-width: 420px) {
  .time {
    font-size: 11px;
    padding: 0 7px;
  }
  .time svg {
    display: none;
  }
  .player {
    padding-right: 8px;
  }
  .game h2 {
    font-size: 13px;
  }
}
</style>
