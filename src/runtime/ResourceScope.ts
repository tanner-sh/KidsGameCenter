export class ResourceScope {
  private controller = new AbortController()
  readonly signal = this.controller.signal
  private cleanup: (() => void)[] = []
  own = (release: () => void) => {
    if (this.signal.aborted) release()
    else this.cleanup.push(release)
  }
  destroy() {
    if (this.signal.aborted) return
    this.controller.abort()
    for (const fn of this.cleanup.reverse()) {
      try {
        fn()
      } catch (e) {
        console.error('游戏资源释放失败', e)
      }
    }
    this.cleanup = []
  }
}
