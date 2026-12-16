// 数据库沿用 offline 整数字段。旧值 0 和 1 分别表示关闭、24 小时。
export const policies = [
  { days: 0, label: '禁止离线' },
  { days: 1, label: '离线 24 小时' },
  { days: 7, label: '离线 7 天' },
  { days: 30, label: '离线 30 天' },
  { days: -1, label: '永久离线' },
]

export function offlineDays(mode, days, legacy) {
  if (mode !== 'single') return 0
  const value = days === undefined ? (legacy ? 1 : 0) : days
  return policies.some((p) => p.days === value) ? value : 0
}

export function grantFor(data, now = Date.now()) {
  const days = offlineDays(data.mode, data.offlineDays, data.offline)
  if (!days || data.state !== 'ready') return null
  return {
    device: data.device,
    id: data.profile.id,
    until: days === -1 ? null : now + days * 86400000,
    days,
  }
}

export function validGrant(grant, now = Date.now()) {
  if (!grant?.id || !grant.device) return false
  if (grant.days === -1) return grant.until === null
  return Number.isFinite(grant.until) && grant.until > now
}
