// Both guest totals and unconfirmed offline rounds follow the server's aggregation rules.
export function addMetrics(target, record, metrics) {
  for (const { key, aggregate } of metrics) {
    const n = record[key] ?? 0
    target[key] = aggregate === 'max' ? Math.max(target[key] || 0, n) : (target[key] || 0) + n
  }
  return target
}

export function describeMetrics(metrics, rows) {
  const values = rows.reduce((result, row) => addMetrics(result, row, metrics), {})
  return metrics
    .filter((m) => m.label)
    .map(({ key, label, ratioOf, unit }) => {
      const n = values[key] || 0
      const value = ratioOf ? Math.round((100 * n) / (values[ratioOf] || 1)) : n
      return [label, value, unit].filter((x) => x !== undefined).join(' ')
    })
    .join(' · ')
}

export function validateMetrics(metrics, stats) {
  for (const [key, n] of Object.entries(stats))
    if (!metrics.some((m) => m.key === key) || !Number.isSafeInteger(n) || n < 0 || n > 10000000)
      throw Error('未声明或无效的统计指标 ' + key)
}
