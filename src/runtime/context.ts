import { inject, type InjectionKey } from 'vue'
import { GameClock } from './GameClock'
import { GameLoop } from './GameLoop'
import { ResourceScope } from './ResourceScope'
import { assets } from '../sdk/assets'
import { input } from '../sdk/input'
import { note, speak, silence, play } from '../sdk/audio'
import { storage, badge } from '../core/storage'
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
    pause()
    loop.destroy()
    clock.destroy()
    scope.destroy()
  }
  return {
    signal,
    progressSlot: 'progress',
    own: scope.own,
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
    get words() {
      return profile.words as readonly string[]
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
