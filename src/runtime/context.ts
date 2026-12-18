import { inject, shallowReactive, type InjectionKey } from 'vue'
import { track } from '../updates/barrier'
import { GameClock } from './GameClock'
import { GameLoop } from './GameLoop'
import { ResourceScope } from './ResourceScope'
import { assets } from '../sdk/assets'
import { input } from '../sdk/input'
import { note, speak, silence, play } from '../sdk/audio'
import { storage, badge, hasBadge } from '../core/storage'
import { roundTracker } from '../core/growth'
import { profile, offline } from '../core/profile'
import { setting, type Game } from '../core/registry'
export type Viewport = { width: number; height: number }
export interface GameInstance {
  preload?(): Promise<void>
  init(element: HTMLElement, ctx: GameContext): Promise<void> | void
  start(): void
  pause(): void
  resume(): void
  resize(viewport: Viewport): void
  finish?(): void
  destroy(): void
}
export type Launch = { mode: string; gesture: boolean }
export function context(game: Game, difficulty: number, launch: Launch, home: () => void) {
  const scope = new ResourceScope(),
    clock = new GameClock(),
    loop = new GameLoop()
  const signal = scope.signal
  let running = false
  let playback = new AbortController()
  loop.target = game.performance.targetFPS
  loop.fallback = game.performance.fallbackFPS
  const pointers = input(signal, () => running)
  const library = assets(scope)
  const loading: Promise<unknown>[] = []
  const viewport = shallowReactive<Viewport>({ width: 0, height: 0 })
  const beforeClose = new Set<() => void>()
  const child = profile.id
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const round = roundTracker(game, clock, signal)
  const pause = () => {
    if (!running) return
    running = false
    playback.abort()
    clock.pause()
    loop.pause()
    pointers.clear()
    silence()
  }
  const resume = () => {
    if (signal.aborted || running) return
    running = true
    playback = new AbortController()
    clock.resume()
    loop.resume()
  }
  const destroy = () => {
    if (signal.aborted) return
    if (child === profile.id)
      for (const save of beforeClose) {
        void track(async () => {
          await save()
        }).catch((e) => console.error(e))
      }
    beforeClose.clear()
    pause()
    loop.destroy()
    clock.destroy()
    scope.destroy()
  }
  const flag = (key: string) => setting(game, profile.options[game.id], key)
  return {
    launch,
    home,
    flag,
    playerId: child,
    get playerName() {
      return profile.name
    },
    get cameraAllowed() {
      return profile.camera
    },
    get offline() {
      return offline.value
    },
    signal,
    progressSlot: 'progress',
    own: scope.own,
    beforeClose: (fn: () => void) => beforeClose.add(fn),
    round,
    get settings() {
      return profile.options[game.id]
    },
    get assist() {
      return flag('assist')
    },
    get competition() {
      return flag('competition')
    },
    get calm() {
      return flag('calm') || reduced.matches
    },
    difficulty,
    game,
    manifest: game,
    clock,
    loop,
    performance: loop,
    viewport,
    get active() {
      return running
    },
    get avatar() {
      return profile.avatar
    },
    audio: {
      note(freq?: number, duration?: number) {
        if (running) note(freq, duration)
      },
      speak(text: string) {
        if (running) speak(text)
      },
      async play(url: string) {
        const token = playback.signal
        const blob = await library.load(url)
        if (running && !token.aborted) await play(blob, token)
      },
    },
    input: pointers,
    assets: library,
    storage: storage(game, difficulty, signal),
    storageForLevel: (level: number) => storage(game, level, signal),
    achievements: {
      has(label: string) {
        if (signal.aborted || child !== profile.id || !game.achievements.includes(label)) return false
        return hasBadge(label)
      },
      emit(label: string) {
        if (!signal.aborted && game.achievements.includes(label)) badge(label)
      },
    },
    defer(task: Promise<unknown>) {
      loading.push(task)
    },
    ready: () => Promise.all(loading),
    pause,
    resume,
    destroy,
  }
}
export type GameContext = ReturnType<typeof context>
export const contextKey: InjectionKey<GameContext> = Symbol('game')
export function useGame() {
  const ctx = inject(contextKey)
  if (!ctx) throw Error('缺少游戏容器')
  return ctx
}
