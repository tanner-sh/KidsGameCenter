<script setup lang="ts">
import { computed, inject, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import {
  Wind,
  Timer,
  Sparkles,
  Rocket,
  Plane,
  Magnet,
  Bell,
  ChevronRight,
  ChevronsRight,
  RotateCcw,
  Gamepad2,
  BookOpen,
  Star,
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
import { chime, marimba, whoosh, boing, woodClick, preload, silence } from '../../sdk/audio'
import followClip from './follow.mp3'
import releaseClip from './release.mp3'
import { renderCourse, type View } from './scene'
import { renderRoad } from './flat'
import { controls } from './controls'
import { courses, trackIds, courseFor, type TrackId } from './track'
import {
  events,
  awards,
  driverLabel,
  result,
  standing,
  summary,
  upgrade,
  validEvent,
  rewards,
  type Mode,
  type Leg,
  type Save,
  type Outfit,
} from './series'
import Postcard from './Postcard.vue'
import TravelBook from './TravelBook.vue'
import {
  drivers,
  newRace,
  tick,
  cancelDrift,
  place,
  advice,
  target,
  setSplash,
  readyTicks,
  linkTicks,
  boost,
  type Cue,
  type Driver,
} from './race'
import Badge from './Badge.vue'
import ItemIcon from './Item.vue'
import { launch, draftTicks } from './festival'
import { trialRecords } from './records'
import { stopwatch } from './timeTrial'

import './game.css'
import './festival.css'

const props = defineProps<{ paused: boolean }>()
const game = useGame(),
  pad = inject(padKey)!,
  controller = pad.state
const root = ref<HTMLElement>(),
  webgl = ref<HTMLCanvasElement>(),
  flat = ref<HTMLCanvasElement>()
const mode = (Object.hasOwn(events, game.launch.mode) ? game.launch.mode : 'practice') as Mode
const event = events[mode],
  isRace = event.race,
  cup = mode === 'cup',
  relay = mode === 'relay',
  trial = mode === 'trial'
const records = trialRecords(game)
const primed = ref(false)
const competitive = isRace || trial
const slot = (game.progressSlot = event.slot)
const options = () => ({
  race: isRace,
  level: game.difficulty,
  assist: game.assist,
  splash: game.flag('splash'),
  sprint: cup,
  trial,
})
const pref = 'kart:' + game.playerId + ':'
const setting = (key: string) => localStorage.getItem(pref + key)
const getTrack = (key: string) => {
  const id = setting(key) as TrackId
  return trackIds.includes(id) ? id : null
}
const initial = Number(setting('driver'))
const driver = ref<Driver>([0, 1, 2].includes(initial) ? (initial as Driver) : 0)
const manual = ref(setting('manual') === 'yes')
const selected = ref<TrackId>(cup ? 'valley' : (getTrack('track') ?? 'valley'))
const outfit = ref<Outfit>({ sticker: getTrack('sticker'), scarf: getTrack('scarf') })
const earned = ref<string[]>([])
function refreshBook() {
  earned.value = Object.values(awards).flat().filter(game.achievements.has)
  for (const key of ['sticker', 'scarf'] as const) {
    const id = outfit.value[key]
    if (id && !earned.value.includes(awards[id][key === 'sticker' ? 1 : 2])) outfit.value[key] = null
  }
}
function wear(key: keyof Outfit, id: TrackId) {
  if (!earned.value.includes(awards[id][key === 'sticker' ? 1 : 2])) return
  const choice = outfit.value[key] === id ? null : id
  outfit.value[key] = choice
  localStorage.setItem(pref + key, choice ?? '')
  chime(choice ? 1047 : 659)
}
const stage = ref<'garage' | 'count' | 'drive' | 'result' | 'discard' | 'between' | 'protected'>(
  'garage',
)
const book = ref<'album' | 'tracks' | null>(null)
const saved = shallowRef<Save>(),
  legs = shallowRef<Leg[]>([])
const last = computed(() => legs.value.at(-1))
const totals = computed(() => summary(legs.value))
const standings = computed(() => (cup ? standing(legs.value) : []))
const cupPlace = computed(() => standings.value.find((row) => !row.id)?.rank)
const best = ref(game.storage.read<number>('best') || 0)
const fallback = ref(false),
  notice = ref(''),
  phase = ref(0),
  record = ref(false),
  newPrize = ref('')
const suggestion = ref(''),
  beat = ref(0)
let r = newRace({ ...options(), track: selected.value }, driver.value, 1)
let view: View,
  time = 0,
  remaining = 0,
  run = false
let spoken = false,
  releaseHint = false,
  fanHint = false
const input = controls(
  game,
  pad,
  () => cancelDrift(r.cars[0]),
  () => stage.value === 'drive' || stage.value === 'count',
)
const { steer, drift, braking, keyboard } = input
function gateTiming() {
  const car = r.cars[0]
  if (car.charge < readyTicks) return 'charging'
  const { wrap, gates } = courseFor(r)
  const d = wrap(car.s)
  const next = gates.find((gate) => gate.s > d && gate.s - d < 44)
  if (!next) return 'dash'
  const speed = car.speed * boost(car) * (car.slow ? 0.8 : 1) * Math.cos(car.angle)
  return next.s - d > (speed * linkTicks(r.level) * 0.92) / 60 ? 'hold' : 'link'
}
function status() {
  const { length, curvature } = courseFor(r)
  const timing = gateTiming()
  const c = r.cars[0]
  return {
    course: courseFor(r),
    festival: r.version >= 3,
    start: r.version >= 3 && r.ticks === 0,
    air: c.air,
    trick: c.trick,
    reserve: c.reserve,
    stars: c.stars,
    draft: c.draft,
    magnet: c.magnet,
    soda: c.soda,
    echo: trial ? records.echo(r.ticks) : undefined,
    time: trial ? stopwatch(c.finish || r.ticks) : '',
    gap: trial ? records.compare(c.finish || r.ticks, c.s) : '',
    turnTaught: r.notes.firstTurn >= 0,
    aim: c.item === '水花球' && !!target(r, c),
    wing: c.wing > 0,
    lap: Math.min(r.laps, c.lap + 1),
    laps: r.laps,

    place: place(r),
    progress: Math.max(0, Math.min(1, c.finish ? 1 : (c.s - c.lap * length) / length)),
    distance: Math.floor(c.s),
    speed: Math.round(c.speed * boost(c) * (c.slow ? 0.8 : 1) * 3.6),
    gates: c.gateMask,

    marks: c.chainMask,

    item: c.item,
    boost: boost(c) > 1,
    wind: c.wind > 0,
    linked: c.wind > 0 && !!(c.chainMask & (1 << (c.check === 1 ? 0 : c.check - 2))),
    charge: c.charge,
    hold: timing === 'hold',
    link: timing === 'link',
    tail:
      c.charge && view?.tail
        ? {
            left: 'clamp(33%, ' + view.tail.x + '%, 67%)',
            top: 'clamp(56%, ' + view.tail.y + '%, 84%)',
            bottom: 'auto',
          }
        : undefined,
    warning: c.warning > 0,
    shield: c.shield > 0,
    slow: c.slow > 0,

    recovery: c.recovery > 0,
    turn: Math.sign(curvature(c.s + 11)) * Number(Math.abs(curvature(c.s + 11)) > 0.008),
  }
}
const hud = shallowRef(status())
const track = computed(() => hud.value.course)
const resumeText = computed(() => {
  const s = saved.value
  if (!s) return ''
  const where = courses[s.race.track].name
  if (cup) return where + ' · 第 ' + (s.legs.length + 1) + ' 站'
  if (relay) return where + (s.legs.length ? ' · 家长接棒' : ' · 孩子先开')
  return where + ' · 第 ' + (s.race.cars[0].lap + 1) + ' 圈'
})
const promptKey = computed(() =>
  controller.active ? '按住 A' : keyboard.value ? '按住空格' : '按住漂移',
)
const tapKey = computed(() => (controller.active ? '按 A' : keyboard.value ? '按空格' : '点右键'))
const useKey = computed(() => (controller.active ? '按 LB' : keyboard.value ? '按 X' : '点图标'))
const help = computed(() => {
  const h = hud.value
  if (h.warning && !h.soda && !h.shield)
    return h.item === '泡泡汽水'
      ? '水花来了！用汽水'
      : h.item === '叶伞'
        ? '水花来了！快撑伞'
        : '水花来了！向旁边躲'
  if (h.slow) return '溅到水花啦'
  if (h.recovery) return '纸鸢帮你回到赛道'
  if (h.air)
    return h.trick
      ? '特技成功！'
      : (controller.active || keyboard.value ? tapKey.value : '点特技') + '，落地加速'
  if (h.charge >= readyTicks)
    return h.hold ? '保持漂移，靠近风铃' : h.link ? '松手！' : '蓄满啦，松开加速'
  if (notice.value && notice.value !== 'pickup' && notice.value !== '出发！') return notice.value
  if (h.soda) return '泡泡保护中 · ' + Math.ceil(h.soda / 60) + ' 秒'
  if (h.shield) return '叶伞保护中'
  if (h.wing) return '蜻蜓翼带你过弯'
  const { gates, lesson } = track.value
  const d = h.distance
  if (h.lap === 1 && d >= 0 && !h.charge) {
    if (!h.turnTaught && d < 78 && d > 4)
      return controller.active ? '左摇杆转向' : keyboard.value ? '方向键转向' : '左右滑动转向'
    if (d >= lesson.aim && d < gates[0].s - 2) return '对准青色箭头'
    if (d >= lesson.select && d < gates[1].s - 2)
      return isRace && (h.festival ? !h.reserve : !h.item) ? '左边风铃，右边补给' : '往左，找风铃'
    if (d >= lesson.drift && d < gates[2].s - 8 && !h.boost)
      return (track.value.turn < 0 ? '左转' : '右转') + promptKey.value
  }
  if (!notice.value && h.draft >= 12) return '跟住前车，借风加速'
  if (notice.value === 'pickup' && h.reserve) return '备用道具 · ' + h.reserve
  if (notice.value === 'pickup' && h.item) return itemHints[h.item] + ' · ' + useKey.value
  if (notice.value === 'pickup') return ''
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
    void nextTick(() =>
      root.value
        ?.querySelector<HTMLElement>(book.value ? '.kart-book [data-default]' : '[data-default]')
        ?.focus(),
    )
}
function garage(n: Driver, track: TrackId = selected.value) {
  selected.value = cup ? 'valley' : track
  driver.value = n
  r = newRace({ ...options(), track: selected.value }, n, 1)
  hud.value = status()
  stage.value = 'garage'
  book.value = null
  focusDefault()
}
function openBook(which: 'album' | 'tracks' | null) {
  if (which) refreshBook()
  book.value = which
  focusDefault()
}
function choose(track: TrackId) {
  if (!cup) garage(driver.value, track)
}
function save() {
  if (run && game.round.id && !r.cars[0].finish) {
    const data: Save = {
      id: game.round.id,
      seconds: game.round.seconds,
      race: r,
      mode,
      legs: legs.value,
      waiting: stage.value === 'between',
    }
    return game.storage.save(slot, data)
  }
}
function abandon() {
  if (stage.value === 'protected') return
  run = false
  game.round.stop()
  saved.value = undefined
  legs.value = []
  void game.storage.save(slot, null)
}
function replaceSaved() {
  abandon()
  start()
}
let cancelBeats: (() => void)[] = []
function stopSong() {
  for (const stop of cancelBeats) stop()
  cancelBeats = []
  beat.value = 0
}
function song(leg: Leg) {
  stopSong()
  for (const [i, freq] of [523.25, 659.25, 783.99].entries()) {
    const at = i * 0.36
    if (leg.gates & (1 << i)) chime(freq, 0.73, 0.11, at)
    else woodClick(392, 0.084, at)
    if (leg.marks & (1 << i)) chime((freq * 4) / 3, 0.56, 0.09, at + 0.17)
    cancelBeats.push(game.clock.delay(() => (beat.value = i + 1), at * 1000))
  }
  cancelBeats.push(game.clock.delay(() => (beat.value = 0), 1080))
}
function countdown() {
  stopSong()
  silence()
  stage.value = 'count'
  primed.value = false
  phase.value = 3
  remaining = 180
  input.reset()
  notice.value = ''
  marimba(392)
}
function start(resume = false) {
  if (!game.active || stage.value === 'protected' || (competitive && !game.competition)) return
  if (saved.value && !resume) {
    stage.value = 'discard'
    focusDefault()
    return
  }
  const prev = resume ? saved.value : undefined
  r = prev?.race ?? fresh(selected.value)
  legs.value = prev?.legs ?? []
  driver.value = r.cars[0].driver
  if (!cup) selected.value = r.track
  if (trial) records.start(r.track)
  localStorage.setItem(pref + 'manual', manual.value ? 'yes' : 'no')
  localStorage.setItem(pref + 'driver', String(driver.value))
  if (!cup) localStorage.setItem(pref + 'track', r.track)
  r.assist = game.assist
  setSplash(r, game.flag('splash'))
  spoken = releaseHint = fanHint = false
  record.value = false
  newPrize.value = ''
  hud.value = status()
  if (prev?.waiting) {
    stage.value = 'between'
    beat.value = 0
    focusDefault()
  } else countdown()
}
function fresh(track: TrackId) {
  return newRace({ ...options(), track }, driver.value, crypto.getRandomValues(new Uint32Array(1))[0])
}
function begin() {
  const prev = saved.value
  if (!run) game.round.start(prev ? { id: prev.id, seconds: prev.seconds } : undefined)
  else game.round.resume()
  saved.value = undefined
  run = true
  stage.value = 'drive'
  input.reset()
  spoken = releaseHint = fanHint = false
  marimba(784, 0.34)
  if (primed.value && launch(r)) {
    show('起步冲刺！', 65)
    whoosh()
  } else show('出发！', 55)
  void save()
}
function finish() {
  if (!run) return
  input.reset()
  const leg = result(r)
  suggestion.value = trial && r.trace ? records.finish(r.track, r.trace) : advice(r)
  const parent = relay && legs.value.length === 1
  legs.value = [...legs.value, leg]
  hud.value = status()
  song(leg)
  newPrize.value = ''
  if (!parent) {
    const gifts = rewards(leg)
    if (leg.stars >= 9 * leg.laps) gifts.push('星星收藏家')
    if (leg.stunts) gifts.push('空中小飞侠')
    if (leg.drafts) gifts.push('追风高手')
    const unlocked = gifts.filter((label) => !game.achievements.has(label))
    unlocked.forEach(game.achievements.emit)
    if (unlocked.length) {
      refreshBook()
      newPrize.value =
        '新收获 · ' +
        unlocked.slice(0, 2).join('、') +
        (unlocked.length > 2 ? ' 等 ' + unlocked.length + ' 项' : '')
    }
    if (leg.best > best.value) {
      record.value = true
      best.value = leg.best
      void game.storage.submitScore(leg.best)
    }
  }
  if (legs.value.length < event.stages) {
    game.round.suspend()
    stage.value = 'between'
    r = fresh(cup ? trackIds[legs.value.length] : selected.value)
    hud.value = status()
    void save()
  } else {
    run = false
    stage.value = 'result'
    const { kart_laps, kart_gates, kart_chains, stars, stunts } = summary(
      relay ? legs.value.slice(0, 1) : legs.value,
    )
    game.round.finish(event.name, {
      kart_laps,
      kart_gates,
      kart_chains,
      kart_stars: stars,
      kart_tricks: stunts,
    })
    void game.storage.save(slot, null)
  }
  focusDefault()
}
function nextStage() {
  if (game.active && stage.value === 'between' && (!competitive || game.competition)) countdown()
}
let until = 0
function show(message: string, ticks = 75) {
  notice.value = message
  until = r.ticks + ticks
}
const itemHints = {
  星星磁铁: '磁铁吸星星',
  泡泡汽水: '泡泡护航加速',
  纸风车: '纸风车加速',
  水花球: '水花球瞄准前车',
  叶伞: '叶伞挡水花',
  蜻蜓翼: '蜻蜓翼带你加速',
}
function cue(name: Cue) {
  const c = r.cars[0]
  switch (name) {
    case 'star':
      chime(c.stars % 3 === 1 ? 784 : 988, 0.23)
      break
    case 'constellation':
      chime(1175, 0.37)
      chime(1568, 0.25, 0.1, 0.09)
      show('三颗星，加速！', 43)
      break
    case 'lift':
      whoosh(330, 790, 0.45, 0.035)
      break
    case 'trick':
      chime(1046, 0.37)
      chime(1318, 0.27, 0.1, 0.12)
      break
    case 'land':
    case 'draft':
      show(name === 'land' ? '漂亮落地！' : '跟车加速！', 54)
      whoosh()
      if (!game.calm) pad.vibrate(58)
      break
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
      chime([523.25, 659.25, 783.99][c.check === 1 ? 0 : c.check - 2])
      if (name === 'chain') chime(1046.5, 0.55, 0.1, 0.13)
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
      if (c.item) {
        fanHint = false
        show('pickup', 114)
      }
      break
    case 'use':
      whoosh(470, 1530, 0.38)
      show(c.magnet === 600 ? '磁铁吸星星！' : c.soda === 180 ? '泡泡护航！' : '道具发动！', 44)
      break
    case 'swap':
      show('没有目标，换用' + c.item)
      woodClick()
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
      show(c.soda ? '泡泡挡住了！' : '叶伞挡住了！')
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
    const { tap } = input.sample(manual.value)
    if (tap && phase.value === 1 && r.version >= 3 && r.ticks === 0 && !primed.value) {
      primed.value = true
      chime(880, 0.29)
    }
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
  if (stage.value !== 'drive') return
  const car = r.cars[0]
  if (!spoken && r.ticks > 55 && car.s >= 0 && car.s < 78 && r.notes.firstTurn < 0) {
    game.audio.speak(followClip)
    spoken = true
  }
  if (!releaseHint && gateTiming() === 'link') {
    game.audio.speak(releaseClip)
    releaseHint = true
  }
  if (!fanHint && car.item === '纸风车' && car.held > 126 && boost(car) === 1 && !car.charge) {
    show('风车加速 · ' + useKey.value, 66)
    fanHint = true
  }
  if (!game.calm && car.speed > 8 && r.ticks % 24 === 0) {
    const wind = car.speed * boost(car)
    whoosh(140 + wind * 9, 280 + wind * 25, 0.55, wind * 0.00087)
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
  const setup =
    stage.value === 'garage' ||
    stage.value === 'discard' ||
    stage.value === 'between' ||
    stage.value === 'protected'
  if (!setup) hud.value = status()
  view.draw(
    r,
    setup,
    time,
    game.performance.tier,
    game.calm,
    outfit.value,
    !setup ? hud.value.echo : undefined,
  )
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
    } else if (stage.value === 'drive' || stage.value === 'count') countdown()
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
    view = renderCourse(webgl.value!)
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
    (async () => {
      refreshBook()
      try {
        if (trial) await records.load()
        await game.storage.migrate(slot, upgrade)
        const data = upgrade(await game.storage.load(slot))
        if (signal.aborted) return
        if (data != null) {
          if (validEvent(data, mode, options())) {
            saved.value = data
            garage(data.race.cars[0].driver, data.race.track)
          } else stage.value = 'protected'
        }
      } catch (error) {
        if (signal.aborted) return
        console.warn('保留未能读取的赛车进度', error)
        stage.value = 'protected'
      }
      draw(0)
      focusDefault()
    })(),
  )
  pad.command = (key) => {
    if (!game.active) return
    if (book.value) menuAction(root.value!.querySelector<HTMLElement>('.kart-book')!, key)
    else if (stage.value === 'drive' || stage.value === 'count') {
      if (key === 'confirm') input.tap()
      if (key === 'use') input.use()
      if (key === 'back') pad.pause()
    } else if (stage.value === 'garage' && (key === 'left' || key === 'right')) {
      const delta = key === 'right' ? 1 : -1
      if (document.activeElement?.matches('.kart-route') && !cup) {
        choose(trackIds[(trackIds.indexOf(selected.value) + delta + trackIds.length) % trackIds.length])
        void nextTick(() => root.value?.querySelector<HTMLElement>('.kart-route')?.focus())
      } else garage(((driver.value + delta + 3) % 3) as Driver)
    } else if (key === 'back' && stage.value !== 'discard') game.home()
    else menuAction(root.value!, key)
  }
  pad.restart = abandon
  game.beforeClose(save)
  game.loop.fixed(step)
  game.loop.frame(draw)
  game.own(() => {
    stopSong()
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
    :data-track="track.id"
    :data-mode="mode"
    :data-leg="legs.length"
    :data-flying="hud.air > 0"
    :data-stars="hud.stars"
    :data-calm="game.calm"
    :data-stage="stage"
    :data-distance="hud.distance"
    :data-driver="driver"
    :data-renderer="fallback ? 'canvas' : 'three'"
    :data-device="controller.active ? 'gamepad' : keyboard ? 'keyboard' : 'touch'"
  >
    <canvas v-show="!fallback" ref="webgl" :aria-label="track.name + '三维赛道'" />
    <canvas v-show="fallback" ref="flat" :aria-label="track.name + '简化赛道'" />
    <div v-if="stage === 'protected'" class="kart-shade">
      <div class="kart-card">
        <h3>这份进度暂时打不开</h3>
        <small>进度已保留，请更新游戏后再试。</small>
        <button data-pad data-default class="kart-go" @click="game.home">回大厅</button>
      </div>
    </div>
    <div v-else-if="stage === 'garage'" class="kart-garage" :inert="!!book">
      <div class="kart-setup">
        <h1>风铃<span>小车队</span></h1>
        <button class="kart-route" data-pad @click="openBook('tracks')">
          <Postcard :track="selected" />
          <span
            ><b>{{ cup ? '溪谷 · 海湾 · 树屋' : track.name }}</b>
            <span class="kart-place"
              >{{ game.difficulty === 1 ? '轻松' : '挑战' }} ·
              {{ cup ? '3 站 · 每站 1 圈' : relay ? '每人 1 圈' : hud.laps + ' 圈' }}<i />{{
                cup ? '查看路线' : '换赛道'
              }}</span
            > </span
          ><ChevronRight />
        </button>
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
          <button
            v-if="saved"
            data-pad
            data-default
            class="kart-go kart-continue"
            aria-label="继续比赛"
            :aria-description="resumeText"
            @click="start(true)"
          >
            <span>继续比赛</span><small>{{ resumeText }}</small>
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
        <div class="kart-tools">
          <button data-pad class="kart-pedal" :aria-pressed="manual" @click="manual = !manual">
            <Gamepad2 />{{ manual ? '手动 RT' : '自动油门' }}<Settings2 />
          </button>
          <button data-pad class="kart-album" @click="openBook('album')">
            <BookOpen />旅行册 · 换装
          </button>
        </div>
        <small class="kart-padhint">{{ padLabel }}</small>
      </div>
      <div class="kart-name">
        <template v-if="trial"><Timer />{{ records.previous(selected) }}</template
        ><template v-else
          >{{ drivers[driver] }} · {{ ['向日葵号', '蓝莓号', '红枫号'][driver] }}</template
        >
      </div>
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
    <div
      v-else-if="(stage === 'result' || stage === 'between') && last"
      class="kart-shade"
      :inert="!!book"
    >
      <div class="kart-card kart-results" :class="{ series: cup || relay }">
        <div class="kart-medal">
          <Trophy />
          <template v-if="cup">{{
            stage === 'between'
              ? '第 ' + legs.length + ' 站 · 第 ' + last.places[0] + ' 名'
              : '风铃杯 · 第 ' + cupPlace + ' 名'
          }}</template>
          <template v-else-if="relay">{{
            stage === 'between' ? '孩子完成啦！换家长' : '接力完成啦！'
          }}</template>
          <template v-else-if="trial">{{ hud.time }}</template>
          <template v-else>{{ isRace ? '第 ' + hud.place + ' 名' : '顺利完赛！' }}</template>
        </div>
        <div class="kart-stats">
          <div>
            <b>{{ totals.kart_gates }} / {{ totals.kart_laps * 3 }}</b
            >穿门
          </div>
          <div>
            <b>{{ totals.kart_chains }} 次</b>接风
          </div>
          <div v-if="trial">
            <b>{{ totals.stars }} / 12</b>星星
          </div>
          <div v-else>
            <b>{{ (totals.ticks / 60).toFixed(1) }} 秒</b>用时
          </div>
        </div>
        <div v-if="cup" class="kart-points" aria-label="累计名次之和，越少越好">
          <span v-for="row of standings" :key="row.id" :class="{ mine: !row.id }"
            >{{ row.rank }} · {{ row.id ? driverLabel(r, row.id) : '我' }} <b>{{ row.score }}</b></span
          >
        </div>
        <div v-if="relay" class="kart-relay">
          <span v-for="(leg, i) of legs" :key="i"
            >{{ i ? '家长' : '孩子' }} <Bell /> {{ leg.bells }} / 3</span
          >
        </div>
        <div class="kart-results-gates" aria-label="最后一圈">
          <span
            v-for="(gate, i) in courses[last.track].gates"
            :key="gate.name"
            :class="{ hit: last.gates & (1 << i), playing: beat === i + 1 }"
          >
            <template v-if="last.marks & (1 << i)"><Feather /><Feather class="second" /></template>
            <Bell v-else />{{ gate.name
            }}{{ last.marks & (1 << i) ? '接风' : last.gates & (1 << i) ? '穿门' : '错过' }}
          </span>
        </div>
        <div v-if="hud.festival && !cup && !relay" class="kart-feats">
          <span v-if="!trial"><Star /> {{ totals.stars }} 颗</span
          ><span><Plane /> {{ totals.stunts }} 次特技</span>
          <span v-if="isRace"><Wind /> {{ totals.drafts }} 次借风</span>
          <span v-if="trial"><Timer />{{ records.previous(track.id) }}</span>
        </div>
        <p v-if="newPrize" class="kart-prize"><Star />{{ newPrize }}</p>
        <p v-else-if="!cup && !relay && !trial">
          {{ record ? '刷新纪录！ ' : '' }}单圈最多接风 {{ best }} 次
        </p>
        <small>{{
          relay
            ? '孩子先开，家长接棒。个人纪录只算孩子的一圈。'
            : cup
              ? '累计名次越小越好，同分并列。'
              : suggestion
        }}</small>
        <template v-if="stage === 'between'">
          <button class="kart-go" data-pad data-default @click="nextStage">
            {{ cup ? '下一站 · ' + track.name : '家长准备好了' }}<ChevronsRight />
          </button>
          <div class="kart-links">
            <button data-pad data-back @click="game.home"><House />保存并回大厅</button>
          </div>
        </template>
        <template v-else>
          <button data-pad data-default class="kart-go" @click="start()">
            <RotateCcw />{{
              cup
                ? '再跑三站'
                : relay
                  ? '再接力一次'
                  : trial
                    ? '再追一次'
                    : isRace
                      ? '再赛一场'
                      : '再跑一圈'
            }}
          </button>
          <div class="kart-links">
            <button data-pad @click="garage(driver)">换车</button>
            <button data-pad @click="openBook('album')"><BookOpen />旅行册</button>
            <button data-pad data-back @click="game.home"><House />回大厅</button>
          </div>
        </template>
      </div>
    </div>
    <template v-else>
      <div class="kart-position">
        <strong v-if="isRace"
          ><b>{{ hud.place }}</b> 名</strong
        >
        <strong v-else-if="trial" class="kart-clock">{{ hud.time }}</strong>
        <strong v-else class="kart-bells" aria-label="风铃门">
          <Bell
            v-for="(_, i) in track.gates"
            :key="i"
            :class="{ lit: hud.gates & (1 << i), linked: hud.marks & (1 << i) }"
          />
        </strong>
        <span v-if="trial" class="kart-comparison">{{ hud.gap }}</span>
        <span v-else
          ><Flag />
          {{
            cup
              ? legs.length + 1 + ' / 3 站'
              : relay
                ? legs.length
                  ? '家长'
                  : '孩子'
                : hud.lap + ' / ' + hud.laps + ' 圈'
          }}</span
        >
      </div>
      <div class="kart-speed" :class="{ fast: hud.boost }">
        <ChevronsRight v-if="hud.linked" aria-label="接风" /><ChevronRight
          v-else-if="hud.wind"
          aria-label="风铃加速"
        />
        <b>{{ hud.speed }}</b> km/h
      </div>
      <div class="kart-collection" v-if="hud.festival">
        <Star /><b :key="hud.stars" :class="{ gained: hud.stars && !game.calm }">{{ hud.stars }}</b>
        <i v-for="n in 3" :key="n" :class="{ lit: n <= hud.stars % 3 }" />
        <template v-if="hud.magnet"><Magnet />{{ Math.ceil(hud.magnet / 60) }}</template>
      </div>
      <div v-if="hud.draft" class="kart-draft">
        <Wind /><b :style="{ width: (hud.draft / draftTicks) * 100 + '%' }" />
      </div>
      <div class="kart-meter">
        <i :style="{ width: hud.progress * 100 + '%' }" />
        <span
          v-if="hud.echo"
          class="kart-echo"
          :style="{ left: (hud.echo.s / track.length) * 100 + '%' }"
          aria-label="个人最佳进度"
        />
        <b
          v-for="(g, i) of track.gates"
          :key="i"
          :class="{ lit: hud.gates & (1 << i) }"
          :style="{ left: (g.s / track.length) * 100 + '%' }"
        />
      </div>
      <div v-if="stage === 'count'" class="kart-count" :class="{ wait: controller.waiting }">
        {{ controller.waiting ? '请松开按键和摇杆' : phase }}
        <small v-if="hud.start && !controller.waiting" :class="{ primed }"
          ><Rocket />{{
            primed
              ? '冲刺就绪！'
              : (phase === 1 ? '现在' : '看到 1 ') + (controller.active || keyboard ? tapKey : '点冲刺')
          }}</small
        >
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
      <div v-if="hud.charge" class="kart-charge" :style="hud.tail" :class="{ full: hud.link }">
        <Feather /><i><b :style="{ width: (hud.charge / readyTicks) * 100 + '%' }" /></i><Feather />
      </div>
      <div v-if="hud.recovery" class="kart-kite">🪁</div>
      <button
        class="kart-steer"
        :class="{
          compact: controller.active,
          braking,
          teaching: !controller.active && !hud.turnTaught && hud.distance < 78,
        }"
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
        :class="{
          pad: controller.active,
          attention:
            (hud.item === '叶伞' && hud.warning) || hud.aim || (hud.item === '纸风车' && !hud.boost),
        }"
        :disabled="!hud.item || stage !== 'drive' || controller.active"
        :aria-label="hud.item ? '使用' + hud.item : '等待补给'"
        @click="input.use"
      >
        <ItemIcon :item="hud.item" />
        <span v-if="hud.reserve" class="kart-pocket" :aria-label="'备用' + hud.reserve"
          ><ItemIcon :item="hud.reserve"
        /></span>
        <small v-if="controller.active || keyboard">{{ controller.active ? 'LB' : 'X' }}</small>
      </button>
      <button
        v-if="!controller.active"
        class="kart-drift"
        :class="{
          holding: drift,
          ready: !hud.hold && hud.charge >= readyTicks,
          fly: hud.air,
          now: stage === 'count' && phase === 1 && hud.start,
        }"
        data-bind="drift"
        v-on="input.events"
        :aria-label="stage === 'count' && hud.start ? '起步冲刺' : hud.air ? '空中特技' : '按住漂移'"
      >
        <Rocket v-if="stage === 'count' && hud.start" /><Sparkles v-else-if="hud.air" />
        <svg v-else viewBox="0 0 56 32">
          <path d="M7 28C7 10 19 9 46 9M18 28C18 20 22 19 32 19M39 2L48 9L39 16" />
        </svg>
        {{
          stage === 'count' && hud.start
            ? '冲刺'
            : hud.air
              ? '特技'
              : hud.hold
                ? '按住'
                : hud.charge >= readyTicks
                  ? '松手'
                  : '漂移'
        }}
      </button>
      <div v-else class="kart-padkeys">
        <span><b>A</b> {{ stage === 'count' && hud.start ? '冲刺' : hud.air ? '特技' : '漂移' }}</span
        ><span>LT 刹车{{ manual ? ' · RT 油门' : '' }}</span>
      </div>
    </template>
    <TravelBook
      v-if="book"
      :page="book"
      :current="selected"
      :cup="cup"
      :earned="earned"
      :outfit="outfit"
      @choose="choose"
      @wear="wear"
      @close="openBook(null)"
    />
  </div>
</template>
