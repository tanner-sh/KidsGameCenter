<script setup lang="ts">
import { useGame } from '../../sdk'
import { ref } from 'vue'
import { ChevronLeft, ChevronRight, Volume2 } from '@lucide/vue'
import Animal from '../../Animal.vue'
const game = useGame()

const seen = new Set<string>()
const p = game
const index = ref(0)
function read(dir = 0) {
  index.value = (index.value + dir + p.words.length) % p.words.length
  seen.add(p.words[index.value])
  if (seen.size >= p.words.length) game.achievements.emit('识字小苗')
  game.audio.speak(p.words[index.value])
}
</script>
<template>
  <div class="center">
    <button class="flash" @click="read()">
      <Animal :kind="p.avatar" />{{ p.words[index] }}<Volume2 />
    </button>
    <div class="actions">
      <button class="circle" @click="read(-1)" aria-label="上一张"><ChevronLeft /></button
      >{{ index + 1 }} / {{ p.words.length
      }}<button class="circle" @click="read(1)" aria-label="下一张"><ChevronRight /></button>
    </div>
  </div>
</template>
<style scoped>
.flash {
  width: min(80vw, 74dvh);
  height: 65%;
  overflow-wrap: anywhere;
  background: white;
  border-radius: 35px;
  box-shadow: 0 7px #e2a7b4;
  margin-bottom: 28px;
  font-size: clamp(26px, 7vmin, 72px);
}
.flash svg {
  margin: 0 auto 8px;
  height: 28%;
}
.flash .lucide {
  height: 36px;
  margin-top: 18px;
  color: #ff9447;
}
</style>
