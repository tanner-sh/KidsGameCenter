<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import {
  Hand,
  Pointer,
  Speech,
  MessageCircleOff,
  Leaf,
  Trophy,
  LockKeyhole,
  Volume2,
  VolumeX,
  Timer,
  House,
  Pause,
  Play,
  RotateCcw,
  Rocket,
  Sparkles,
} from '@lucide/vue'
import GameHost from './runtime/GameHost.vue'

import Animal from './Animal.vue'
import OrchardMenu from './OrchardMenu.vue'

import { silence, sound, note, speak, voice, toggleVoice } from './sdk/audio'
import { compatible, games, byId, type Game } from './core/registry'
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
import {
  update,
  upgrade,
  refreshApp,
  ready,
  downloaded,
  autoDownload,
  packLabel,
  prefetch,
} from './offline'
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
  gesture = ref(false),
  fruitMode = ref<FruitMode>('free'),
  timed = computed(() => fruitMode.value === 'timed'),
  round = ref(0)
const fruit = games[0]
const ludo = byId.get('ludo')
const bowling = byId.get('bowling')
const fish = byId.get('fish')
const available = computed(() => allowed(fruit.id))
const ludoAvailable = computed(() => !!ludo && allowed(ludo.id))
const bowlingAvailable = computed(() => !!bowling && allowed(bowling.id))
const fishAvailable = computed(() => !!fish && allowed(fish.id))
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
import { provide } from 'vue'
import { optionsKey, fruitModes, type FruitMode } from './games/fruit/options'
provide(optionsKey, { gesture, timed, home, mode: fruitMode })
watch(
  () => p.options.fruit?.competition,
  (enabled) => {
    if (enabled === false && timed.value) {
      if (current.value?.id === 'fruit') home()
      fruitMode.value = 'free'
    }
  },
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
function restart() {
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
  if (!allowed(g.id) || (air && !p.camera)) return
  gesture.value = air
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
  current.value = g
  paused.value = false
  error.value = false
  note()
  if (g.id === 'fruit' && !air) speak('touch')
}
function start(air = false) {
  openGame(fruit, air)
}
function home() {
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
    fruitMode.value = 'free'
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
        </div>

        <div class="game-grid">
          <article v-if="available" class="game-card card-fruit">
            <div class="card-head">
              <span class="card-emoji" aria-hidden="true">🍉</span>
              <div>
                <h2>水果风暴</h2>
                <small class="pack-state" :class="{ cached: downloaded.includes(fruit.id) }">{{
                  packLabel(fruit.id)
                }}</small>
                <p class="card-sub">
                  {{
                    {
                      timed: '最后 10 秒，水果加倍！',
                      free: '慢慢玩，漏掉水果也没关系',
                      juice: '按配方收集，调一杯果汁',
                      training: '找目标，练习一刀多果',
                      duo: '左右分工，共做一杯果汁',
                    }[fruitMode]
                  }}
                </p>
              </div>
            </div>
            <div class="modes">
              <button :aria-pressed="fruitMode === 'free'" @click="fruitMode = 'free'">
                <Leaf />欢乐果园
              </button>
              <button
                v-if="p.options.fruit?.competition !== false"
                :aria-pressed="timed"
                @click="fruitMode = 'timed'"
              >
                <Trophy />60 秒挑战
              </button>
            </div>
            <div class="missions">
              <button
                v-for="m in ['juice', 'training', 'duo'] as const"
                :key="m"
                :aria-pressed="fruitMode === m"
                @click="fruitMode = m"
              >
                {{ fruitModes[m] }}
              </button>
            </div>
            <div class="choices">
              <button class="tile" @click="start(false)"><Pointer />触屏切切</button>
              <button v-if="p.camera" class="air" @click="start(true)"><Hand />隔空切切</button>
            </div>
          </article>

          <article v-if="ludo && ludoAvailable" class="game-card card-ludo">
            <div class="card-head">
              <span class="card-emoji" aria-hidden="true">🚀</span>
              <div>
                <h2>太空飞行棋</h2>
                <small class="pack-state" :class="{ cached: downloaded.includes(ludo.id) }">{{
                  packLabel(ludo.id)
                }}</small>
                <p class="card-sub">太空奇遇 · 虫洞飞跃 · 亲子合作</p>
              </div>
            </div>
            <div class="ludo-tags">
              <span>⭐ 3–5岁友好</span>
              <span>🛸 1–4人 · 支持联机</span>
            </div>
            <div class="choices">
              <button class="tile space-launch" @click="openGame(ludo)"><Rocket />进入太空站</button>
            </div>
          </article>

          <article v-if="bowling && bowlingAvailable" class="game-card card-bowling">
            <div class="card-head">
              <span class="card-emoji" aria-hidden="true">🎳</span>
              <div>
                <h2>星际保龄球</h2>
                <small class="pack-state" :class="{ cached: downloaded.includes(bowling.id) }">{{
                  packLabel(bowling.id)
                }}</small>
                <p class="card-sub">霓虹 3D 球道 · 能量护栏 · 一划全中</p>
              </div>
            </div>
            <div class="ludo-tags">
              <span>🌱 萌芽6瓶护栏</span>
              <span>⚡ 标准10瓶挑战</span>
            </div>
            <div class="choices">
              <button class="tile neon-launch" @click="openGame(bowling)">
                <Sparkles />进入霓虹球道
              </button>
            </div>
          </article>

          <article v-if="fish && fishAvailable" class="game-card card-fish">
            <div class="card-head">
              <span class="card-emoji" aria-hidden="true">🐠</span>
              <div>
                <h2>泡泡捕鱼</h2>
                <small class="pack-state" :class="{ cached: downloaded.includes(fish.id) }">{{
                  packLabel(fish.id)
                }}</small>
                <p class="card-sub">海底珊瑚礁 · 彩虹泡泡网 · 海洋图鉴</p>
              </div>
            </div>
            <div class="ludo-tags">
              <span>🫧 三级泡泡炮台</span>
              <span>🐳 10种海洋生物</span>
            </div>
            <div class="choices">
              <button class="tile ocean-launch" @click="openGame(fish)">
                <Sparkles />潜入海底乐园
              </button>
            </div>
          </article>
        </div>

        <p v-if="!available && !ludoAvailable && !bowlingAvailable && !fishAvailable" class="empty-msg">游戏暂未开放</p>
        <button class="notice" v-if="message" @click="message = ''">{{ message }} ×</button>
      </section>
    </main>
  </div>
  <div v-else class="game" :style="{ background: current.bg }" @contextmenu.prevent>
    <header>
      <button class="circle" aria-label="回到大厅" @click="home"><House /></button>
      <h2>{{ current.id === 'fruit' ? fruitModes[fruitMode] : current.name }}</h2>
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
        <h2>休息一下</h2>
        <button class="secondary" @click="update ? upgrade() : refreshApp()">
          {{ update ? '安装新版本' : '检查更新 / 刷新' }}
        </button>
        <div class="actions">
          <button class="circle" aria-label="回到大厅" @click="home"><House /></button>
          <button class="primary" @click="paused = false"><Play />继续玩</button>
          <button class="circle" aria-label="重新开始" @click="restart"><RotateCcw /></button>
        </div>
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
      <p>{{ badges.join(' · ') || '切开第一个水果就能获得徽章哦' }}</p>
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
      <button v-if="update" @click="upgrade">安装新版本</button
      ><button v-else class="secondary" @click="refreshApp">检查更新 / 刷新</button
      ><button class="primary" @click="rewards = false">回到大厅</button>
    </div>
  </div>
</template>
<style scoped>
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
.player,
.modes,
.choices,
.modes button,
.choices button {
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
.game-card {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  padding: clamp(18px, 3vmin, 28px);
  border-radius: 30px;
  border: 3px solid rgba(255, 255, 255, 0.85);
  box-shadow: 0 14px 32px rgba(17, 76, 66, 0.18);
  text-align: left;
}
.card-fruit {
  background: linear-gradient(155deg, rgba(255, 252, 232, 0.94), rgba(220, 255, 236, 0.92));
  color: #134a3a;
}
.card-ludo {
  background: radial-gradient(circle at 82% 18%, #283d8f 0%, #141e4d 58%, #0b1029 100%);
  border-color: rgba(255, 209, 71, 0.72);
  color: #f4f7ff;
  box-shadow: 0 16px 36px rgba(11, 16, 41, 0.36);
}
.card-bowling {
  background: radial-gradient(circle at 18% 16%, #2b1566 0%, #111848 56%, #070b1f 100%);
  border-color: rgba(56, 245, 255, 0.72);
  color: #f4f7ff;
  box-shadow: 0 16px 36px rgba(7, 11, 31, 0.42);
}
.card-fish {
  background: radial-gradient(circle at 82% 14%, #0284c7 0%, #075985 52%, #062f54 100%);
  border-color: rgba(125, 211, 252, 0.8);
  color: #f0f9ff;
  box-shadow: 0 16px 36px rgba(6, 47, 84, 0.38);
}
.card-head {
  display: flex;
  align-items: center;
  gap: 14px;
}
.card-emoji {
  width: 60px;
  height: 60px;
  border-radius: 20px;
  display: grid;
  place-items: center;
  font-size: 34px;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.65);
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.08);
}
.card-ludo .card-emoji {
  background: rgba(255, 209, 71, 0.18);
  border: 2px solid rgba(255, 209, 71, 0.4);
}
.card-bowling .card-emoji {
  background: rgba(56, 245, 255, 0.18);
  border: 2px solid rgba(56, 245, 255, 0.48);
}
.card-fish .card-emoji {
  background: rgba(125, 211, 252, 0.22);
  border: 2px solid rgba(125, 211, 252, 0.52);
}
.game-card h2 {
  margin: 0;
  font-size: clamp(22px, 3.2vmin, 30px);
  font-weight: 900;
}
.card-ludo h2 {
  color: #ffe066;
}
.card-bowling h2 {
  color: #38f5ff;
}
.card-fish h2 {
  color: #7dd3fc;
}
.pack-state {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 700;
}
.pack-state::before {
  content: '';
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.5;
}
.pack-state.cached::before {
  background: #19ba79;
  opacity: 1;
}
.card-sub {
  margin: 4px 0 0;
  font-size: clamp(13px, 1.9vmin, 16px);
  opacity: 0.86;
}
.ludo-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.ludo-tags span {
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.11);
  color: #dbe6ff;
  font-size: 0.88rem;
  font-weight: 700;
}
.missions {
  display: flex;
  gap: 5px;
  width: 100%;
  flex-wrap: wrap;
}
.missions button {
  flex: 1;
  min-height: 48px;
  padding: 4px;
  background: #fff9df;
  color: #31634e;
  font-weight: 850;
  font-size: 14px;
  border: 1px solid #77ba8f;
  border-radius: 14px;
}
.missions button[aria-pressed='true'] {
  background: #127454;
  color: #fff;
}
.modes {
  padding: 5px;
  background: #ffffffd8;
  border-radius: 40px;
  box-shadow: 0 4px #2460491a;
  width: 100%;
}
.modes button {
  flex: 1;
  padding: 0.55em 0.8em;
  gap: 0.3em;
  border-radius: 32px;
  color: #397863;
  font-size: clamp(14px, 2vmin, 18px);
}
.modes [aria-pressed='true'] {
  background: #127454;
  color: white;
}
.choices {
  gap: 12px;
  width: 100%;
}
.choices button {
  flex: 1;
  color: white;
  font-size: clamp(16px, 2.5vmin, 24px);
  gap: 0.35em;
  border-radius: 22px;
  padding: 0.72em 0.9em;
  background: linear-gradient(#ff9851, #f45021);
  box-shadow:
    0 5px #b43316,
    0 10px 18px #6845172e,
    inset 0 2px #ffffff66;
  border: 3px solid white;
  text-shadow: 0 2px #80241655;
}
.choices .air {
  background: linear-gradient(#897cff, #573bcf);
  box-shadow:
    0 5px #3a2588,
    0 10px 18px #4522682e,
    inset 0 2px #ffffff66;
}
.choices .space-launch {
  background: linear-gradient(135deg, #ffd147, #ff8f3f);
  color: #1f1400;
  border-color: #fff6cc;
  text-shadow: none;
  box-shadow:
    0 5px #b85b00,
    0 10px 22px rgba(255, 165, 59, 0.34),
    inset 0 2px #ffffff88;
}
.choices .neon-launch {
  background: linear-gradient(135deg, #22f2ff, #a349ff);
  color: #070b1f;
  border-color: #c8fcff;
  text-shadow: none;
  box-shadow:
    0 5px #4e2299,
    0 10px 22px rgba(56, 245, 255, 0.34),
    inset 0 2px #ffffff88;
}
.choices .ocean-launch {
  background: linear-gradient(135deg, #38bdf8, #06b6d4);
  color: #05264c;
  border-color: #e0f2fe;
  text-shadow: none;
  box-shadow:
    0 5px #0369a1,
    0 10px 22px rgba(56, 189, 248, 0.34),
    inset 0 2px #ffffff88;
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
  .game-card {
    padding: 14px;
    gap: 10px;
  }
  .card-emoji {
    width: 46px;
    height: 46px;
    font-size: 26px;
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
  .choices button {
    padding: 0.8em 0.6em;
  }
  .player {
    padding-right: 8px;
  }
  .game h2 {
    font-size: 13px;
  }
}
</style>
