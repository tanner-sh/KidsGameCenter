import { createServer } from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { WebSocketServer } from 'ws'
import { context, auth, check } from './backend/auth.mjs'
import { player } from './backend/player.mjs'
import { manage } from './backend/family.mjs'
import { ludo } from './backend/ludo.mjs'
import { maintain } from './backend/store.mjs'
import { publish, staticPath } from './backend/releases.mjs'
const deployed = publish(resolve('dist'))
const ws = new WebSocketServer({ noServer: true, maxPayload: 256 })
function push(target) {
  const custom = target.startsWith('ludo:')
  for (const s of ws.clients)
    if (s.readyState === 1 && (custom ? s.role === 'player' : target === 'all' || s.role === target))
      s.send(custom ? target : 'refresh')
}
async function api(req, res, path) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Forest-Release', deployed.release.id)
  if (path === '/api/release' && req.method === 'GET') {
    res.end(JSON.stringify(deployed.release))
    return
  }
  try {
    check(req.method === 'POST' && req.headers['x-forest'] === '1', '请求无效', 403)
    const parts = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      check(size <= 5000000, '数据过大，请缩小画作', 413)
      parts.push(chunk)
    }
    const b = JSON.parse(Buffer.concat(parts).toString())
    const c = context(req, res)
    const op = path.slice(5)
    const result =
      op === 'ludo'
        ? ludo(b, c, push)
        : ['control', 'play', 'claim', 'choose', 'leave', 'buy', 'list'].includes(op)
          ? player(op, b, c, push)
          : ((await auth(op, b, c)) ?? manage(op, b, c, push))
    res.end(JSON.stringify(result))
  } catch (e) {
    res.statusCode = e.status || 400
    if (!e.status)
      console.error(
        e.name,
        e.code,
        e.stack?.split('\n').find((x) => x.includes('file:')),
      )
    res.end(JSON.stringify({ error: e.status ? e.message : '操作未完成，请检查输入' }))
  }
}
maintain()
setInterval(() => {
  try {
    maintain()
  } catch (e) {
    console.error('维护失败', e.code)
  }
}, 3600000).unref()
const mime = {
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
}
const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  )
  try {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path.startsWith('/api/')) return await api(req, res, path)
    const asset = staticPath(
      deployed,
      ['/', '/parent', '/parent/'].includes(path) ? '/index.html' : path,
    )
    if (!asset || !statSync(asset).isFile()) {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, {
      'Content-Type': mime[extname(asset)] || 'application/octet-stream',
      'Cache-Control':
        path.startsWith('/assets/') || path.startsWith('/releases/')
          ? 'public,max-age=31536000,immutable'
          : 'no-cache',
    })
    createReadStream(asset).pipe(res)
  } catch {
    res.writeHead(400)
    res.end()
  }
}).listen(Number(process.env.PORT || 8080), process.env.HOST || '0.0.0.0', () =>
  console.log('PORT ' + server.address().port),
)

server.on('upgrade', (req, socket, head) => {
  try {
    const c = context(req)
    const parent = req.url === '/api/live-parent'
    check(
      req.headers.origin === c.origin &&
        (parent ? c.user && !c.locked : req.url === '/api/live' && c.device),
    )
    ws.handleUpgrade(req, socket, head, (s) => {
      s.role = parent ? 'parent' : 'player'
      s.on('error', () => s.terminate())
    })
  } catch {
    socket.destroy()
  }
})
