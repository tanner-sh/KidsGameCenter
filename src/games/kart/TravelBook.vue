<script setup lang="ts">
import { ArrowLeft, Bell, Check, LockKeyhole, Feather, MapPin, Sticker } from '@lucide/vue'
import { trackIds, courses, type TrackId } from './track'
import { awards, symbols, type Outfit } from './series'
import Postcard from './Postcard.vue'
defineProps<{
  page: 'album' | 'tracks'
  cup: boolean
  current: TrackId
  earned: string[]
  outfit: Outfit
}>()
defineEmits<{ close: []; choose: [id: TrackId]; wear: [key: keyof Outfit, id: TrackId] }>()
</script>
<template>
  <div class="kart-shade kart-book" role="dialog" aria-modal="true">
    <section class="kart-card">
      <header>
        <button
          data-pad
          data-back
          :data-default="page === 'album' || cup || undefined"
          @click="$emit('close')"
        >
          <ArrowLeft />返回
        </button>
        <h3>{{ page === 'album' ? '风铃旅行册' : cup ? '三站风铃杯' : '选择赛道' }}</h3>
      </header>
      <div class="kart-pages" :class="{ four: !cup || page === 'album' }">
        <article
          v-for="(id, n) in cup && page === 'tracks' ? trackIds.slice(0, 3) : trackIds"
          :key="id"
          :class="{
            selected: page === 'tracks' && current === id && !cup,
            visited: earned.includes(awards[id][0]),
          }"
        >
          <button
            :disabled="cup || page === 'album'"
            :data-pad="(page === 'tracks' && !cup) || undefined"
            :data-default="(current === id && page === 'tracks' && !cup) || undefined"
            @click="$emit('choose', id)"
          >
            <Postcard :track="id" />
            <span
              ><b>{{ cup && page === 'tracks' ? n + 1 + ' · ' : '' }}{{ courses[id].name }}</b>
              <small v-if="page === 'tracks'"
                >{{ courses[id].length }} 米 ·
                {{ ['水车长弯', '海边追风', '林间连弯', '三段飞跃'][n] }}</small
              >
              <small v-else
                ><MapPin />{{ earned.includes(awards[id][0]) ? '已点亮' : '完赛点亮' }}</small
              ></span
            >
            <Check v-if="page === 'tracks' && current === id && !cup" />
          </button>
          <template v-if="page === 'album'">
            <button
              v-for="(key, i) in ['sticker', 'scarf'] as const"
              :key="key"
              :disabled="!earned.includes(awards[id][i + 1])"
              data-pad
              :aria-pressed="outfit[key] === id"
              :aria-label="courses[id].name + (i ? '围巾' : '车贴')"
              @click="$emit('wear', key, id)"
            >
              <component
                :is="
                  !earned.includes(awards[id][i + 1])
                    ? LockKeyhole
                    : outfit[key] === id
                      ? Check
                      : i
                        ? Feather
                        : Sticker
                "
              />
              {{ symbols[id][i] }}
            </button>
          </template>
        </article>
      </div>
      <small v-if="page === 'album'"><Bell />一圈三铃得车贴，接风得围巾。再点可卸下。</small>
      <small v-else-if="cup">每站一圈，三站名次相加，越小越好。</small>
    </section>
  </div>
</template>
