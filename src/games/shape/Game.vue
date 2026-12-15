<script setup lang="ts">
import Quiz from '../../Quiz.vue'
import type { PlayProps } from '../../platform'
defineProps<PlayProps>()
</script>
<template><Quiz v-bind="$props" shape /></template>
