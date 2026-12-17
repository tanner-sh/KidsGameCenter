import type { FishMode } from './engine'
export const modeMeta: Record<FishMode, { label: string; desc: string; icon: string }> = {
  free: { label: '自由漫游', desc: '不限时轻松捉鱼，收集海洋图鉴', icon: '🐠' },
  mission: { label: '海洋探索', desc: '90秒趣味任务，认识更多海洋朋友', icon: '🧭' },
  timed: { label: '限时大丰收', desc: '60秒连击挑战，迎接鱼群大潮', icon: '⚡' },
}
