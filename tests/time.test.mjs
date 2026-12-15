import test from 'node:test'
import assert from 'node:assert/strict'
import { limits, rules, tick } from '../src/rules.ts'
const p = { ...rules(), minutes: 10 }
const now = (day, hour) => +new Date(2026, 11, day, hour)
test('daily and weekend budget, bonus expires', () => {
  assert.equal(limits(p, 59, now(15, 11), 'tue').left, 541)
  assert.equal(limits(p, 0, now(19, 11), 'sat').left, 2700)
  const b = { ...p, bonus: 10, bonusDay: 'tue' }
  assert.equal(limits(b, 600, now(15, 11), 'tue').left, 600)
  assert.ok(limits(b, 600, now(16, 11), 'wed').reason)
})
test('overnight interval', () => {
  const b = { ...p, from: '18:00', until: '08:00' }
  assert.ok(limits(b, 0, now(15, 8), '').reason)
  for (const h of [18, 22, 0, 7]) assert.equal(limits(b, 0, now(15, h), '').reason, '')
})
test('break and voluntary rest', () => {
  const b = { ...p, session: 1, rest: 1 },
    start = now(15, 12)
  for (let i = 0; i < 60; i++) tick(b, start + i * 1000)
  assert.equal(limits(b, 60, start + 59000, '').wait, 60)
  assert.equal(limits(b, 60, start + 119000, '').wait, 0)
  tick(b, start + 119000)
  tick(b, start + 179000)
  assert.equal(b.spent, 1)
})
test('per-day budgets and multiple windows', () => {
  const week = Array.from({ length: 7 }, () => ({ minutes: 5, windows: ['09:00-11:00', '18:00-20:00'] }))
  const plan = { ...p, custom: true, week }
  assert.equal(limits(plan, 100, now(15, 10), '').left, 200)
  assert.ok(limits(plan, 0, now(15, 12), '').reason)
  assert.equal(limits(plan, 0, now(15, 18), '').reason, '')
  week[2].windows = []
  assert.ok(limits(plan, 0, now(15, 18), '').reason)
})
