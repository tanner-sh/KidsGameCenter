<script setup lang="ts">
import Quiz from '../../Quiz.vue'
import type { PlayProps } from '../../sdk'
defineProps<PlayProps>()
</script>
<template><Quiz v-bind="$props" shape /></template>
