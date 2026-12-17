<script setup lang="ts">
import { computed, inject, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import {
  Bell,
  Flag,
  ChevronRight,
  ChevronsRight,
  RotateCcw,
  Gamepad2,
  CircleDot,
  House,
  ArrowBigLeft,
  ArrowBigRight,
  Droplets,
  Feather,
  Trophy,
  Check,
  Settings2,
  ChevronDown,
} from '@lucide/vue'
import { useGame } from '../../sdk'
import { padKey, menuAction } from '../../sdk/gamepad'
import { chime, marimba, whoosh, boing, fanfare, preload } from '../../sdk/audio'
import followClip from './follow.mp3'
import releaseClip from './release.mp3'
import { renderValley, type View } from './scene'
import { renderRoad } from './flat'
import { controls } from './controls'
import { gates, length, curvature, wrap } from './track'
import {
  drivers,
  newRace,
  tick,
  cancelDrift,
  place,
  validSave,
  setSplash,
  readyTicks,
  linkTicks,
  boost,
  type Cue,
  type Driver,
  type Snapshot,
} from './race'
import Badge from './Badge.vue'
import ItemIcon from './Item.vue'
import './game.css'

const props = defineProps<{ paused: boolean }>()
const game = useGame(),
  pad = inject(padKey)!,
  controller = pad.state
const root = ref<HTMLElement>(),
  webgl = ref<HTMLCanvasElement>(),
  flat = ref<HTMLCanvasElement>()
const isRace = game.launch.mode === 'race' && game.competition
const slot = (game.progressSlot = isRace ? 'progress' : 'practice')
const options = () => ({
  race: isRace,
  level: game.difficulty,
  assist: game.assist,
  splash: game.flag('splash'),
})
const pref = 'kart:' + game.playerId
const driver = ref<Driver>(0),
  manual = ref(localStorage[pref + ':manual'] === 'yes')
const stage = ref<'garage' | 'count' | 'drive' | 'result' | 'discard'>('garage')
const saved = shallowRef<Snapshot>(),
  best = ref(game.storage.read<number>('best') || 0)
const fallback = ref(false),
  notice = ref(''),
  phase = ref(0),
  record = ref(false)
let r = newRace(options(), 0, 1)
let view: View,
  time = 0,
  remaining = 0,
  run = false
let spoken = false,
  learned = false,
  releaseHint = false
const input = controls(
  game,
  pad,
  () => cancelDrift(r.cars[0]),
  () => stage.value === 'drive',
)
const { steer, drift, braking } = input
function holdForGate() {
  const car = r.cars[0]
  if (car.charge < readyTicks) return false
  const d = wrap(car.s)
  const next = gates.find((gate) => gate.s > d && gate.s - d < 44)
  return !!next && next.s - d > (car.speed * linkTicks(r.level) * 0.92) / 60
}
function status() {
  const c = r.cars[0]
  return {
    lap: Math.min(r.laps, c.lap + 1),
    laps: r.laps,
    count: r.cars.length,
    place: place(r),
    progress: Math.max(0, Math.min(1, c.s / (r.laps * length))),
    distance: Math.floor(c.s),
    speed: Math.round(c.speed * boost(c) * (c.slow ? 0.8 : 1) * 3.6),
    gates: c.gateMask,
    chains: c.chains,
    marks: c.chainMask,
    total: c.bellCount,
    item: c.item,
    boost: boost(c) > 1,
    wind: c.wind > 0,
    linked: c.wind > 0 && !!(c.chainMask & (1 << (c.check === 1 ? 0 : c.check - 2))),
    charge: c.charge,
    hold: holdForGate(),
    warning: c.warning > 0,
    shield: c.shield > 0,
    slow: c.slow > 0,
    time: (r.ticks / 60).toFixed(1),
    recovery: c.recovery > 0,
    turn: Math.sign(curvature(c.s + 11)) * Number(Math.abs(curvature(c.s + 11)) > 0.008),
  }
}
const hud = shallowRef(status())
const suggestions = computed(() => {
  if (hud.value.chains >= 3) return '下次把纸风车留到出弯，冲刺会更快！'
  if (hud.value.total === 0) return '跟着路面箭头，从风铃下面穿过去。'
  if (!hud.value.chains) return '下次在风铃门前松开漂移，听听第二声铃。'
  return '在花田弯提前按住漂移，冲出最后一弯！'
})
const help = computed(() => {
  if (hud.value.warning) return hud.value.item === '叶伞' ? '水花来了！快撑伞' : '水花来了！向旁边躲'
  if (hud.value.slow) return '溅到水花啦'
  if (hud.value.recovery) return '纸鸢帮你回到赛道'
  if (hud.value.charge >= readyTicks) return hud.value.hold ? '保持漂移，靠近风铃' : '亮了就松手！'
  if (hud.value.shield) return '叶伞保护中'
  return notice.value
})
const padLabel = computed(() => {
  if (controller.active) return controller.waiting ? '松开按键，摇杆回中' : '手柄已连接'
  if (controller.status === 'unsupported') return '手柄布局未知，请用触屏或键盘'
  if (controller.status === 'blocked') return '手柄不可用，请用触屏或键盘'
  return '按 A 使用 Xbox 手柄'
})
function focusDefault() {
  if (controller.active)
    void nextTick(() => root.value?.querySelector<HTMLElement>('[data-default]')?.focus())
}
function garage(n: Driver) {
  driver.value = n
  r = newRace(options(), n, 1)
  hud.value = status()
  stage.value = 'garage'
  focusDefault()
}
function save() {
  if (run && game.round.id && !r.cars[0].finish)
    void game.storage.save(slot, { id: game.round.id, seconds: game.round.seconds, race: r })
}
function abandon() {
  run = false
  game.round.stop()
  saved.value = undefined
  void game.storage.save(slot, null)
}
function replaceSaved() {
  abandon()
  start()
}
function countdown() {
  stage.value = 'count'
  phase.value = 3
  remaining = 180
  input.reset()
  notice.value = ''
  marimba(392)
}
function start(resume = false) {
  if (!game.active) return
  if (saved.value && !resume) {
    stage.value = 'discard'
    focusDefault()
    return
  }
  const prev = resume ? saved.value : undefined
  localStorage[pref + ':manual'] = manual.value ? 'yes' : 'no'
  r = prev?.race ?? newRace(options(), driver.value, crypto.getRandomValues(new Uint32Array(1))[0])
  driver.value = r.cars[0].driver
  r.assist = game.assist
  setSplash(r, game.flag('splash'))
  spoken = learned = releaseHint = false
  hud.value = status()
  record.value = false
  countdown()
}
function begin() {
  const prev = saved.value
  if (!run) game.round.start(prev ? { id: prev.id, seconds: prev.seconds } : undefined)
  else game.round.resume()
  saved.value = undefined
  run = true
  stage.value = 'drive'
  input.reset()
  marimba(784, 0.34)
  show('出发！', 55)
  save()
}
function finish() {
  if (!run) return
  run = false
  const c = r.cars[0]
  stage.value = 'result'
  input.reset()
  game.achievements.emit('溪谷小车手')
  if (c.triple) game.achievements.emit('三铃齐响')
  if (c.chains) game.achievements.emit('乘风出弯')
  if (c.best > best.value) {
    record.value = true
    best.value = c.best
    void game.storage.submitScore(c.best)
  }
  game.round.finish(isRace ? '溪谷竞速' : '兜风练习', {
    kart_laps: c.lap,
    kart_gates: c.bellCount,
    kart_chains: c.chains,
  })
  void game.storage.save(slot, null)
  fanfare(record.value ? 'record' : 'end')
  focusDefault()
}
let until = 0
function show(message: string, ticks = 75) {
  notice.value = message
  until = r.ticks + ticks
}
const itemHints = {
  纸风车: '纸风车加速',
  水花球: '水花球瞄准前车',
  叶伞: '叶伞挡水花',
  蜻蜓翼: '蜻蜓翼带你加速',
}
function cue(name: Cue) {
  const c = r.cars[0]
  switch (name) {
    case 'save':
      save()
      break
    case 'charge':
      chime(988, 0.19)
      break
    case 'release':
      show('出弯加速', 36)
      whoosh()
      break
    case 'bell':
    case 'chain':
      chime(1318)
      if (name === 'chain') chime(880, 0.55, 0.1, 0.13)
      show(name === 'chain' ? '接风成功！' : '风铃加速！', 60)
      if (!game.calm) pad.vibrate(name === 'chain' ? 140 : 65)
      break
    case 'miss':
      show('下扇门再试试')
      break
    case 'warn':
      marimba(493)
      marimba(493, 0.28, 0.15, 0.2)
      break
    case 'pickup':
      chime(790)
      if (c.item) show(itemHints[c.item] + ' · ' + (controller.active ? '按 LB' : '点图标'), 114)
      break
    case 'use':
      whoosh(470, 1530, 0.38)
      show('道具发动！', 44)
      break
    case 'empty':
      show('靠近前车再发射')
      break
    case 'hit':
      boing()
      break
    case 'dodge':
      show('躲开了！')
      break
    case 'block':
      show('叶伞挡住了！')
      chime(650)
      break
    case 'bump':
      boing(211, 161, 0.16, 0.063)
      if (!game.calm) pad.vibrate(43)
      break
    case 'rescue':
      whoosh()
      break
    case 'lap':
      chime(1047)
      show(c.lap === r.laps - 1 ? '最后一圈！' : '再来一圈！')
      break
    case 'finish':
      finish()
      break
  }
}
function step() {
  if (!game.active) return
  if (stage.value === 'count') {
    if (controller.waiting) return
    if (--remaining === 0) begin()
    else if (remaining % 60 === 0) {
      phase.value = remaining / 60
      marimba(phase.value === 2 ? 440 : 523)
    }
    return
  }
  if (stage.value !== 'drive') return
  const actions = input.sample(manual.value)
  const events = tick(r, actions)
  if (r.ticks >= until) notice.value = ''
  for (const event of events) cue(event)
  const car = r.cars[0]
  const d = wrap(car.s)
  if (!spoken && r.ticks > 55 && car.s >= 0 && car.s < 180) {
    game.audio.speak(followClip)
    show(controller.active ? '左摇杆转向' : '左右滑动转向', 125)
    spoken = true
  }
  if (!learned && car.s > 180 && car.s < 208 && !car.charge) show('对准青色箭头', 40)
  if (car.charge) learned = true
  if (!releaseHint && car.charge >= readyTicks && !holdForGate()) {
    game.audio.speak(releaseClip)
    releaseHint = true
  }
  if (!learned && d > 358 && d < 380 && car.s > 0) {
    learned = true
    show(controller.active ? '过弯按住 A' : '过弯按住漂移', 160)
  }
}
function size() {
  const { width, height } = game.viewport
  if (!width || !height) return
  const budget = [440000, 900000, 1750000][game.performance.tier]
  return [width, height, Math.min(game.performance.ratio, Math.sqrt(budget / (width * height)))] as const
}
let lastSize = ''
function draw(dt: number) {
  time += dt
  const dimensions = size()
  if (!view || !dimensions) return
  if (lastSize !== dimensions.join('/')) {
    view.resize(...dimensions)
    lastSize = dimensions.join('/')
  }
  const setup = stage.value === 'garage' || stage.value === 'discard'
  view.draw(r, setup, time, game.performance.tier, game.calm)
  if (!setup) hud.value = status()
}
function backup() {
  fallback.value = true
  view = renderRoad(flat.value!)
  lastSize = ''
}
watch(
  () => props.paused,
  (paused) => {
    if (paused) {
      input.reset()
      if (run) {
        game.round.suspend()
        save()
      }
    } else if (run || stage.value === 'count') countdown()
  },
)
watch(
  () => game.flag('splash'),
  (v) => setSplash(r, v),
)
watch(
  () => game.assist,
  (v) => (r.assist = v),
)
watch(
  () => game.viewport.width > game.viewport.height,
  () => input.reset(),
)
onMounted(() => {
  const { signal } = game
  try {
    view = renderValley(webgl.value!)
  } catch {
    backup()
  }
  webgl.value!.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault()
      if (fallback.value || signal.aborted) return
      if (game.active) pad.pause()
      view.dispose()
      backup()
      draw(0)
    },
    { signal },
  )
  window.addEventListener('pagehide', save, { signal })
  preload([followClip, releaseClip])
  game.defer(
    game.storage.load<Snapshot>(slot).then((data) => {
      if (signal.aborted) return
      if (validSave(data, options())) {
        saved.value = data
        garage(data.race.cars[0].driver)
      }
      draw(0)
      focusDefault()
    }),
  )
  pad.command = (key) => {
    if (!game.active) return
    if (stage.value === 'drive' || stage.value === 'count') {
      if (key === 'use') input.use()
      if (key === 'back') pad.pause()
    } else if (stage.value === 'garage' && (key === 'left' || key === 'right')) {
      garage(((driver.value + (key === 'right' ? 1 : 2)) % 3) as Driver)
    } else if (key === 'back' && stage.value !== 'discard') game.home()
    else menuAction(root.value!, key)
  }
  pad.restart = abandon
  game.beforeClose(save)
  game.loop.fixed(step)
  game.loop.frame(draw)
  game.own(() => {
    pad.reset()
    pad.command = pad.canBind = pad.clear = pad.restart = undefined
    view.dispose()
  })
})
</script>

<template>
  <div
    ref="root"
    class="kart"
    :data-stage="stage"
    :data-distance="hud.distance"
    :data-driver="driver"
    :data-renderer="fallback ? 'canvas' : 'three'"
    :data-device="controller.active ? 'gamepad' : 'touch'"
  >
    <canvas v-show="!fallback" ref="webgl" aria-label="松果溪谷三维赛道" />
    <canvas v-show="fallback" ref="flat" aria-label="松果溪谷简化赛道" />
    <div v-if="stage === 'garage'" class="kart-garage">
      <div class="kart-setup">
        <div class="kart-place">
          <Flag />松果溪谷 <i /> {{ game.difficulty === 1 ? '轻松' : '挑战' }} · {{ hud.laps }} 圈
        </div>
        <h1>风铃<span>小车队</span></h1>
        <div class="kart-choose" aria-label="选择车手">
          <button
            v-for="(name, i) in drivers"
            :key="name"
            :aria-pressed="driver === i"
            @click="garage(i as Driver)"
          >
            <Badge :driver="i" />{{ name }}<Check v-if="driver === i" />
          </button>
        </div>
        <div class="kart-launch">
          <button v-if="saved" data-pad data-default class="kart-go" @click="start(true)">
            继续比赛 <ChevronsRight />
          </button>
          <button
            data-pad
            :data-default="!saved || undefined"
            :class="saved ? 'kart-alt' : 'kart-go'"
            @click="start()"
          >
            {{ saved ? '新一局' : '出发' }}<ChevronsRight v-if="!saved" />
          </button>
        </div>
        <button data-pad class="kart-pedal" :aria-pressed="manual" @click="manual = !manual">
          <Gamepad2 /> 手柄油门 · {{ manual ? '手动 RT' : '自动' }}<Settings2 />
        </button>
        <small class="kart-padhint">{{ padLabel }}</small>
      </div>
      <div class="kart-name">{{ drivers[driver] }} · {{ ['向日葵号', '蓝莓号', '红枫号'][driver] }}</div>
    </div>
    <div v-else-if="stage === 'discard'" class="kart-shade">
      <div class="kart-card">
        <h3>放弃上次的进度？</h3>
        <button data-pad data-default data-back class="kart-alt" @click="garage(driver)">
          保留进度
        </button>
        <button data-pad class="kart-go" @click="replaceSaved">重新出发</button>
      </div>
    </div>
    <div v-else-if="stage === 'result'" class="kart-shade">
      <div class="kart-card kart-results">
        <div class="kart-medal"><Trophy />{{ isRace ? '第 ' + hud.place + ' 名' : '顺利完赛！' }}</div>
        <div class="kart-stats">
          <div>
            <b>{{ hud.total }} / {{ hud.laps * 3 }}</b
            >穿门
          </div>
          <div>
            <b>{{ hud.chains }} 次</b>接风
          </div>
          <div>
            <b>{{ hud.time }} 秒</b>用时
          </div>
        </div>
        <div v-if="!isRace" class="kart-results-gates">
          <span
            v-for="(name, i) in ['水车', '松林', '花田']"
            :key="name"
            :class="{ hit: hud.gates & (1 << i) }"
          >
            <Feather v-if="hud.marks & (1 << i)" /><Bell v-else /> {{ name
            }}{{ hud.marks & (1 << i) ? '接风' : hud.gates & (1 << i) ? '穿门' : '错过' }}
          </span>
        </div>
        <p>{{ record ? '刷新纪录！ ' : '' }}单圈最多接风 {{ best }} 次</p>
        <small>{{ suggestions }}</small>
        <button data-pad data-default class="kart-go" @click="start()">
          <RotateCcw />{{ isRace ? '再赛一场' : '再跑一圈' }}
        </button>
        <div class="kart-links">
          <button data-pad @click="garage(driver)">换车</button>
          <button data-pad data-back @click="game.home"><House />回大厅</button>
        </div>
      </div>
    </div>
    <template v-else>
      <div class="kart-position">
        <strong v-if="isRace"
          ><b>{{ hud.place }}</b> 名</strong
        >
        <strong v-else class="kart-bells" aria-label="风铃门">
          <Bell
            v-for="(_, i) in gates"
            :key="i"
            :class="{ lit: hud.gates & (1 << i), linked: hud.marks & (1 << i) }"
          />
        </strong>
        <span><Flag /> {{ hud.lap }} / {{ hud.laps }} 圈</span>
      </div>
      <div class="kart-speed" :class="{ fast: hud.boost }">
        <ChevronsRight v-if="hud.linked" aria-label="接风" /><ChevronRight
          v-else-if="hud.wind"
          aria-label="风铃加速"
        />
        <b>{{ hud.speed }}</b> km/h
      </div>
      <div class="kart-meter"><i :style="{ width: hud.progress * 100 + '%' }" /></div>
      <div v-if="stage === 'count'" class="kart-count" :class="{ wait: controller.waiting }">
        {{ controller.waiting ? '请松开按键和摇杆' : phase }}
      </div>
      <div
        v-else-if="help"
        class="kart-tip"
        :class="{ warning: hud.warning, charged: !hud.warning && !hud.hold && hud.charge >= readyTicks }"
        role="status"
      >
        <Droplets v-if="hud.warning" /><Feather v-else-if="hud.charge >= readyTicks" />{{ help }}
      </div>
      <div
        v-if="stage === 'drive' && hud.turn && !help && !hud.charge && game.assist"
        class="kart-curve"
      >
        <ArrowBigLeft v-if="hud.turn < 0" /><ArrowBigRight v-else />
      </div>
      <div
        v-if="hud.charge"
        class="kart-charge"
        :class="{ full: !hud.hold && hud.charge >= readyTicks }"
      >
        <Feather /><i><b :style="{ width: (hud.charge / readyTicks) * 100 + '%' }" /></i><Feather />
      </div>
      <div v-if="hud.recovery" class="kart-kite">🪁</div>
      <button
        class="kart-steer"
        :class="{ compact: controller.active, braking }"
        data-bind="steer"
        v-on="input.events"
        aria-label="左右转向，下拉刹车"
      >
        <ArrowBigLeft v-if="!controller.active" />
        <svg
          viewBox="0 0 48 48"
          class="kart-wheel"
          :style="{ transform: 'rotate(' + steer * 65 + 'deg)' }"
        >
          <circle cx="24" cy="24" r="19" stroke-width="5" />
          <path d="M5 22Q24 16 43 22M24 23V42" stroke-width="6" />
          <circle cx="24" cy="23" r="7" stroke-width="3" fill="#ffe180" />
        </svg>
        <ArrowBigRight v-if="!controller.active" />
        <small
          ><ChevronDown v-if="!controller.active" />{{
            controller.active ? '触屏' : braking ? '刹车中' : '下拉刹车'
          }}</small
        >
      </button>
      <button
        class="kart-item"
        :class="{ pad: controller.active }"
        :disabled="!hud.item || stage !== 'drive' || controller.active"
        :aria-label="hud.item ? '使用' + hud.item : '等待补给'"
        @click="input.use"
      >
        <ItemIcon :item="hud.item" />
        <small v-if="controller.active">LB</small>
      </button>
      <button
        v-if="!controller.active"
        class="kart-drift"
        :class="{ holding: drift, ready: !hud.hold && hud.charge >= readyTicks }"
        data-bind="drift"
        v-on="input.events"
        aria-label="按住漂移"
      >
        <svg viewBox="0 0 56 32">
          <path d="M7 28C7 10 19 9 46 9M18 28C18 20 22 19 32 19M39 2L48 9L39 16" />
        </svg>
        {{ hud.hold ? '按住' : hud.charge >= readyTicks ? '松手' : '漂移' }}
      </button>
      <div v-else class="kart-padkeys">
        <span><b>A</b> 漂移</span><span>LT 刹车{{ manual ? ' · RT 油门' : '' }}</span>
      </div>
    </template>
  </div>
</template>
