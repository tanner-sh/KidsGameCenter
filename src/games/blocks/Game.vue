<script setup lang="ts">
import { useGame } from '../../sdk'
import { ref, onMounted, onUnmounted } from 'vue'
import * as T from 'three'
import { Eraser, RotateCw } from '@lucide/vue'
import { colors } from '../../sdk'
import { renderer3D } from '../../engines/three'
const game = useGame()

const el = ref<HTMLCanvasElement>(),
  ink = ref(colors[0]),
  fallback = ref(false)
const scene = new T.Scene(),
  camera = new T.OrthographicCamera(-5, 5, 5, -5, 0.1, 80)
const cube = new T.BoxGeometry(0.95, 0.95, 0.95),
  base = new T.BoxGeometry(0.97, 0.2, 0.97)
const materials = ['#fff8da', ...colors].map((color) => new T.MeshStandardMaterial({ color }))
const cells: string[][] =
  game.storage.read<string[][]>() || Array.from({ length: 25 }, () => [] as string[])
const stacks = ref(cells),
  ray = new T.Raycaster()
let renderer: T.WebGLRenderer | undefined,
  observer: ResizeObserver | undefined,
  angle = 0.65
function add(id: number, layer: number, color = '') {
  const block = new T.Mesh(layer ? cube : base, materials[colors.indexOf(color) + 1])
  block.position.set((id % 5) - 2, layer ? layer - 0.5 : -0.1, Math.floor(id / 5) - 2)
  block.userData.id = id
  scene.add(block)
}
function render() {
  if (!renderer) return
  const w = el.value!.clientWidth,
    h = el.value!.clientHeight
  if (!w || !h) return
  if (
    el.value!.width !== Math.floor(w * renderer.getPixelRatio()) ||
    el.value!.height !== Math.floor(h * renderer.getPixelRatio())
  )
    renderer.setSize(w, h, false)
  const s = 4.45 * Math.max(1, h / w)
  camera.left = (-s * w) / h
  camera.right = (s * w) / h
  camera.top = s
  camera.bottom = -s
  camera.position.set(10 * Math.sin(angle), 11, 10 * Math.cos(angle))
  camera.lookAt(0, 1.5, 0)
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)
}
function change(id: number) {
  const stack = stacks.value[id]
  if (!ink.value) stack.pop()
  else if (stack.length < 4) stack.push(ink.value)
  void game.storage.save('progress', stacks.value)
  game.audio.note(380 + stack.length * 110)
  if (fallback.value) return
  scene.remove(...scene.children.filter((b) => b.userData.id === id))
  add(id, 0)
  stack.forEach((color, i) => add(id, i + 1, color))
  render()
}
function tap(e: PointerEvent) {
  const c = el.value!
  ray.setFromCamera(
    new T.Vector2((e.offsetX / c.clientWidth) * 2 - 1, 1 - (e.offsetY / c.clientHeight) * 2),
    camera,
  )
  const hit = ray.intersectObjects(scene.children)[0]
  if (hit) change(hit.object.userData.id)
}
onMounted(() => {
  try {
    renderer = renderer3D(game, el.value!, () => {
      observer?.disconnect()
      fallback.value = true
      renderer = undefined
    })
  } catch {
    fallback.value = true
    return
  }

  const sun = new T.DirectionalLight(0xfff8de, 2.3)
  sun.position.set(4, 8, -2)
  scene.add(sun, new T.HemisphereLight(0xffffff, 0xc2afff, 1.7))
  cells.forEach((stack, id) => {
    add(id, 0)
    stack.forEach((color, i) => add(id, i + 1, color))
  })
  observer = new ResizeObserver(render)
  observer.observe(el.value!)
  render()
})
onUnmounted(() => {
  observer?.disconnect()
  cube.dispose()
  base.dispose()
  materials.forEach((m) => m.dispose())
})
</script>
<template>
  <div class="center">
    <canvas
      v-if="!fallback"
      ref="el"
      @pointerdown="tap"
      style="width: 100%; height: calc(100% - 90px)"
    />
    <div v-else class="squares">
      <button
        v-for="(stack, i) in stacks"
        :style="{ background: stack.at(-1) || 'white' }"
        @click="change(i)"
      >
        {{ stack.length || '' }}
      </button>
    </div>
    <div class="tools">
      <button
        v-for="c in colors"
        :class="{ pick: ink === c }"
        :style="{ background: c }"
        @click="ink = c"
        aria-label="积木颜色"
      />
      <button :class="{ pick: !ink }" @click="ink = ''" aria-label="擦除"><Eraser /></button
      ><button
        v-if="!fallback"
        @click="
          () => {
            angle += Math.PI / 2
            render()
          }
        "
        aria-label="转动"
      >
        <RotateCw />
      </button>
    </div>
  </div>
</template>
<style scoped>
.tools {
  display: flex;
  gap: 1vw;
}
.tools button {
  width: min(9vw, 60px);
  aspect-ratio: 1;
  border: 3px solid white;
  border-radius: 50%;
  background: white;
  display: grid;
  place-items: center;
}
.pick {
  outline: 4px solid #80492a;
}
.squares {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  width: min(80vw, 60dvh);
  gap: 4px;
  margin: 15px;
}
.squares button {
  aspect-ratio: 1;
}
</style>
