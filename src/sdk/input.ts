export function input(signal: AbortSignal, enabled: () => boolean) {
  const pointers = new Map<number, PointerEvent>()
  const clear = () => pointers.clear()
  signal.addEventListener('abort', clear)
  return {
    pointers,
    clear,
    point(e: PointerEvent, el: Element, w: number, h: number) {
      const r = el.getBoundingClientRect()
      return { x: ((e.clientX - r.left) * w) / r.width, y: ((e.clientY - r.top) * h) / r.height }
    },
    bind(el: HTMLElement, handle: (event: PointerEvent) => void) {
      const dispatch = (e: PointerEvent) => {
        if (!enabled()) return
        if (e.type === 'pointerdown') el.setPointerCapture(e.pointerId)
        else if (!pointers.has(e.pointerId)) return
        if (e.type === 'pointercancel' || e.type === 'pointerup' || e.type === 'lostpointercapture')
          pointers.delete(e.pointerId)
        else pointers.set(e.pointerId, e)
        handle(e)
      }
      for (const event of [
        'pointerdown',
        'pointermove',
        'pointerup',
        'pointercancel',
        'lostpointercapture',
      ] as const)
        el.addEventListener(event, dispatch, { signal })
    },
  }
}
