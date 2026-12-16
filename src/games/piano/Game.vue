<script setup lang="ts">
import { useGame } from '../../sdk'
import { ref } from 'vue'
import { colors } from '../../sdk'
import Animal from '../../Animal.vue'
const game = useGame()

const n = ref(0)
function key(i: number) {
  n.value++
  game.audio.note([262, 294, 330, 349, 392, 440, 494][i], 1.1)
}
</script>
<template>
  <div class="center">
    <Animal kind="cat" :key="n" style="height: 25%; animation: jump 0.32s" />
    <div class="keys">
      <button
        v-for="(c, i) in colors"
        :key="c"
        :style="{ backgroundColor: c }"
        @pointerdown="key(i)"
        @pointerenter="(e) => e.buttons && e.pointerType === 'mouse' && key(i)"
      >
        {{ ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'][i] }}
      </button>
    </div>
  </div>
</template>
<style scoped>
.keys {
  display: flex;
  width: 95%;
  height: 65%;
  gap: 0.7vw;
}
.keys button {
  flex: 1;
  border-radius: 2vw;
  box-shadow:
    inset 0 -12px #0002,
    0 5px #fff;
  font-size: 4vw;
  color: white;
  padding-top: 23dvh;
  border: 3px solid white;
}
.keys button:active {
  translate: 0 7px;
  filter: brightness(1.16);
}
</style>
