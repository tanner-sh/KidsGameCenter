<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watchEffect } from 'vue'
import { state, choices, message, offline, type Child } from './core/profile'
import { sync } from './core/sync'
import { Gamepad2, LockKeyhole, QrCode } from '@lucide/vue'
import { request, symbols, enterParent } from './client'
import { scene, resuming, lobbyHint, appMounted } from './updates/client'
import Animal from './Animal.vue'
import App from './App.vue'
const props = defineProps<{ startPairing: boolean }>()
const pairing = ref(props.startPairing)
const welcome = computed(() => state.value === 'unbound' && !pairing.value)
const code = ref(/^#\d{6}$/.test(location.hash) ? location.hash.slice(1) : ''),
  name = ref('我的 iPad'),
  selected = ref<Child>(),
  pattern = ref(''),
  busy = ref(false)
watchEffect(() => {
  if (state.value === 'ready') return
  scene.value =
    !busy.value && !selected.value && !code.value && (state.value === 'select' || welcome.value)
      ? 'gate'
      : 'busy'
})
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
function back() {
  pairing.value = false
  message.value = ''
  code.value = ''
}
function cancel() {
  pattern.value = ''
  selected.value = undefined
}
onMounted(() => {
  localStorage.lastMode = 'play'
  void sync(resuming ? 'play' : 'list').then(appMounted)
  const abort = new AbortController()
  const timer = setInterval(() => {
    if (!document.hidden && state.value !== 'unbound' && !selected.value)
      void sync(state.value === 'select' ? 'list' : 'play')
  }, 2000)
  window.addEventListener(
    'pageshow',
    (e) => {
      if (e.persisted) void sync('list')
    },
    { signal: abort.signal },
  )
  window.addEventListener('online', () => void sync(state.value === 'select' ? 'list' : 'play'), {
    signal: abort.signal,
  })
  onUnmounted(() => {
    abort.abort()
    clearInterval(timer)
  })
})
</script>
<template>
  <App v-if="state === 'ready'" />
  <div class="lobby" v-else>
    <div class="scenery"><i /><b /></div>
    <div class="entry">
      <div class="panel mini" :class="{ welcome }">
        <template v-if="welcome">
          <div class="friends">
            <Animal kind="bunny" /><Animal kind="fox" wink /><Animal kind="panda" />
          </div>
          <h1>森林<span>游乐园</span></h1>
          <button class="primary play" @click="pairing = true"><Gamepad2 />我要玩游戏</button>
          <button class="primary adult" @click="enterParent"><LockKeyhole />家长登录</button>
          <button class="help" @click="pairing = true"><QrCode />扫码或输入配对码</button>
        </template>
        <template v-else>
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
            <p>请家长在「设备」生成配对码，输入下方或用相机扫描家长手机上的二维码。</p>
            <input v-model.trim="name" placeholder="设备名称" maxlength="30" />
            <input v-model.trim="code" inputmode="numeric" maxlength="6" placeholder="六位配对码" />
            <button class="primary" :disabled="busy || code.length !== 6" @click="claim">
              申请绑定
            </button>
            <button @click="back">返回首页</button>
          </template>
          <p v-else-if="state === 'pending'">请在家长手机上确认这台设备</p>
          <p v-else-if="offline">请联网验证设备，或在家长中心允许离线游玩</p>
          <p v-else>家长暂停了这台设备或档案已归档</p>
          <p v-if="message" class="msg">{{ message }}</p>
          <button class="help" v-if="state !== 'loading'" @click="enterParent">
            <LockKeyhole />家长中心
          </button>
        </template>
        <small v-if="lobbyHint" role="status">{{ lobbyHint }}</small>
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
.welcome {
  padding: clamp(20px, 5vh, 40px) clamp(22px, 7vw, 44px);
  gap: clamp(12px, 2vh, 20px);
  background: linear-gradient(#fffef5, #fff8e4);
  border: 4px solid white;
  box-shadow:
    0 8px #f3d492,
    0 20px 50px #226c5930;
}
.friends {
  display: flex;
  justify-content: center;
  align-items: flex-end;
  width: 100%;
}
.friends svg {
  width: 28%;
  transform: rotate(-10deg);
}
.friends svg:nth-child(2) {
  width: 36%;
  transform: none;
  margin: 0 -4%;
  z-index: 1;
}
.friends svg:last-child {
  transform: rotate(10deg);
}
.welcome h1 {
  font-size: clamp(30px, 9vw, 44px);
  margin-bottom: 8px;
}
.welcome .primary {
  width: 100%;
  font-size: 21px;
  min-height: 58px;
  gap: 12px;
}
.welcome .play {
  background: #ffd35d;
  box-shadow: 0 5px #e99d41;
}
.welcome .adult {
  background: #24765b;
  color: white;
  box-shadow: 0 5px #145843;
}
.help {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  color: #296852;
  min-height: 44px;
}
@media (max-height: 480px) {
  .friends {
    display: none;
  }
  .welcome {
    gap: 10px;
    padding: 14px 25px;
  }
  .welcome .primary {
    min-height: 44px;
    padding: 7px;
  }
}
</style>
