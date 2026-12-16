export function surface(el: HTMLCanvasElement, width: number, height: number, ratio = 1) {
  const w = Math.max(1, Math.round(width * ratio)),
    h = Math.max(1, Math.round(height * ratio))
  if (el.width !== w) el.width = w
  if (el.height !== h) el.height = h
  const ctx = el.getContext('2d')!
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  return ctx
}
