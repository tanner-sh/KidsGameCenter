<script setup lang="ts">
import { Gift, Droplets, Leaf, Feather } from '@lucide/vue'
import type { Item } from './race'
defineProps<{ item: Item | null }>()
</script>
<template>
  <svg v-if="item === '纸风车'" viewBox="0 0 56 56" aria-hidden="true">
    <path d="M27 25L38 52" stroke="#7d5539" stroke-width="4" stroke-linecap="round" />
    <path d="M27 26L10 10L31 3L36 18Z" fill="#ff754c" />
    <path d="M27 26L43 9L50 30L35 35Z" fill="#f5b01d" />
    <path d="M27 26L44 42L23 49L18 34Z" fill="#00b19a" />
    <path d="M27 26L11 43L4 22L19 17Z" fill="#1687c0" />
    <circle cx="27" cy="26" r="5.5" fill="#fff9d9" stroke="#704022" stroke-width="2" />
  </svg>
  <Leaf v-else-if="item === '叶伞'" color="#068358" fill="#bde979" />
  <Droplets v-else-if="item === '水花球'" color="#1c73b4" fill="#74e6ff" />
  <Feather v-else-if="item === '蜻蜓翼'" color="#8656be" fill="#e6c7fb" />
  <Gift v-else />
</template>
