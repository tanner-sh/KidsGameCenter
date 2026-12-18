<script setup lang="ts">
import { computed } from 'vue'
import { Hand, Pointer, Leaf, Trophy, Rocket, Sparkles } from '@lucide/vue'
import { type Game, type GameMode } from './core/registry'
import { downloaded, packLabel } from './offline'
const props = defineProps<{ game: Game; mode?: GameMode; competition: boolean; camera: boolean }>()
const emit = defineEmits<{ select: [id: string]; launch: [gesture: boolean] }>()
const lobby = computed(() => props.game.lobby)
const modes = computed(() => lobby.value.modes || [])
const icons = { space: Rocket, garden: Pointer, neon: Sparkles, ocean: Sparkles }
</script>
<template>
  <article
    class="game-card"
    :class="'card-' + lobby.theme"
    :data-game="game.id"
    :data-pad-game="game.input.includes('gamepad') || undefined"
  >
    <div class="card-head">
      <span class="card-emoji" aria-hidden="true">{{ lobby.icon }}</span>
      <div>
        <h2>{{ game.name }}</h2>
        <small v-if="game.offline" class="pack-state" :class="{ cached: downloaded.includes(game.id) }">
          {{ packLabel(game.id) }}
        </small>
        <p class="card-sub">{{ mode?.hint || game.hint }}</p>
      </div>
    </div>
    <div v-if="lobby.tags.length" class="game-tags">
      <span v-for="tag in lobby.tags" :key="tag">{{ tag }}</span>
    </div>
    <template v-for="(group, index) in [modes.slice(0, 2), modes.slice(2)]" :key="index">
      <div v-if="group.length" :class="index === 0 ? 'modes' : 'missions'">
        <template v-for="item in group" :key="item.id">
          <button
            v-if="!item.competitive || competition"
            :aria-pressed="mode?.id === item.id"
            @click="emit('select', item.id)"
          >
            <component v-if="index === 0" :is="item.competitive ? Trophy : Leaf" />
            {{ item.name }}
          </button>
        </template>
      </div>
    </template>
    <div class="choices">
      <button
        class="tile"
        :data-default="game.input.includes('gamepad') || undefined"
        :class="lobby.theme + '-launch'"
        @click="emit('launch', false)"
      >
        <component :is="icons[lobby.theme]" />{{ lobby.action }}
      </button>
      <button v-if="camera && lobby.gestureAction" class="air" @click="emit('launch', true)">
        <Hand />{{ lobby.gestureAction }}
      </button>
    </div>
  </article>
</template>
<style scoped>
button {
  pointer-events: auto;
}
.modes,
.choices,
.modes button,
.choices button {
  display: flex;
  align-items: center;
  justify-content: center;
}
.game-card {
  container-type: inline-size;
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: clamp(10px, 1.4vmin, 16px);
  padding: clamp(16px, 2.5vmin, 26px);
  border-radius: 30px;
  border: 3px solid rgba(255, 255, 255, 0.85);
  box-shadow: 0 14px 32px rgba(17, 76, 66, 0.18);
  text-align: left;
}
.card-garden {
  background: linear-gradient(155deg, rgba(255, 252, 232, 0.94), rgba(220, 255, 236, 0.92));
  color: #134a3a;
}
.card-space {
  background: radial-gradient(circle at 82% 18%, #283d8f 0%, #141e4d 58%, #0b1029 100%);
  border-color: rgba(255, 209, 71, 0.72);
  color: #f4f7ff;
  box-shadow: 0 16px 36px rgba(11, 16, 41, 0.36);
}
.card-neon {
  background: radial-gradient(circle at 18% 16%, #2b1566 0%, #111848 56%, #070b1f 100%);
  border-color: rgba(56, 245, 255, 0.72);
  color: #f4f7ff;
  box-shadow: 0 16px 36px rgba(7, 11, 31, 0.42);
}
.card-ocean {
  background: radial-gradient(circle at 82% 14%, #0284c7 0%, #075985 52%, #062f54 100%);
  border-color: rgba(125, 211, 252, 0.8);
  color: #f0f9ff;
  box-shadow: 0 16px 36px rgba(6, 47, 84, 0.38);
}
.card-head {
  display: flex;
  align-items: center;
  gap: 14px;
}
.card-head > div {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 12px;
  flex: 1;
}
.card-emoji {
  width: 60px;
  height: 60px;
  border-radius: 20px;
  display: grid;
  place-items: center;
  font-size: 34px;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.65);
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.08);
}
.card-space .card-emoji {
  background: rgba(255, 209, 71, 0.18);
  border: 2px solid rgba(255, 209, 71, 0.4);
}
.card-neon .card-emoji {
  background: rgba(56, 245, 255, 0.18);
  border: 2px solid rgba(56, 245, 255, 0.48);
}
.card-ocean .card-emoji {
  background: rgba(125, 211, 252, 0.22);
  border: 2px solid rgba(125, 211, 252, 0.52);
}
.game-card h2 {
  margin: 0;
  font-size: clamp(22px, 3.2vmin, 30px);
  font-weight: 900;
}
.card-space h2 {
  color: #ffe066;
}
.card-neon h2 {
  color: #38f5ff;
}
.card-ocean h2 {
  color: #7dd3fc;
}
.pack-state {
  color: inherit;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 700;
}
.pack-state::before {
  content: '';
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.5;
}
.pack-state.cached::before {
  background: #19ba79;
  opacity: 1;
}
.card-sub {
  width: 100%;
  margin: 4px 0 0;
  font-size: clamp(13px, 1.9vmin, 16px);
  opacity: 0.86;
}
.game-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.game-tags span {
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.11);
  color: #dbe6ff;
  font-size: 0.88rem;
  font-weight: 700;
}
.card-garden .game-tags span {
  color: #185845;
  background: #d1f4dc;
}
.missions {
  display: flex;
  gap: 5px;
  width: 100%;
  flex-wrap: wrap;
}
.missions button {
  flex: 1;
  min-height: 48px;
  padding: 4px;
  background: #fff9df;
  color: #31634e;
  font-weight: 850;
  font-size: 14px;
  border: 1px solid #77ba8f;
  border-radius: 14px;
}
.missions button[aria-pressed='true'] {
  background: #127454;
  color: #fff;
}
.modes {
  padding: 5px;
  background: #ffffffd8;
  border-radius: 40px;
  box-shadow: 0 4px #2460491a;
  width: 100%;
}
.modes button {
  flex: 1;
  padding: 0.55em 0.8em;
  gap: 0.3em;
  border-radius: 32px;
  color: #397863;
  font-size: clamp(14px, 2vmin, 18px);
}
.modes [aria-pressed='true'] {
  background: #127454;
  color: white;
}
.choices {
  gap: 12px;
  width: 100%;
}
.choices button {
  flex: 1;
  color: white;
  font-size: clamp(16px, 6.2cqw, 20px);
  gap: 0.35em;
  border-radius: 22px;
  padding: 0.68em 0.45em;
  background: linear-gradient(#ff9851, #f45021);
  box-shadow:
    0 5px #b43316,
    0 10px 18px #6845172e,
    inset 0 2px #ffffff66;
  border: 3px solid white;
  text-shadow: 0 2px #80241655;
}
.choices .air {
  background: linear-gradient(#897cff, #573bcf);
  box-shadow:
    0 5px #3a2588,
    0 10px 18px #4522682e,
    inset 0 2px #ffffff66;
}
.choices .space-launch {
  background: linear-gradient(135deg, #ffd147, #ff8f3f);
  color: #1f1400;
  border-color: #fff6cc;
  text-shadow: none;
  box-shadow:
    0 5px #b85b00,
    0 10px 22px rgba(255, 165, 59, 0.34),
    inset 0 2px #ffffff88;
}
.choices .neon-launch {
  background: linear-gradient(135deg, #22f2ff, #a349ff);
  color: #070b1f;
  border-color: #c8fcff;
  text-shadow: none;
  box-shadow:
    0 5px #4e2299,
    0 10px 22px rgba(56, 245, 255, 0.34),
    inset 0 2px #ffffff88;
}
.choices .ocean-launch {
  background: linear-gradient(135deg, #38bdf8, #06b6d4);
  color: #05264c;
  border-color: #e0f2fe;
  text-shadow: none;
  box-shadow:
    0 5px #0369a1,
    0 10px 22px rgba(56, 189, 248, 0.34),
    inset 0 2px #ffffff88;
}

@media (max-height: 560px) {
  .game-card {
    padding: 14px;
    gap: 10px;
  }
  .card-emoji {
    width: 46px;
    height: 46px;
  }
}
@media (max-width: 420px) {
  .choices button {
    padding: 0.8em 0.6em;
  }
}
</style>
