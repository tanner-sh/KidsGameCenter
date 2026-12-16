import { inject, type InjectionKey } from 'vue'
import { GameClock } from './GameClock'
import { GameLoop } from './GameLoop'
import { ResourceScope } from './ResourceScope'
import { assets } from '../sdk/assets'
import { input } from '../sdk/input'
import { note, speak, silence, play } from '../sdk/audio'
import { storage, badge } from '../core/storage'
import { roundTracker } from '../core/growth'
import { profile } from '../core/profile'
import type { Game } from '../core/registry'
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
export function context(game: Game, difficulty: number) {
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
  const viewport: Viewport = { width: 0, height: 0 }
  const beforeClose = new Set<() => void>()
  const child = profile.id
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const round = roundTracker(game.id, clock, signal)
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
        try {
          save()
        } catch (e) {
          console.error(e)
        }
      }
    beforeClose.clear()
    pause()
    loop.destroy()
    clock.destroy()
    scope.destroy()
  }
  return {
    signal,
    progressSlot: 'progress',
    own: scope.own,
    beforeClose: (fn: () => void) => beforeClose.add(fn),
    round,
    get settings() {
      return profile.options[game.id]
    },
    get assist() {
      return profile.options[game.id]?.assist !== false
    },
    get competition() {
      return profile.options[game.id]?.competition !== false
    },
    get calm() {
      return !!profile.options[game.id]?.calm || reduced.matches
    },
    difficulty,
    game,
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
