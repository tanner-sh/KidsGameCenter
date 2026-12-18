export type FileEntry = { url: string; hash: string; bytes: number }
export type Pack = { version: string; files: FileEntry[] }
export type Product = {
  name: string
  version: string
  history: { version: string; date: string; notes: string[] }[]
}
export type Products = { app: Product; games: Record<string, Product> }
export type Manifest = {
  products?: Products
  id: string
  version: string
  shell: FileEntry[]
  games: Record<string, Pack>
}
export type Release = { id: string; version: string; protocol: number; hash: string; manifest: string }
export const prefix = (id: string) => '/releases/' + id
export const gameCache = 'forest-games-v3'
export const shellCache = 'forest-shell-v3'
export const fileKey = (file: FileEntry) => '/__forest/' + file.hash
export const validId = (id: string) => /^\d{14}-[a-f0-9]{8}$/.test(id)
export function validRelease(r: Release) {
  return (
    !!r &&
    validId(r.id) &&
    r.manifest === prefix(r.id) + '/release-manifest.json' &&
    /^[a-f0-9]{64}$/.test(r.hash) &&
    Number.isInteger(r.protocol) &&
    r.protocol > 0 &&
    typeof r.version === 'string' &&
    !!r.version
  )
}
export function validateManifest(data: Manifest, release: Release) {
  if (
    !data ||
    data.id !== release.id ||
    data.version !== release.version ||
    !Array.isArray(data.shell) ||
    !data.games ||
    typeof data.games !== 'object'
  )
    throw Error('清单与版本不一致')
  const paths = new Map<string, string>()
  const validate = (files: FileEntry[]) => {
    if (!Array.isArray(files) || !files.length) throw Error('缺少文件清单')
    for (const file of files) {
      if (
        !/^\/[\w./-]+$/.test(file.url) ||
        /\/\.|\/\//.test(file.url) ||
        file.url.startsWith('/api/') ||
        !/^[0-9a-f]{64}$/.test(file.hash) ||
        !Number.isSafeInteger(file.bytes) ||
        file.bytes < 0 ||
        (paths.has(file.url) && paths.get(file.url) !== file.hash)
      )
        throw Error('清单文件信息无效')
      paths.set(file.url, file.hash)
    }
  }
  validate(data.shell)
  for (const key of ['/index.html', '/guard.js', '/packs.json', '/catalog.json'])
    if (!paths.has(key)) throw Error('缺少启动资源')
  for (const pack of Object.values(data.games)) validate(pack.files)
}
export function unique(files: FileEntry[]) {
  return [...new Map(files.map((file) => [file.hash, file])).values()]
}
export function selectedFiles(m: Manifest, ids: string[]) {
  return unique(ids.flatMap((id) => m.games[id]?.files || []))
}

export type Inventory = { games: string[]; bytes: number }
export type Policy = { required: string[]; auto: boolean; playing: boolean; onlineRoom: boolean }
export type Command =
  | { type: 'inventory'; id: string; excluded: string[] }
  | { type: 'cancel'; token: string }
  | { type: 'download' | 'remove' | 'remember'; id: string; game: string; keep?: string[] }
  | { type: 'prepare'; release: Release; policy: Policy; retry: boolean }
  | { type: 'switch'; id: string; policy: Policy }
  | { type: 'confirm'; id: string; token: string }
  | { type: 'wake' }
export type Prepared = { status: 'ready' | 'hold' | 'failed' | 'busy' | 'current'; reason?: string }
export type Reply<T> = { result: T } | { error: string }
export async function latest(): Promise<Release> {
  const response = await fetch('/api/release', { cache: 'no-store', signal: AbortSignal.timeout(4000) })
  if (!response.ok || response.redirected) throw Error('暂时无法连接更新服务')
  const release = await response.json()
  if (!validRelease(release)) throw Error('发布信息无效')
  return release
}
