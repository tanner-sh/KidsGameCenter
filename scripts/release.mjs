// Run after Vite and the worker have closed their bundles. A version is baked into
// the image once, never regenerated on a container restart.
import { products } from './products.mjs'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
const read = (path) => readFileSync('dist/' + path)
const digest = (data) => createHash('sha256').update(data).digest('hex')
const stamp = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 19).replace(/\D/g, '')
const id = stamp + '-' + randomBytes(4).toString('hex')
const base = '/releases/' + id + '/'
const revision = /^[0-9a-f]{7,40}$/.test(process.env.GIT_COMMIT || '')
  ? process.env.GIT_COMMIT
  : undefined
const version =
  [stamp.slice(0, 4), stamp.slice(4, 6), stamp.slice(6, 8), stamp.slice(8)].join('.') +
  (revision ? ' · ' + revision.slice(0, 7) : '')
const html = read('index.html')
  .toString()
  .replace(/(href|src)="(?:\.\/|\/)(?!manifest\.webmanifest)/g, '$1="' + base)
  .replace(
    '<html ',
    '<html data-release="' + id + '" data-base="' + base + '" data-version="' + version + '" ',
  )
  .replace('<head>', '<head>\n    <script src="' + base + 'guard.js"></script>')
if (!html.includes(base + 'assets/') || !html.includes('data-release=')) throw Error('缺少版本入口')
writeFileSync('dist/index.html', html)
const games = JSON.parse(read('packs.json'))
const files = new Set(Object.values(games).flatMap((pack) => pack.files.map((file) => file.url)))
const shell = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => entry.parentPath.slice('dist'.length) + '/' + entry.name)
  .filter((path) => !path.startsWith('/.') && !files.has(path) && path != '/sw.js')
  .sort()
  .map((url) => {
    const data = read(url.slice(1))
    return { url, bytes: data.length, hash: digest(data) }
  })
const catalog = products()
const manifest = JSON.stringify({ id, version, shell, games, products: catalog })
writeFileSync('dist/release-manifest.json', manifest)
writeFileSync(
  'dist/release.json',
  JSON.stringify({
    id,
    version,
    revision,
    appVersion: catalog.app.version,
    protocol: 1,
    manifest: base + 'release-manifest.json',
    hash: digest(manifest),
  }),
)
console.log('Release', id, shell.length, 'shell files,', Object.keys(games).length, 'games')
