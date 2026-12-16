import test from 'node:test'
import assert from 'node:assert/strict'
import * as L from '../shared/ludo.mjs'
const mk = (o = {}) => L.create({ level: 2, seed: 1, players: [{ name: 'a' }, { name: 'b' }], ...o })
const set = (s, pi, pos) => ((s.players[pi].pos = pos), s)
const roll = (s, n) => L.rollDice(s, n)
test('2 人对角入座，4 人依次', () => {
  assert.deepEqual(mk().players.map((p) => p.color), [0, 2])
  assert.deepEqual(L.create({ players: [{}, {}, {}, {}] }).players.map((p) => p.color), [0, 1, 2, 3])
})
test('高难度只有 6 才能起飞，小星星任意点数', () => {
  const s = mk()
  roll(s, 3)
  assert.equal(s.turn, 1) // 无路可走，自动换人
  const k = mk({ level: 1 })
  roll(k, 3)
  assert.deepEqual(L.legalMoves(k), [0, 1])
  L.move(k, 0)
  assert.equal(k.players[0].pos[0], 0)
  assert.equal(k.turn, 1)
})
test('掷 6 起飞后再掷一次', () => {
  const s = mk()
  roll(s, 6)
  L.move(s, 0)
  assert.equal(s.turn, 0)
  assert.equal(s.phase, 'roll')
})
test('同色格跳 4，位置 16 飞跃到 28 再跳', () => {
  const s = set(mk({ level: 1 }), 0, [1, -1])
  roll(s, 3) // 1→4：同色跳到 8
  L.move(s, 0)
  assert.equal(s.players[0].pos[0], 8)
  const f = set(mk({ level: 1 }), 0, [13, -1])
  roll(f, 3)
  const ev = L.move(f, 0)
  assert.ok(ev.some((e) => e.t === 'fly'))
  assert.equal(f.players[0].pos[0], 32) // 28 同色再跳
})
test('撞机：对手回停机坪；起飞点是安全格', () => {
  const s = set(mk({ level: 1 }), 0, [0, -1])
  // 红相对 5 => 绝对 5 ；蓝(color2) 相对 31 => 绝对 26+31=57%52=5
  set(s, 1, [31, -1])
  roll(s, 5)
  const ev = L.move(s, 0)
  assert.ok(ev.some((e) => e.t === 'capture'))
  assert.equal(s.players[1].pos[0], -1)
  const t = set(mk({ level: 1 }), 0, [0, -1])
  set(t, 1, [26 - 0 > 0 ? 0 : 0, -1]) // 蓝在自己起飞点(绝对 26)
  assert.ok(L.isSafe(26))
})
test('叠子保护：撞上叠起的对手，自己回家', () => {
  const s = set(mk(), 0, [0, -1, -1, -1])
  set(s, 1, [31, 31, -1, -1])
  roll(s, 5)
  const ev = L.move(s, 0)
  assert.ok(ev.some((e) => e.t === 'bounced'))
  assert.equal(s.players[0].pos[0], -1)
})
test('精确到家：小星星超出也算到家，高难度反弹', () => {
  const a = set(mk({ level: 1 }), 0, [55, -1])
  roll(a, 6)
  L.move(a, 0)
  assert.equal(a.players[0].pos[0], L.GOAL)
  const b = set(mk(), 0, [55, 57, 57, 57])
  roll(b, 4)
  L.move(b, 0)
  assert.equal(b.players[0].pos[0], 57 * 2 - 59)
})
test('三连 6 作废（高难度）', () => {
  const s = set(mk(), 0, [10, 10, -1, -1])
  roll(s, 6); L.move(s, 0)
  roll(s, 6); L.move(s, 0)
  const ev = roll(s, 6)
  assert.ok(ev.some((e) => e.t === 'triple'))
  assert.equal(s.turn, 1)
})
test('保底骰子：连续三次动不了必出 6', () => {
  const s = mk()
  s.players[0].stuck = 3
  const ev = L.rollDice(s)
  assert.equal(ev[0].n, 6)
})
test('全部到家者排名，对局结束，合作模式同时通关', () => {
  const s = set(set(mk({ level: 1 }), 0, [56, 57]), 1, [10, 10])
  roll(s, 1)
  const ev = L.move(s, 0)
  assert.equal(s.phase, 'done')
  assert.equal(s.result.order[0], 0)
  assert.ok(ev.some((e) => e.t === 'win'))
  const c = set(set(mk({ level: 1, mode: 'coop' }), 0, [56, 57]), 1, [57, 57])
  roll(c, 1)
  L.move(c, 0)
  assert.equal(c.phase, 'done')
  assert.ok(c.result.coop)
})
test('合作模式没有撞机', () => {
  const s = set(mk({ level: 1, mode: 'coop' }), 0, [0, -1])
  set(s, 1, [31, -1])
  roll(s, 5)
  const ev = L.move(s, 0)
  assert.ok(!ev.some((e) => e.t === 'capture'))
})
test('随机模拟：各难度、各人数、各 AI 都能正常结束', () => {
  for (const level of [1, 2])
    for (const mode of ['race', 'coop'])
      for (let n = 1; n <= 4; n++)
        for (let seed = 0; seed < 40; seed++) {
          const rnd = L.mulberry32(seed)
          const s = L.create({ level, mode, seed, players: Array.from({ length: n }, (_, i) => ({ ai: 1 + (i % 3) })) })
          let steps = 0
          while (s.phase !== 'done' && steps++ < 20000) L.autoStep(s, rnd)
          assert.equal(s.phase, 'done', `level ${level} ${mode} ${n}p seed ${seed}`)
          assert.ok(L.valid(s))
        }
})
test('棋盘几何：外圈 52 格互不相同，起点和跑道对称', () => {
  const cells = new Set(Array.from({ length: 52 }, (_, i) => L.ringCell(i).join()))
  assert.equal(cells.size, 52)
  for (let c = 0; c < 4; c++) {
    const entry = L.cellOf(c, 51),
      lane = L.cellOf(c, 52)
    assert.equal(Math.abs(entry[0] - lane[0]) + Math.abs(entry[1] - lane[1]), 1)
    assert.deepEqual(L.cellOf(c, 0), L.ringCell(13 * c))
  }
  assert.equal(new Set([0, 1, 2, 3].map((c) => L.goalCell(c).join())).size, 4)
})
test('AI 优先撞机和到家', () => {
  const s = set(mk({ level: 1 }), 0, [0, 10])
  set(s, 1, [31 + 0, -1]) // 绝对 5：红 pos0 走 5 撞
  s.players[0].ai = 3
  roll(s, 5)
  assert.equal(L.aiPick(s, () => 0.9), 0)
})
test('能量星、超级推进、护盾与亲子太空击掌', () => {
  const s = set(mk({ level: 1 }), 0, [6, -1])
  roll(s, 5) // 6 -> 11 能量星补给格
  const evStar = L.move(s, 0)
  assert.ok(evStar.some((e) => e.t === 'star'))
  assert.equal(s.players[0].stars, 1)

  // 超级推进：3 星保底掷出 4..6
  s.turn = 0
  s.phase = 'roll'
  s.players[0].stars = 3
  L.useBoost(s)
  assert.equal(s.players[0].stars, 0)
  const evRoll = L.rollDice(s)
  assert.ok(evRoll[0].n >= 4 && evRoll[0].n <= 6)

  // 能量护盾抵消撞机
  const sh = set(mk({ level: 1 }), 0, [0, -1])
  set(sh, 1, [31, -1])
  sh.players[1].shield = [true, false]
  roll(sh, 5)
  const evSh = L.move(sh, 0)
  assert.ok(evSh.some((e) => e.t === 'shieldBlock'))
  assert.equal(sh.players[1].pos[0], 31)
  assert.equal(sh.players[1].shield[0], false)

  // 神秘奇遇盲盒（abs 10）
  const my = set(mk({ level: 1 }), 0, [5, -1])
  roll(my, 5)
  const evMy = L.move(my, 0)
  assert.ok(evMy.some((e) => e.t === 'mystery'))

  // 亲子合作：同格触发太空击掌
  const co = set(mk({ level: 1, mode: 'coop' }), 0, [0, -1])
  set(co, 1, [31, -1])
  roll(co, 5)
  const evCo = L.move(co, 0)
  assert.ok(evCo.some((e) => e.t === 'highfive'))
  assert.equal(co.players[0].pos[0], 7)
  assert.equal(co.players[1].stars, 1)
})
