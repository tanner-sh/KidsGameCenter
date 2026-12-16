<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import {
  History,
  Heart,
  LockKeyhole,
  Volume2,
  VolumeX,
  Timer,
  House,
  Pause,
  Play,
  RotateCcw,
  LayoutGrid,
  Hand,
  Palette,
  Shapes,
} from '@lucide/vue'
import GameHost from './runtime/GameHost.vue'
import { slotKey } from '../shared/catalog.mjs'
import Animal from './Animal.vue'
import Cover from './Cover.vue'
import { mark, writeSlot } from './core/storage'
import { silence, sound, note, speak } from './sdk/audio'
import { covers, compatible, games, type Game } from './core/registry'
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
import { update, upgrade, ready, downloaded } from './offline'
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
  category = ref('全部游戏'),
  round = ref(0)
const tabs = [
  ['全部游戏', LayoutGrid],
  ['动动手', Hand],
  ['动动脑', Shapes],
  ['小创作', Palette],
  ...[...new Set(games.map((g) => g.category))]
    .filter((c) => !['动动手', '动动脑', '小创作'].includes(c))
    .map((c) => [c, LayoutGrid] as const),
  ['收藏', Heart],
  ['最近', History],
] as const
const visible = computed(() =>
  category.value === '最近'
    ? p.recent.map((id) => games.find((g) => g.id === id)).filter((g): g is Game => !!g && allowed(g.id))
    : games.filter(
        (g) =>
          allowed(g.id) &&
          (category.value === '全部游戏' ||
            category.value === g.category ||
            (category.value === '收藏' && p.favorites.includes(g.id))),
      ),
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
    message.value = '这类游戏今天的时间用完啦'
  }
})
watch(resetRound, () => round.value++)
const locked = computed(() => !!status.value.reason)
const host = ref<InstanceType<typeof GameHost>>()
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
async function restart() {
  const g = current.value!
  const name = host.value?.progressSlot() || 'progress'
  if (g.slots[name] && g.slots[name] !== 'max') {
    const slot = slotKey(g.id, difficulty(g.id), name)
    mark(slot)
    await writeSlot(p.id, slot, null)
    if (current.value !== g) return
  }
  round.value++
  paused.value = false
}
function toggleSound() {
  sound.value = !sound.value
  localStorage.mute = sound.value ? 'no' : 'yes'
  silence()
  note()
}
function favorite(id: string) {
  mark('prefs')
  p.favorites = p.favorites.includes(id) ? p.favorites.filter((x) => x !== id) : [...p.favorites, id]
  save()
  note(740)
}
function start(g: Game) {
  if (locked.value) return
  if (gameLimit(g.id) <= 0) {
    message.value = '这类游戏今天的时间用完啦'
    return
  }
  if (offline.value && ready.value && (!g.offline || !downloaded.value.includes(g.id))) {
    message.value = '请联网下载游戏后重试'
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
  mark('prefs')
  const counts = (p.plays[today.value] ??= {})
  counts[g.id] = (counts[g.id] || 0) + 1
  p.recent = [g.id, ...p.recent.filter((x) => x !== g.id)].slice(0, 12)
  save()
  loaded.value = false
  current.value = g
  paused.value = false
  error.value = false
  note()
  speak(g.hint)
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
    category.value = '全部游戏'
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
        speak('还有' + remaining.value / 60 + '分钟')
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
    <div class="scenery"><i></i><b></b></div>
    <main>
      <header>
        <button class="brand" @click="rewards = true">
          <Animal :kind="p.avatar" wink />
          <h1>森林<span>游乐园</span></h1>
        </button>
        <div class="time"><Timer />{{ Math.ceil(remaining / 60) }} 分钟</div>
        <button class="circle" aria-label="声音" @click="toggleSound">
          <Volume2 v-if="sound" /><VolumeX v-else />
        </button>
        <button class="circle" aria-label="家长中心" @click="manage()"><LockKeyhole /></button>
      </header>
      <div
        style="display: flex; gap: 10px; align-items: center; justify-content: center; flex-wrap: wrap"
      >
        <button @click="rewards = true">{{ p.name }} · ⭐ {{ stars }} · 我的奖励</button
        ><span v-if="offline">离线游玩</span
        ><button v-if="message" @click="message = ''">{{ message }} ×</button>
      </div>
      <nav>
        <button
          v-for="[name, icon] in tabs"
          :key="name"
          :class="{ sel: name === category }"
          @click="
            () => {
              category = name
              note(420)
            }
          "
        >
          <component :is="icon" />{{ name }}
        </button>
      </nav>
      <section class="gallery">
        <article v-for="g in visible" :key="g.id">
          <button
            class="tile"
            @click="start(g)"
            :title="g.age + ' 岁以上' + (g.multiplayer ? ' · 多人' : '')"
          >
            <div class="art" :style="{ backgroundColor: g.bg }">
              <img
                v-if="covers['../games/' + g.id + '/cover.webp']"
                :src="covers['../games/' + g.id + '/cover.webp']"
                alt=""
                style="width: 100%; height: 100%; object-fit: contain"
              /><Cover v-else :id="g.id" :kind="g.kind" />
            </div>
            <div class="caption">
              {{ g.name }}<span><Play fill="white" /></span>
            </div>
          </button>
          <button
            class="heart"
            :class="{ loved: p.favorites.includes(g.id) }"
            :aria-label="'收藏' + g.name"
            @click="favorite(g.id)"
          >
            <Heart />
          </button>
        </article>
      </section>
      <div class="empty" v-if="!visible.length">
        <Animal kind="bunny" />{{
          category === '收藏'
            ? '点一下游戏上的爱心，就能收藏啦'
            : category === '最近'
              ? '玩过的游戏会出现在这里'
              : '这里暂时没有游戏'
        }}
      </div>
    </main>
  </div>
  <div v-else class="game" :style="{ background: current.bg }" @contextmenu.prevent>
    <header>
      <button class="circle" aria-label="回到大厅" @click="home"><House /></button>
      <h2>{{ current.name }}</h2>
      <div class="time"><Timer />{{ Math.ceil(remaining / 60) }} 分钟</div>
      <button class="circle" aria-label="声音" @click="toggleSound">
        <Volume2 v-if="sound" /><VolumeX v-else />
      </button>
      <button class="circle" aria-label="暂停" @click="paused = true"><Pause /></button>
    </header>
    <div class="stage" :inert="!active">
      <GameHost
        ref="host"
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
      <p>{{ badges.join(' · ') || '完成拼图可以获得徽章哦' }}</p>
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
      ><button class="primary" @click="rewards = false">回到大厅</button>
    </div>
  </div>
</template>
