import assert from 'node:assert/strict'
import test from 'node:test'
import { games, byId } from '../backend/catalog.mjs'
import { catalog } from '../shared/catalog.mjs'
import { addMetrics, describeMetrics, validateMetrics } from '../shared/statistics.mjs'

const sample = byId.get('fruit')
const parse = (changes) => catalog({ 'games/fruit/manifest.json': { ...sample, ...changes } })
test('game settings, lobby, resources and statistics are validated together', () => {
  for (const invalid of [
    {
      lobby: { ...sample.lobby, modes: [{ id: 'only', name: '竞速', hint: '提示', competitive: true }] },
    },
    { settings: [{ key: 'level', default: true, label: '层级' }] },
    { settings: [sample.settings[0], sample.settings[0]] },
    { metrics: [{ key: 'count', ratioOf: 'missing' }] },
    { metrics: [{ key: 'x', aggregate: 'min' }] },
    { metrics: [{ key: 'game' }] },
    { metrics: [{ key: 'x"' }] },
    { assets: ['game-assets/../other'] },
    { assets: ['/api/control'] },
    { slotLabels: { unregistered: '无效' } },
  ])
    assert.throws(() => parse(invalid), /无效游戏清单/)
  assert.throws(
    () =>
      catalog({
        'games/fruit/manifest.json': sample,
        'games/fish/manifest.json': {
          ...byId.get('fish'),
          metrics: [{ key: 'combo', aggregate: 'sum' }],
        },
      }),
    /无效游戏清单/,
  )
  for (const game of games) {
    assert.equal(new Set(game.metrics.map((m) => m.key)).size, game.metrics.length)
    assert.ok(game.lobby.action)
  }
})

test('local rounds and reports use consistent sums, maxima and weighted percentages', () => {
  const metrics = byId.get('fish').metrics
  const rows = [
    { hits: 3, combo: 8, missions: 1 },
    { hits: 7, combo: 6, missions: 2 },
  ]
  const result = rows.reduce((total, row) => addMetrics(total, row, metrics), {})
  assert.deepEqual(result, { hits: 10, combo: 8, missions: 3 })
  assert.equal(describeMetrics(metrics, rows), '捉鱼 10 条 · 最高 8 连击 · 任务 3 次')
  assert.match(
    describeMetrics(byId.get('bowling').metrics, [
      { hits: 1, rolls: 1 },
      { hits: 1, rolls: 3 },
    ]),
    /击中率 50 %/,
  )
  assert.throws(() => validateMetrics(metrics, { extra: 5 }))
  assert.throws(() => validateMetrics(metrics, { hits: -1 }))
})
