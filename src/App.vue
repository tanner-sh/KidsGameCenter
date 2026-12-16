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
} from '@lucide/vue'
import GameHost from './runtime/GameHost.vue'

import Animal from './Animal.vue'
import OrchardMenu from './OrchardMenu.vue'

import { silence, sound, note, speak, voice, toggleVoice } from './sdk/audio'
import { compatible, games, byId, type Game } from './core/registry'
import { sync, save, resetRound } from './core/sync'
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
import { update, upgrade, refreshApp, ready, downloaded } from './offline'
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
  timed = ref(false),
  round = ref(0)
const fruit = games[0]
const ludo = byId.get('ludo')
const available = computed(() => allowed(fruit.id))
const ludoAvailable = computed(() => !!ludo && allowed(ludo.id))
import { provide } from 'vue'
import { optionsKey } from './games/fruit/options'
provide(optionsKey, { gesture, timed, home })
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
    timed.value = false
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
      <section class="intro">
        <h1>水果<span>风暴</span></h1>
        <b class="english">FRUIT STORM</b>
        <template v-if="available">
          <div class="modes">
            <button :aria-pressed="!timed" @click="timed = false"><Leaf />欢乐果园</button>
            <button :aria-pressed="timed" @click="timed = true"><Trophy />60 秒挑战</button>
          </div>
          <div class="choices">
            <button class="tile" @click="start(false)"><Pointer />触屏切切</button>
            <button v-if="p.camera" class="air" @click="start(true)"><Hand />隔空切切</button>
          </div>
          <p>
            {{ offline ? '离线游玩 · ' : ''
            }}{{ timed ? '最后 10 秒，水果加倍！' : '慢慢玩，漏掉水果也没关系' }}
          </p>
        </template>
        <p v-else-if="!ludoAvailable">游戏暂未开放</p>
        <button
          v-if="ludo && ludoAvailable"
          class="tile space-entry"
          @click="openGame(ludo)"
        >
          <Rocket />太空飞行棋
        </button>
        <button class="notice" v-if="message" @click="message = ''">{{ message }} ×</button>
      </section>
    </main>
  </div>
  <div v-else class="game" :style="{ background: current.bg }" @contextmenu.prevent>
    <header>
      <button class="circle" aria-label="回到大厅" @click="home"><House /></button>
      <h2>{{ current.id === 'fruit' ? (timed ? '60 秒挑战' : '欢乐果园') : current.name }}</h2>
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
  overflow: hidden;
}
main {
  pointer-events: none;
  position: relative;
  height: 100dvh;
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
.intro {
  margin: auto;
  text-align: center;
  display: grid;
  justify-items: center;
  gap: clamp(12px, 3.4vmin, 32px);
  padding-bottom: 7vh;
}
h1 {
  font-size: min(14vmin, 13vw, 142px);
  line-height: 1.2;
  color: #07694f;
  transform: rotate(-5deg);
  filter: drop-shadow(0 0.06em #114c42) drop-shadow(0 0.06em #26867944);
  -webkit-text-stroke: 0.09em white;
  text-shadow: none;
  letter-spacing: 0.02em;
  font-weight: 1000;
}
h1 span {
  color: #ff622c;
}
.english {
  transform: rotate(-5deg);
  background: #125842;
  color: #fff5b1;
  padding: 0.3em 1.7em;
  border-radius: 6px 6px 22px 22px;
  letter-spacing: 0.28em;
  font: 1000 clamp(12px, 2.6vmin, 26px) system-ui;
  margin-top: -4vmin;
  letter-spacing: 0.23em;
}
.modes {
  padding: 5px;
  background: #fffeef;
  border-radius: 40px;
  margin-top: 2vh;
  box-shadow: 0 4px #24604926;
}
.modes button {
  padding: 0.65em 1em;
  gap: 0.3em;
  border-radius: 32px;
  color: #397863;
  font-size: clamp(14px, 2.4vmin, 24px);
}
.modes [aria-pressed='true'] {
  background: #127454;
  color: white;
}
.choices {
  gap: 3vmin;
}
.choices button {
  color: white;
  font-size: clamp(18px, 4vmin, 42px);
  gap: 0.35em;
  border-radius: 1em;
  padding: 0.66em 0.92em;
  background: linear-gradient(#ff9851, #f45021);
  box-shadow:
    0 0.17em #b43316,
    0 0.4em 0.5em #68451736,
    inset 0 0.09em #ffffff66;
  border: 0.105em solid white;
  text-shadow: 0 2px #80241655;
}
.choices .air {
  background: linear-gradient(#897cff, #573bcf);
  box-shadow:
    0 0.17em #3a2588,
    0 0.4em 0.5em #45226833,
    inset 0 0.09em #ffffff66;
}
.space-entry {
  margin-top: 0.4em;
  color: #fff9e6;
  font-size: clamp(16px, 3.2vmin, 30px);
  gap: 0.4em;
  border-radius: 999px;
  padding: 0.52em 1.2em;
  background: linear-gradient(135deg, #273c8a, #131c4a);
  box-shadow:
    0 0.16em #0b102d,
    0 0.35em 0.6em #0b102d55,
    inset 0 0.08em #7da2ff66;
  border: 0.1em solid #ffd147;
}
.intro p {
  color: #144e3d;
  background: #fffde5df;
  padding: 0.45em 1em;
  border-radius: 22px;
  margin-top: 0.6em;
  font-size: clamp(13px, 2.1vmin, 20px);
}
@media (max-height: 520px) {
  .intro {
    padding: 0;
    gap: 9px;
  }
  h1 {
    font-size: 13vh;
  }
  .modes {
    margin: 0;
  }
  .intro p {
    display: none;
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
