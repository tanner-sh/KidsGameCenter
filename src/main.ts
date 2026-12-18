import { createApp } from 'vue'
import { request } from './client'
import './style.css'
import { startOffline } from './offline'
import { updating } from './updates/client'

async function boot() {
  const view = new URLSearchParams(location.search).get('view')
  const pairing = /^#\d{6}$/.test(location.hash)
  const explicitParent =
    location.pathname === '/parent' || location.pathname === '/parent/' || view === 'parent'
  // The URL carries only the navigation intent. Server cookies determine access.
  if (view || explicitParent || location.search.includes('forest'))
    history.replaceState(null, '', '/' + location.hash)
  let parent = explicitParent && !pairing
  if (!parent && view !== 'play' && !pairing && navigator.onLine) {
    try {
      const status = await request('status')
      parent = status.logged || (!status.bound && localStorage.lastMode === 'parent')
    } catch {
      // Gate checks the existing offline grant when the server is unavailable.
    }
  }
  if (parent) document.title = '家长中心 · 森林游乐园'
  window.addEventListener('hashchange', () => {
    if (/^#\d{6}$/.test(location.hash)) location.reload()
  })
  const page = parent ? await import('./Parent.vue') : await import('./Gate.vue')
  createApp(
    page.default,
    parent ? {} : { startPairing: pairing || (!updating && view === 'play') },
  ).mount('#app')
}
startOffline()
void boot().catch((error) => {
  window.dispatchEvent(new Event('forest-boot-failed'))
  console.error(error)
})
