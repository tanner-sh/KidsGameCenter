import { createApp } from 'vue'
import './style.css'
async function boot() {
  const parent = location.pathname.startsWith('/parent')
  if (parent) {
    document.title = '家长中心 · 森林游乐园'
    document.querySelector('link[rel=manifest]')?.setAttribute('href', '/parent.webmanifest')
  }
  const page = parent ? await import('./Parent.vue') : await import('./Gate.vue')
  createApp(page.default).mount('#app')
}
void boot()
