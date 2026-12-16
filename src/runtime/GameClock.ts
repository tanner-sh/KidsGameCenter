type Task = {
  run: () => void
  remaining: number
  interval: number
  since: number
  timer?: ReturnType<typeof setTimeout>
}
// Only active play time advances a scheduled callback.
export class GameClock {
  onError = (e: unknown): void => {
    throw e
  }
  private tasks = new Set<Task>()
  private running = false
  private closed = false
  private arm(t: Task) {
    t.since = performance.now()
    t.timer = setTimeout(() => {
      if (!this.running || !this.tasks.has(t)) return
      if (t.interval) {
        t.remaining = t.interval
        this.arm(t)
      } else this.tasks.delete(t)
      try {
        t.run()
      } catch (e) {
        this.onError(e)
      }
    }, t.remaining)
  }
  delay(run: () => void, ms: number, repeat = false) {
    const t: Task = { run, remaining: ms, interval: repeat ? ms : 0, since: 0 }
    const cancel = () => {
      clearTimeout(t.timer)
      this.tasks.delete(t)
    }
    if (!this.closed) {
      this.tasks.add(t)
      if (this.running) this.arm(t)
    }
    return cancel
  }
  every(run: () => void, ms: number) {
    return this.delay(run, ms, true)
  }
  pause() {
    if (!this.running) return
    this.running = false
    for (const t of this.tasks) {
      clearTimeout(t.timer)
      t.remaining = Math.max(0, t.remaining - (performance.now() - t.since))
    }
  }
  resume() {
    if (this.running || this.closed) return
    this.running = true
    for (const t of this.tasks) this.arm(t)
  }
  destroy() {
    this.pause()
    this.closed = true
    this.tasks.clear()
  }
}
