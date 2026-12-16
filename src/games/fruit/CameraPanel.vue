<script setup lang="ts">
import { ref } from 'vue'
defineProps<{ visible: boolean; status: string }>()
defineEmits<{ touch: [] }>()
const video = ref<HTMLVideoElement>(),
  preview = ref(true)
defineExpose({ video })
</script>
<template>
  <div v-show="visible" class="camera">
    <video ref="video" muted autoplay playsinline v-show="preview" />
    <button @click="preview = !preview">{{ status }} · {{ preview ? '隐藏' : '预览' }}</button>
    <button @click="$emit('touch')">切换触屏</button>
  </div>
</template>
<style scoped>
.camera {
  position: absolute;
  bottom: 2%;
  right: 2%;
  display: flex;
  align-items: end;
  gap: 6px;
  font-size: clamp(12px, 2vmin, 18px);
}
video {
  width: min(21vw, 19vh);
  max-height: 16vh;
  transform: scaleX(-1);
  border-radius: 16px;
  border: 3px solid white;
  object-fit: cover;
}
.camera button {
  background: #fffef1ef;
  box-shadow: 0 4px #20604d26;
  padding: 0.35em 0.9em;
  border-radius: 24px;
  min-height: 38px;
}
@media (max-height: 520px) {
  .camera {
    font-size: 11px;
  }
  video {
    max-height: 13vh;
  }
}
</style>
