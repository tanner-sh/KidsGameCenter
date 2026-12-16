type Step = (seconds: number) => void
export const presets = [
  { ratio: 1, particles: 0.3, shadows: false, bodies: 20 },
  { ratio: 1.5, particles: 0.7, shadows: false, bodies: 30 },
  { ratio: 2, particles: 1, shadows: true, bodies: 35 },
]
export class GameLoop {
  onError = (e: unknown): void => {
    throw e
  }
  private fixedSteps = new Set<Step>()
  private frames = new Set<Step>()
  private active = false
  private request = 0
  private last = 0
  private next = 0
  private accumulator = 0
  private samples = 0
  private duration = 0
  private slow = 0
  private fast = 0
  tier = 2
  fps = 0
  target = 60
  fallback = 30
  get quality() {
    return presets[this.tier]
  }
  get ratio() {
    return Math.min(devicePixelRatio, this.quality.ratio)
  }
  get limit() {
    return this.tier ? this.target : this.fallback
  }
  private schedule() {
    if (this.active && !this.request && (this.frames.size || this.fixedSteps.size))
      this.request = requestAnimationFrame(this.tick)
  }
  private tick = (now: number) => {
    this.request = 0
    if (!this.active) return
    const ms = this.last ? now - this.last : 1000 / this.limit
    // Keep a fractional deadline on 90/120/144 Hz displays.
    if (now + 1 >= this.next) {
      const period = 1000 / this.limit
      this.next = (this.next && now - this.next < period ? this.next : now) + period
      this.last = now
      this.sample(ms)
      try {
        this.advance(ms)
      } catch (e) {
        this.pause()
        this.onError(e)
        return
      }
    }
    this.schedule()
  }
  private sample(ms: number) {
    this.duration += ms
    this.samples++
    if (this.duration < 1000) return
    this.fps = Math.round((this.samples * 1000) / this.duration)
    this.slow = this.fps < this.limit * 0.8 ? this.slow + 1 : 0
    this.fast = this.fps >= this.limit * 0.95 ? this.fast + 1 : 0
    if (this.slow >= 2 && this.tier) {
      this.tier--
      this.slow = 0
    }
    if (this.fast >= 10 && this.tier < 2) {
      this.tier++
      this.fast = 0
    }
    this.samples = this.duration = 0
  }
  advance(ms: number) {
    const dt = Math.min(100, Math.max(ms, 0)) / 1000
    this.accumulator += dt
    const step = 1 / 60
    while (this.accumulator + 1e-9 >= step) {
      for (const fn of this.fixedSteps) fn(step)
      this.accumulator -= step
    }
    for (const fn of this.frames) fn(dt)
  }
  private subscribe(set: Set<Step>, fn: Step) {
    set.add(fn)
    this.schedule()
    return () => {
      set.delete(fn)
      if (!this.frames.size && !this.fixedSteps.size) this.cancel()
    }
  }
  fixed(fn: Step) {
    return this.subscribe(this.fixedSteps, fn)
  }
  frame(fn: Step) {
    return this.subscribe(this.frames, fn)
  }
  private cancel() {
    cancelAnimationFrame(this.request)
    this.request = this.last = this.next = this.accumulator = 0
    this.duration = this.samples = 0
  }
  pause() {
    this.active = false
    this.cancel()
  }
  resume() {
    this.active = true
    this.schedule()
  }
  destroy() {
    this.pause()
    this.frames.clear()
    this.fixedSteps.clear()
  }
}
