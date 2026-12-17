import { ref, type Ref } from 'vue'
import type { GameContext } from '../../sdk'
import type { PlayerView } from './Board.vue'
import type { LudoState } from './types'
import * as L from '../../../shared/ludo.mjs'
import { promptVoice } from '../../sdk/audio'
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
  voiceCue,
} from './sfx'

export function usePlayback(
  game: GameContext,
  fast: Ref<boolean>,
  state: Ref<LudoState | null>,
  {
    persist,
    handleDone,
    clearTimers,
    updateTurnPrompt,
    scheduleTurnHelpers,
  }: {
    persist: () => void
    handleDone: (s: LudoState) => void
    clearTimers: () => void
    updateTurnPrompt: () => void
    scheduleTurnHelpers: () => void
  },
) {
  const displayPlayers = ref<PlayerView[]>([])
  const diceFace = ref(6)
  const rolling = ref(false)
  const animating = ref(false)
  const nudge = ref(false)
  const banner = ref('点骰子，出发去太空站！')
  const toast = ref('')
  const bumping = ref<string | null>(null)
  const boosting = ref<string | null>(null)
  let toastTimer: (() => void) | undefined

  let epoch = 0
  function cancelAnimation() {
    epoch++
    toastTimer?.()
    clearTimers()
    rolling.value = animating.value = false
    bumping.value = boosting.value = null
    toast.value = ''
  }
  function showToast(text: string, ms = 1700) {
    toastTimer?.()
    toast.value = text
    toastTimer = game.clock.delay(() => {
      toast.value = ''
    }, ms)
  }

  function wait(ms: number) {
    if (game.calm) ms = 25
    else if (game.flag('fast') || (fast.value && state.value?.players.some((p) => p.ai))) ms *= 0.35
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
      if (game.signal.aborted) return
      if (ev.t === 'support' || ev.t === 'linked') {
        magicSfx()
        showToast(
          ev.t === 'linked'
            ? '⭐ 能量点亮，可以送给伙伴了！'
            : next.players[ev.p].name + ' 送出' + (ev.kind === 'shield' ? '护盾' : '推进星'),
        )
        await wait(320)
        if (epoch !== token || game.signal.aborted) return
      } else if (ev.t === 'boostReady') {
        magicSfx()
        showToast('⚡ 超级推进已开启！必出 4–6 点！')
        banner.value = '超级推进就绪，点骰子起飞！'
        await wait(320)
        if (epoch !== token || game.signal.aborted) return
      } else if (ev.t === 'roll') {
        rolling.value = true
        for (let i = 0; i < 6; i++) {
          diceFace.value = 1 + ((i + ev.n) % 6)
          diceTick(i)
          await wait(65)
          if (epoch !== token || game.signal.aborted) return
        }
        rolling.value = false
        diceFace.value = ev.n
        diceLand(ev.n)
        const who = next.players[ev.p]?.name || ''
        banner.value = ev.super ? `⚡ ${who} 超级掷出了 ${ev.n}！` : `${who} 掷出了 ${ev.n}！`
        if (!prev?.players[ev.p].ai && !game.calm) promptVoice(ev.n + '点')
        await wait(240)
        if (epoch !== token || game.signal.aborted) return
      } else if (ev.t === 'takeoff') {
        takeoffSfx()
        if (displayPlayers.value[ev.p]) displayPlayers.value[ev.p].pos[ev.i] = 0
        banner.value = '小飞船发射起飞，获得 +1 ⚡！'
        await wait(320)
        if (epoch !== token || game.signal.aborted) return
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
            if (epoch !== token || game.signal.aborted) return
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
        if (epoch !== token || game.signal.aborted) return
        boosting.value = null
      } else if (ev.t === 'fly') {
        boostSfx()
        voiceCue('combo')
        boosting.value = `${ev.p}-${ev.i}`
        if (displayPlayers.value[ev.p]) displayPlayers.value[ev.p].pos[ev.i] = ev.to
        showToast('🌀 虫洞大飞跃！咻——')
        banner.value = '穿过太空虫洞啦！'
        await wait(460)
        if (epoch !== token || game.signal.aborted) return
        boosting.value = null
      } else if (ev.t === 'star') {
        magicSfx()
        showToast('⚡ 收集到能量星 +1！', 1300)
        await wait(280)
        if (epoch !== token || game.signal.aborted) return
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
        if (epoch !== token || game.signal.aborted) return
        boosting.value = null
      } else if (ev.t === 'highfive') {
        highFiveSfx()
        voiceCue('great')
        boosting.value = `${ev.p}-${ev.i}`
        showToast('🤝 亲子太空击掌！双方 +1 ⚡ 且前进 +2 格！')
        if (displayPlayers.value[ev.p]) displayPlayers.value[ev.p].pos[ev.i] = ev.to
        await wait(480)
        if (epoch !== token || game.signal.aborted) return
        boosting.value = null
      } else if (ev.t === 'shieldBlock') {
        magicSfx()
        showToast('🛡️ 能量护盾挡住了碰碰船！')
        await wait(420)
        if (epoch !== token || game.signal.aborted) return
      } else if (ev.t === 'capture') {
        bumpSfx()
        bumping.value = `${ev.victim}-${ev.k}`
        showToast('💫 哎呀碰碰船，飞回停机坪啦！')
        await wait(340)
        if (epoch !== token || game.signal.aborted) return
        if (displayPlayers.value[ev.victim]) displayPlayers.value[ev.victim].pos[ev.k] = L.HANGAR
        await wait(240)
        if (epoch !== token || game.signal.aborted) return
        bumping.value = null
      } else if (ev.t === 'bounced') {
        bumpSfx()
        bumping.value = `${ev.p}-${ev.i}`
        showToast('🛡️ 遇到双飞船护盾，弹回停机坪啦！')
        await wait(360)
        if (epoch !== token || game.signal.aborted) return
        if (displayPlayers.value[ev.p]) displayPlayers.value[ev.p].pos[ev.i] = L.HANGAR
        bumping.value = null
      } else if (ev.t === 'goal') {
        goalSfx()
        voiceCue('great')
        showToast('🎉 一架小飞船回到太空站啦！')
        await wait(460)
        if (epoch !== token || game.signal.aborted) return
      } else if (ev.t === 'pass') {
        banner.value = '没有能飞的船，换下一位！'
        await wait(360)
        if (epoch !== token || game.signal.aborted) return
      } else if (ev.t === 'triple') {
        banner.value = '连掷三个 6，休息一回合！'
        await wait(440)
        if (epoch !== token || game.signal.aborted) return
      } else if (ev.t === 'again') {
        voiceCue('again')
        banner.value = '奖励再掷一次！'
        await wait(240)
        if (epoch !== token || game.signal.aborted) return
      }
    }

    syncDisplay(next)
    animating.value = false

    if (next.phase === 'done') return

    updateTurnPrompt()
    scheduleTurnHelpers()
  }

  return {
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
  }
}
