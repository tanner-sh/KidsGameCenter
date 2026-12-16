import type { Component } from 'vue'
import type { GameInstance } from '../runtime/context'
const vueGames = import.meta.glob<{ default: Component }>('../games/*/Game.vue')
const native = import.meta.glob<{ default: () => GameInstance }>('../games/*/index.ts')
export async function load(id: string) {
  const factory = native['../games/' + id + '/index.ts']
  if (factory) return { instance: (await factory()).default() }
  return { view: (await vueGames['../games/' + id + '/Game.vue']()).default }
}
