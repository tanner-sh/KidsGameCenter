import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

export async function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'forest-test-'))
  let server
  async function start(port = '0') {
    server = spawn(process.execPath, ['server.mjs'], {
      env: { ...process.env, DATA_DIR: dir, PORT: port, HOST: '127.0.0.1' },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    return new Promise((ok, fail) => {
      server.once('error', fail)
      server.once('exit', () => fail(Error('server exited')))
      server.stdout.on('data', (buf) => {
        const m = String(buf).match(/PORT (\d+)/)
        if (m) ok('http://127.0.0.1:' + m[1] + '/')
      })
    })
  }
  process.once('exit', () => {
    server?.kill()
    rmSync(dir, { recursive: true, force: true })
  })
  const url = await start()
  async function restart() {
    const stopped = once(server, 'exit')
    server.kill('SIGKILL')
    await stopped
    await start(new URL(url).port)
  }
  const code = readFileSync(join(dir, 'setup-code.txt'), 'utf8')
  const password = randomBytes(12).toString('hex')
  async function post(page, op, data = {}, expected = 200) {
    const r = await page.request.post(url + 'api/' + op, { data, headers: { 'X-Forest': '1' } })
    const result = await r.json()
    if (r.status() !== expected) throw Error(op + ' ' + r.status() + ' ' + result.error)
    return result
  }
  async function pair(a, c, child, mode = 'single') {
    const { code } = await post(a, 'pair')
    await post(c, 'claim', { code, name: 'iPad' })
    const req = (await post(a, 'dashboard')).requests[0]
    await post(a, 'approve', { ...req, mode, child, name: 'iPad', offline: true })
  }
  return {
    dir,
    get server() {
      return server
    },
    url,
    code,
    password,
    post,
    pair,
    restart,
  }
}
