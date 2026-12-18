import { shallowRef } from 'vue'
import type { GameContext } from '../../sdk'
import { trackIds, type TrackId } from './track.ts'
import {
  echoAt,
  elapsed,
  stopwatch,
  timeAt,
  validRecord,
  type RecordRun,
  type Trace,
} from './timeTrial.ts'

export function trialRecords(game: GameContext) {
  const records = shallowRef<Partial<Record<TrackId, RecordRun>>>({})
  const protectedRuns = new Set<TrackId>()
  let opponent: Trace | undefined
  async function load() {
    await Promise.all(
      trackIds.map(async (id) => {
        try {
          const data = await game.storage.load('echo' + id)
          if (data == null) return
          if (validRecord(data, id, game.difficulty)) records.value = { ...records.value, [id]: data }
          else protectedRuns.add(id)
        } catch {
          protectedRuns.add(id)
        }
      }),
    )
  }
  function start(id: TrackId) {
    opponent = records.value[id]?.trace
  }
  function previous(id: TrackId) {
    const run = records.value[id]
    if (protectedRuns.has(id)) return '已保留其他版本的纪录'
    return run ? '最佳 ' + stopwatch(elapsed(run.trace)) : '跑出第一圈，留下影子'
  }
  function finish(track: TrackId, trace: Trace) {
    if (protectedRuns.has(track)) return '旧纪录已保留'
    const delta = opponent ? elapsed(opponent) - elapsed(trace) : 0
    if (opponent && delta <= 0)
      return delta === 0 ? '追平个人最佳！' : '离个人最佳还差 ' + (-delta / 60).toFixed(2) + ' 秒'
    const record: RecordRun = { track, trace, level: game.difficulty, version: 1 }
    records.value = { ...records.value, [track]: record }
    void game.storage.save('echo' + track, record)
    if (!opponent) return '第一圈已记录，再跑一圈追影子！'
    game.achievements.emit('超越昨天')
    return '新纪录！快了 ' + (delta / 60).toFixed(2) + ' 秒'
  }
  function compare(ticks: number, distance: number) {
    if (!opponent) return '首圈记录中'
    const delta = (timeAt(opponent, distance) - ticks) / 60
    return Math.abs(delta) < 0.05
      ? '并驾齐驱'
      : (delta > 0 ? '领先 ' : '落后 ') + Math.abs(delta).toFixed(1) + ' 秒'
  }
  return {
    load,
    start,
    previous,
    finish,
    compare,
    echo: (ticks: number) => (opponent ? echoAt(opponent, ticks) : undefined),
  }
}
