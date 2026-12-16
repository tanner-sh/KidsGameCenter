<script setup lang="ts">
import { useGame } from '../../sdk'
import { computed, ref } from 'vue'
import Animal from '../../Animal.vue'
import { animals, type PlayProps } from '../../sdk'
const game = useGame()

const doc = document
const p = defineProps<PlayProps>(),
  cols = p.level === 1 ? 2 : 3,
  n = cols * 2
const pieces = ref<number[]>([]),
  selected = ref(-1),
  kind = ref(0)
const solved = computed(() => pieces.value.every((x, i) => x === i))
const data = game.storage.read<{ pieces: number[]; kind: number }>()
function shuffle() {
  void game.storage.save('progress', null)
  kind.value = (kind.value + 1) % animals.length
  pieces.value = Array.from({ length: n }, (_, i) => i)
  for (let i = 0; i < (cols === 2 ? 1 : 4); i++) swap(i, i + 1 + Math.floor(Math.random() * (n - i - 1)))
}
function swap(i: number, j: number) {
  const a = pieces.value
  ;[a[i], a[j]] = [a[j], a[i]]
}
if (data) {
  pieces.value = data.pieces
  kind.value = data.kind
} else shuffle()
function tap(i: number) {
  if (solved.value) return
  if (selected.value < 0) selected.value = i
  else {
    swap(i, selected.value)
    selected.value = -1
  }
  void game.storage.save('progress', { pieces: pieces.value, kind: kind.value })
  if (solved.value) game.achievements.emit('拼图小能手')
  game.audio.note(solved.value ? 960 : 540)
}
</script>
<template>
  <div class="center">
    <div class="puzzle" :style="{ '--n': cols }">
      <button
        v-for="(x, i) in pieces"
        :key="i"
        :class="{ focus: selected === i, solved }"
        @click="tap(i)"
        @pointerup="
          (e) => {
            const t = doc.elementFromPoint(e.clientX, e.clientY)?.closest('button')
            if (!solved && t?.dataset.pos && Number(t.dataset.pos) !== i) {
              e.preventDefault()
              selected = i
              tap(Number(t.dataset.pos))
            }
          }
        "
        :data-pos="i"
      >
        <Animal
          :kind="animals[kind]"
          :style="{ left: -(x % cols) * 100 + '%', top: -Math.floor(x / cols) * 100 + '%' }"
        />
      </button>
    </div>
    <button class="primary" style="margin-top: 16px" @click="solved ? shuffle() : null">
      {{ solved ? '好棒！再拼一个' : '点两块交换位置' }}
    </button>
  </div>
</template>
<style scoped>
.puzzle {
  width: min(85vw, 63dvh);
  aspect-ratio: 1;
  display: grid;
  grid-template-columns: repeat(var(--n), 1fr);
  grid-template-rows: 1fr 1fr;
  border: 6px solid white;
  border-radius: 24px;
  overflow: hidden;
}
.puzzle button {
  position: relative;
  overflow: hidden;
  background: #fffbdf;
  outline: 2px dashed #b89570;
}
.puzzle .solved {
  outline: none;
}
.puzzle .focus {
  background: #ffcc56;
}
.puzzle svg {
  position: absolute;
  width: calc(var(--n) * 100%);
  height: 200%;
}
</style>
