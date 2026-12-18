<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import ProductHistory from './ProductHistory.vue'
import type { Products } from './updates/protocol'
import { readManifest } from './updates/files'
import { games } from './core/registry'
import type { Child } from './core/profile'
import { policies } from '../shared/offline.mjs'
import {
  ready,
  downloadPack,
  removePack,
  downloaded,
  packLabel,
  bytes,
  autoDownload,
  setAutoDownload,
  persistent,
  requestPersistence,
} from './offline'
import { checkedRelease, buildId, buildVersion, checkNow, applyNow, info, label } from './updates/client'

declare const __PRODUCTS__: Products
const local = __PRODUCTS__
const remote = shallowRef<Products>()
const newGames = computed(() =>
  Object.entries(remote.value?.games ?? {}).filter(([id]) => !Object.hasOwn(local.games, id)),
)
// A preview cannot install a build or change the worker's stored candidate.
watch(
  checkedRelease,
  async (release, _, onCleanup) => {
    remote.value = undefined
    if (!release) return
    if (release.id === buildId) {
      remote.value = local
      return
    }
    let stale = false
    onCleanup(() => {
      stale = true
    })
    const data = await readManifest(release).catch(() => undefined)
    if (!stale && data?.products?.app && data.products.games) remote.value = data.products
  },
  { immediate: true },
)

type Binding = {
  name: string
  mode: string
  child?: string
  code?: string
  paused: boolean
  offlineDays: number
  id?: string
}
type Device = Binding & { id: string; last: number; active: string }
const props = defineProps<{
  dashboard: { requests: { code: string; name: string }[]; devices: Device[] }
  children: Child[]
  pairCode: string
  qr: string
  busy: boolean
  perform: (run: () => Promise<void>) => Promise<void>
  mutate: (op: string, data: object, success?: string) => Promise<void>
  confirmAction: (op: string, data: object, label: string) => void
  online: (d: Device) => boolean
  when: (last: number) => string
}>()
const active = computed(() => props.children.filter((c) => !c.archived))
const binding = defineModel<Binding | null>('binding')
const notice = defineModel<string>('notice', { required: true })
function openDevice(d: Partial<Binding> & { name: string }) {
  binding.value = {
    mode: 'single',
    child: active.value[0]?.id,
    offlineDays: 0,
    ...d,
    paused: !!d.paused,
  }
}
async function download() {
  await props.perform(async () => {
    for (const g of games) {
      if (!g.offline) continue
      notice.value = '下载中 · ' + g.name
      await downloadPack(g.id)
    }
    notice.value = '游戏已全部下载到本机'
  })
}
</script>
<template>
  <section class="box" v-if="binding">
    <h3>{{ binding.code ? '批准新设备' : '修改设备' }}</h3>
    <label>名称<input v-model="binding.name" /></label>
    <label
      >模式<select v-model="binding.mode">
        <option value="single">专属</option>
        <option value="shared">共享</option>
        <option value="guest">访客体验 1 小时</option>
      </select></label
    >
    <label v-if="binding.mode !== 'shared'"
      >{{ binding.mode === 'guest' ? '参考规则，不同步档案' : '绑定档案'
      }}<select v-model="binding.child">
        <option v-for="p in active" :key="p.id" :value="p.id">{{ p.name }}</option>
      </select></label
    >
    <template v-if="binding.mode === 'single'">
      <label
        >离线时长
        <select v-model="binding.offlineDays">
          <option v-for="p in policies" :key="p.days" :value="p.days">{{ p.label }}</option>
        </select>
      </label>
      <p v-if="binding.offlineDays">
        {{ binding.offlineDays === -1 ? '永久离线无需定期联网。' : '从设备最近一次成功同步起算。' }}
        离线时仍执行本机时间规则，暂停、解绑和规则变更需等设备联网后生效。
      </p>
    </template>
    <p v-else>仅专属设备支持离线游玩。</p>
    <button class="green" @click="mutate(binding.code ? 'approve' : 'device', binding)">确认绑定</button
    ><button @click="binding = null">取消</button>
  </section>
  <template v-else>
    <section class="box">
      <h3>添加游戏设备</h3>
      <p>用孩子的设备扫码，或在游戏首页输入配对码。申请后请在这里确认。</p>
      <button class="green" @click="mutate('pair', {}, '')">生成配对码</button>
      <template v-if="pairCode"
        ><img :src="qr" width="180" />
        <h2>{{ pairCode }}</h2>
        <p>仅一次有效，5 分钟后过期</p></template
      >
    </section>
    <section class="box" v-for="d in dashboard.requests" :key="d.code">
      <h3>{{ d.name }} 请求绑定</h3>
      <div class="row">
        <button class="green" @click="openDevice(d)">审核设备</button
        ><button @click="mutate('reject', { code: d.code })">拒绝</button>
      </div>
    </section>
    <section class="box" v-for="d in dashboard.devices" :key="d.id">
      <div class="line">
        <h3>{{ d.name }}</h3>
        <span>{{ online(d) ? '🟢 在线' : '离线' }}</span>
      </div>
      <p>
        {{ d.mode === 'shared' ? '共享' : d.mode === 'guest' ? '访客' : '专属' }} ·
        {{ children.find((p) => p.id === d.active)?.name || '待选择' }} · {{ when(d.last) }}
        <span v-if="d.mode === 'single'">
          · {{ policies.find((p) => p.days === d.offlineDays)?.label }}</span
        >
      </p>
      <div class="row">
        <button @click="mutate('pause-device', { id: d.id, paused: !d.paused })">
          {{ d.paused ? '恢复设备' : '暂停设备' }}</button><button @click="openDevice(d)">修改</button
        ><button @click="confirmAction('revoke', { id: d.id }, '撤销这台设备的授权？')">解绑</button>
      </div>
    </section>
  </template>
  <section class="box">
    <h3>本机离线游戏</h3>
    <div class="release-info">
      <b>游戏中心 v{{ local.app.version }}</b>
      <p v-if="remote">服务器版本 v{{ remote.app.version }}</p>
      <p v-else>服务器版本暂不可用，以下显示本机记录。</p>
      <ProductHistory :local="local.app" :remote="remote?.app" />
      <p>本机构建 {{ buildVersion }}</p>
      <p v-if="info.target">服务器构建 {{ info.target }}</p>
      <p role="status">
        {{ label }}<span v-if="info.reason"> · {{ info.reason }}</span>
      </p>
      <progress
        v-if="info.phase === 'preparing'"
        :value="info.progress"
        max="100"
        aria-label="更新下载进度"
      />
      <p v-if="info.checked">上次检查 {{ new Date(info.checked).toLocaleString('zh-CN') }}</p>
      <div class="row">
        <button :disabled="busy || info.phase === 'preparing'" @click="checkNow()">立即检查</button>
        <button v-if="['failed', 'hold', 'error'].includes(info.phase)" @click="checkNow(true)">
          重新下载失败文件
        </button>
        <button v-if="info.phase === 'ready'" @click="applyNow()">安装新版本</button>
      </div>
    </div>
    <label
      >自动下载和更新
      <input type="checkbox" :checked="autoDownload" @change="setAutoDownload(!autoDownload)" />
    </label>
    <p v-if="!autoDownload">
      需要下载已安装游戏的新文件时，当前版本会保留到您重新开启自动下载或手动更新。
    </p>
    <p>已允许离线的专属设备进入大厅后，自动下载可玩的游戏。手动清除的游戏需再次点击下载。</p>
    <p>{{ persistent === true ? '已获得持久存储权限' : '浏览器可能在空间不足时清理缓存' }}</p>
    <button v-if="persistent === false" @click="requestPersistence">申请持久存储</button>
    <p>已校验 {{ downloaded.length }} 款 · {{ (bytes / 1048576).toFixed(2) }} MB</p>
    <details>
      <summary>逐款管理</summary>
      <p>本机版本指当前页面使用的版本。离线游玩还需下载并校验游戏文件。</p>
      <div v-for="g in games" :key="g.id" class="game-version" :data-version-game="g.id">
        <div class="line">
          <div>
            <strong>{{ g.name }}</strong>
            <span class="pack-label" :class="{ cached: downloaded.includes(g.id) }">{{
              g.offline ? packLabel(g.id) : '仅在线'
            }}</span>
            <p>
              本机 v{{ g.version }} · 服务器
              <template v-if="remote?.games[g.id]">v{{ remote.games[g.id].version }}</template>
              <template v-else>{{ remote ? '未收录' : '暂不可用' }}</template>
            </p>
          </div>
          <button
            v-if="g.offline"
            :disabled="!ready || busy"
            @click="perform(() => (downloaded.includes(g.id) ? removePack(g.id) : downloadPack(g.id)))"
          >
            {{ downloaded.includes(g.id) ? '清除缓存' : '下载' }}
          </button>
        </div>
        <ProductHistory :local="local.games[g.id]" :remote="remote?.games[g.id]" />
      </div>
      <div v-for="[id, game] in newGames" :key="id" class="game-version">
        <strong>{{ game.name }}</strong>
        <p>服务器新增 v{{ game.version }} · 安装新版本后可玩</p>
        <ProductHistory :remote="game" />
      </div>
    </details>
    <button :disabled="!ready || busy" @click="download">全部下载</button>
    <button @click="confirmAction('leave', {}, '解除本浏览器的游戏设备绑定？')">解除本机绑定</button>
  </section>
</template>
<style scoped>
.release-info {
  border-radius: 16px;
  background: #eff9f4;
  padding: 14px;
  margin-bottom: 12px;
  color: #145343;
  overflow-wrap: anywhere;
}
.release-info p {
  margin: 6px 0;
}
.release-info progress {
  width: 100%;
  accent-color: #14785a;
}
.game-version {
  padding-top: 14px;
  border-top: 1px solid #dfebe4;
}
.game-version p {
  font-variant-numeric: tabular-nums;
  margin-top: 4px;
}
.line .pack-label {
  display: inline-block;
  margin-left: 8px;
  padding: 2px 8px;
  border-radius: 12px;
  background: #f1f5ef;
  font-size: 12px;
}
.line .cached {
  background: #def4e7;
  color: #15604a;
}
</style>
