// Blade trail colours: the default set plus skins unlocked by the lifetime cut count.
export const TRAIL_UNLOCKS: [string, number][] = [
  ['彩虹', 5],
  ['冰晶', 25],
  ['火焰', 50],
  ['樱花', 100],
]
export const unlockedTrails = (total: number) => [
  '双彩',
  '星光',
  '清晰',
  ...TRAIL_UNLOCKS.filter(([, n]) => total >= n).map(([name]) => name),
]
export const nextUnlock = (total: number) => TRAIL_UNLOCKS.find(([, n]) => n > total)?.[1]
export const STROKE_COLORS = ['#28cdff', '#ff7c27', '#ff53a0', '#ffd82a']
