<script setup lang="ts">
import { computed, ref, watch, onMounted, defineAsyncComponent } from 'vue'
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
import { del } from 'idb-keyval'
import {
  progressKey,
  sync,
  games,
  profile as p,
  sound,
  note,
  speak,
  save,
  day,
  totals,
  type Game,
} from './platform'
import Animal from './Animal.vue'
import Cover from './Cover.vue'
import Parent from './Parent.vue'
import { limits, tick } from './rules'
import { load } from './offline'
const current = ref<Game>(),
  paused = ref(false),
  parent = ref(false),
  category = ref('全部游戏'),
  round = ref(0)
const tabs = [
  ['全部游戏', LayoutGrid],
  ['动动手', Hand],
  ['动动脑', Shapes],
  ['小创作', Palette],
  ['收藏', Heart],
  ['最近', History],
] as const
const visible = computed(() =>
  category.value === '最近'
    ? p.recent
        .map((id) => games.find((g) => g.id === id))
        .filter((g): g is Game => !!g && !p.hidden.includes(g.id))
    : games.filter(
        (g) =>
          !p.hidden.includes(g.id) &&
          (category.value === '全部游戏' ||
            category.value === g.category ||
            (category.value === '收藏' && p.favorites.includes(g.id))),
      ),
)
const clock = ref(Date.now()),
  today = computed(() => day(new Date(clock.value)))
const status = computed(() => limits(p, totals(today.value), clock.value, today.value))
const remaining = computed(() => status.value.left)
const locked = computed(() => !!status.value.reason)
const loaded = ref(false)
const active = computed(
  () => loaded.value && current.value && !paused.value && !parent.value && !locked.value,
)
const error = ref(false)
const player = computed(() => {
  const g = current.value
  if (!g) return
  return defineAsyncComponent(async () => {
    try {
      const game = await load(g.id)
      if (current.value === g) loaded.value = true
      return game.default
    } catch {
      if (current.value === g) error.value = true
      return { render: () => null }
    }
  })
})
async function restart() {
  const key = progressKey(current.value!.id)
  localStorage.removeItem(key)
  await del(key).catch(() => {})
  round.value++
  paused.value = false
}
function toggleSound() {
  sound.value = !sound.value
  localStorage.mute = sound.value ? 'no' : 'yes'
  window.speechSynthesis?.cancel()
  note()
}
function favorite(id: string) {
  p.favorites = p.favorites.includes(id) ? p.favorites.filter((x) => x !== id) : [...p.favorites, id]
  save()
  note(740)
}
function start(g: Game) {
  if (locked.value) return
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
  window.speechSynthesis?.cancel()
  save()
}
watch(
  () => current.value && p.hidden.includes(current.value.id),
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
    window.speechSynthesis?.cancel()
    save()
  }
})
watch(
  () => current.value?.id,
  (id) => document.body.classList.toggle('playing', !!id),
)
onMounted(() => {
  void sync()
  setInterval(() => {
    if (!parent.value && !document.hidden) void sync()
  }, 10000)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      parent.value = false
      if (current.value) paused.value = true
    } else void sync()
    clock.value = Date.now()
    save()
  })
  window.addEventListener('pagehide', save)
  setInterval(() => {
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
})
</script>
<template>
  <div v-if="!current" class="lobby" :inert="locked || parent">
    <div class="scenery"><i></i><b></b></div>
    <main>
      <header>
        <div class="brand">
          <Animal :kind="p.avatar" wink />
          <h1>森林<span>游乐园</span></h1>
        </div>
        <div class="time"><Timer />{{ Math.ceil(remaining / 60) }} 分钟</div>
        <button class="circle" aria-label="声音" @click="toggleSound">
          <Volume2 v-if="sound" /><VolumeX v-else />
        </button>
        <button class="circle" aria-label="家长中心" @click="parent = true"><LockKeyhole /></button>
      </header>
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
          <button class="tile" @click="start(g)">
            <div class="art" :style="{ backgroundColor: g.bg }"><Cover :id="g.id" :kind="g.kind" /></div>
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
      <component :is="player" :key="round + '-' + p.level" :paused="!active" :level="p.level" />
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
      <button class="primary" @click="parent = true"><LockKeyhole />家长中心</button>
    </div>
  </div>
  <Parent
    v-if="parent"
    @close="
      () => {
        parent = false
        if (current && p.hidden.includes(current.id)) home()
      }
    "
  />
</template>
