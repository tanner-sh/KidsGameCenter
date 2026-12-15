import { ref, type Component } from 'vue'
import { registerSW } from 'virtual:pwa-register'
export const modules = import.meta.glob<{ default: Component }>('./games/*/Game.vue')
export const ready = ref(false),
  update = ref(false),
  downloaded = ref<string[]>([])
const key = 'offline-' + document.querySelector<HTMLScriptElement>('script[type=module]')?.src
const apply = registerSW({
  onNeedRefresh() {
    update.value = true
  },
  onOfflineReady() {
    ready.value = true
  },
})
export function upgrade() {
  void apply(true)
}
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.ready.then(() => {
    ready.value = !!navigator.serviceWorker.controller
    downloaded.value = JSON.parse(localStorage[key] || '[]')
  })
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    ready.value = true
  })
}
export async function load(id: string) {
  const mod = await modules['./games/' + id + '/Game.vue']()
  if (ready.value && !downloaded.value.includes(id)) {
    downloaded.value.push(id)
    localStorage[key] = JSON.stringify(downloaded.value)
  }
  return mod
}
