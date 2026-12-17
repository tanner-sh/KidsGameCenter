<script setup lang="ts">
import {
  ref,
  shallowRef,
  provide,
  onMounted,
  onBeforeUnmount,
  onErrorCaptured,
  watch,
  nextTick,
  type Component,
} from 'vue'
import { context, contextKey, type GameInstance, type Launch } from './context'
import type { Game } from '../core/registry'
import { load } from '../engines/entries'
import { remember } from '../offline'
const props = defineProps<{ game: Game; launch: Launch; level: number; paused: boolean }>()
const emit = defineEmits<{ ready: []; failed: []; home: [] }>()
const root = ref<HTMLElement>(),
  view = shallowRef<Component>()
const ctx = context(props.game, props.level, props.launch, () => emit('home'))
provide(contextKey, ctx)
ctx.loop.onError = ctx.clock.onError = fail
defineExpose({ progressSlot: () => ctx.progressSlot })
let instance: GameInstance | undefined,
  started = false,
  initialized = false
function fail(e: unknown) {
  if (ctx.signal.aborted) return
  console.error(e)
  ctx.destroy()
  view.value = undefined
  emit('failed')
}
onErrorCaptured((e) => {
  fail(e)
  return false
})
function update() {
  if (!initialized || ctx.signal.aborted) return
  if (props.paused) {
    if (ctx.active) {
      ctx.pause()
      instance?.pause()
    }
  } else if (!ctx.active) {
    ctx.resume()
    if (started) instance?.resume()
    else {
      started = true
      instance?.start()
    }
  }
}
watch(
  () => props.paused,
  () => {
    try {
      update()
    } catch (e) {
      fail(e)
    }
  },
  { flush: 'sync' },
)
onMounted(async () => {
  const start = performance.now()
  const el = root.value!
  const resize = () => {
    ctx.viewport.width = el.clientWidth
    ctx.viewport.height = el.clientHeight
    if (!initialized || ctx.signal.aborted) return
    try {
      instance?.resize(ctx.viewport)
    } catch (e) {
      fail(e)
    }
  }
  const observer = new ResizeObserver(resize)
  observer.observe(el)
  ctx.own(() => observer.disconnect())
  resize()
  try {
    const entry = await load(props.game.id)
    if (ctx.signal.aborted) {
      entry.instance?.destroy()
      return
    }
    if (entry.instance) {
      const game = (instance = entry.instance)
      ctx.own(() => game.destroy())
      await game.preload?.()
      ctx.signal.throwIfAborted()
      await game.init(el, ctx)
    } else {
      view.value = entry.view
      await nextTick()
    }
    await ctx.ready()
    if (ctx.signal.aborted) return
    initialized = true
    resize()
    update()
    el.dataset.loadMs = String(Math.round(performance.now() - start))
    el.dataset.engine = props.game.engine
    ctx.clock.every(() => {
      el.dataset.fps = String(ctx.loop.fps)
      el.dataset.quality = String(ctx.loop.tier)
    }, 1000)
    emit('ready')
    void remember(props.game.id)
  } catch (e) {
    fail(e)
  }
})
onBeforeUnmount(() => {
  try {
    if (started && !ctx.signal.aborted) instance?.finish?.()
  } finally {
    ctx.destroy()
  }
})
</script>
<template>
  <div ref="root" class="game-host" :class="{ frozen: paused }">
    <component v-if="view" :is="view" :paused="paused" :level="level" />
  </div>
</template>
<style>
.game-host {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.game-host.frozen * {
  animation-play-state: paused !important;
}
</style>
