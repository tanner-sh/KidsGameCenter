// Streak counter: cuts within WINDOW seconds of each other extend the combo.
export const WINDOW = 0.55
export function createCombo() {
  let count = 0,
    last = -2
  return {
    get count() {
      return count
    },
    hit(now: number) {
      count = now - last < WINDOW ? count + 1 : 1
      last = now
      return count
    },
    reset() {
      count = 0
      last = -2
    },
  }
}
