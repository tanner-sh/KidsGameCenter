<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { state, sync, choices, message, offline, type Child } from './platform'
import { request, symbols } from './client'
import { update, upgrade } from './offline'
import Animal from './Animal.vue'
import App from './App.vue'
const code = ref(location.hash.slice(1)),
  name = ref('我的 iPad'),
  selected = ref<Child>(),
  pattern = ref(''),
  busy = ref(false)
if (location.hash) history.replaceState({}, '', '/')
async function claim() {
  busy.value = true
  try {
    await request('claim', { code: code.value, name: name.value })
    message.value = ''
    await sync('list')
  } catch (e: any) {
    message.value = e.message
  } finally {
    busy.value = false
  }
}
async function choose(c: Child) {
  message.value = ''
  if (c.protected && pattern.value.length !== 4) {
    selected.value = c
    return
  }
  await sync('choose', { id: c.id, pattern: pattern.value })
  pattern.value = ''
  selected.value = undefined
}
function enter(i: number) {
  pattern.value += i + 1
  if (pattern.value.length === 4 && selected.value) void choose(selected.value)
}
function cancel() {
  pattern.value = ''
  selected.value = undefined
}
onMounted(() => {
  void sync('list')
  setInterval(() => {
    if (!document.hidden && state.value !== 'unbound' && !selected.value)
      void sync(state.value === 'select' ? 'list' : 'play')
  }, 2000)
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void sync('list')
  })
  window.addEventListener('online', () => void sync(state.value === 'select' ? 'list' : 'play'))
})
</script>
<template>
  <App v-if="state === 'ready'" />
  <div class="lobby" v-else>
    <div class="scenery"><i /><b /></div>
    <div class="entry">
      <div class="panel mini">
        <Animal kind="fox" wink style="width: 100px; height: 100px" />
        <h2>森林游乐园</h2>
        <p v-if="state === 'loading'">正在打开…</p>
        <template v-else-if="state === 'select'">
          <h3>{{ selected ? '点选四个图案' : '今天谁来玩？' }}</h3>
          <div v-if="!selected" class="people">
            <button v-for="c in choices" :key="c.id" @click="choose(c)">
              <Animal :kind="c.avatar" />{{ c.name
              }}<small style="display: block">剩余 {{ c.left }} 分钟</small>
            </button>
          </div>
          <template v-else
            ><p>{{ '● '.repeat(pattern.length) }}{{ '○ '.repeat(4 - pattern.length) }}</p>
            <div class="pad">
              <button v-for="(s, i) in symbols" :key="s" @click="enter(i)">
                {{ s }}
              </button>
            </div>
            <button @click="cancel">返回选择</button></template
          >
          <button @click="sync('list')">刷新档案</button>
        </template>
        <template v-else-if="state === 'unbound'">
          <p>请家长在「设备」中生成配对码</p>
          <input v-model.trim="name" placeholder="设备名称" maxlength="30" />
          <input v-model.trim="code" inputmode="numeric" maxlength="6" placeholder="六位配对码" />
          <button class="primary" :disabled="busy || code.length !== 6" @click="claim">申请绑定</button>
        </template>
        <p v-else-if="state === 'pending'">请在家长手机上确认这台设备</p>
        <p v-else-if="offline">请联网验证设备，或在家长中心允许离线游玩</p>
        <p v-else>家长暂停了这台设备或档案已归档</p>
        <p v-if="message" class="msg">{{ message }}</p>
        <a href="/parent">🔒 家长中心</a>
        <button v-if="update" class="primary" @click="upgrade">安装新版本</button>
      </div>
    </div>
  </div>
</template>
<style scoped>
.entry {
  min-height: 100dvh;
  display: grid;
  place-items: center;
}
.people {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
  width: 100%;
}
.people svg {
  margin: auto;
  width: 90px;
  height: 90px;
}
a {
  color: #296852;
  text-decoration: none;
}
</style>
