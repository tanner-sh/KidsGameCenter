export async function request(op: string, data: unknown = {}) {
  const res = await fetch('/api/' + op, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forest': '1' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(9000),
  })
  const release = res.headers.get('X-Forest-Release')
  if (release) window.dispatchEvent(new CustomEvent('forest-release', { detail: release }))
  const result = await res.json()
  if (!res.ok) throw Object.assign(Error(result.error), { status: res.status })
  return result
}
export function live(parent: boolean, refresh: () => void) {
  let ws: WebSocket | undefined
  function connect() {
    if ((ws && ws.readyState < 2) || !navigator.onLine) return
    ws = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') +
        location.host +
        '/api/live' +
        (parent ? '-parent' : ''),
    )
    ws.onmessage = (e) => {
      if (e.data === 'refresh') refresh()
      else if (typeof e.data === 'string')
        window.dispatchEvent(new CustomEvent('forest-ws', { detail: e.data }))
    }
  }
  connect()
  return connect
}
export const symbols = ['🍎', '🌙', '🌻', '🐳', '🍀', '🚗']
export function dateKey(d = new Date()) {
  return new Date(+d + 8 * 3600000).toISOString().slice(0, 10)
}

export async function enterParent() {
  try {
    // A different tab may have signed in since this device entered play mode.
    await request('lock')
    location.replace('/?view=parent')
  } catch {
    alert('请联网后进入家长中心')
  }
}
