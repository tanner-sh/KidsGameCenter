import test from 'node:test'
import assert from 'node:assert/strict'
import { grantFor, validGrant } from '../shared/offline.mjs'

const player = { state: 'ready', mode: 'single', device: 'tablet', profile: { id: 'kid' } }
const day = 86400000

test('offline grants expire after last sync, including legacy 24-hour grants', () => {
  const old = { device: 'tablet', id: 'kid', until: day }
  assert.equal(validGrant(old, day - 1), true)
  assert.equal(validGrant(old, day), false)
  assert.equal(grantFor({ ...player, offline: true }, 0).until, day)
  for (const days of [1, 7, 30]) {
    const grant = grantFor({ ...player, offlineDays: days }, 100)
    assert.equal(validGrant(grant, days * day + 99), true)
    assert.equal(validGrant(grant, days * day + 100), false)
  }
})

test('only an explicitly authorized dedicated device can hold a permanent grant', () => {
  const data = { ...player, offlineDays: -1 }
  assert.ok(validGrant(grantFor(data, 0), 3650 * day))
  for (const mode of ['guest', 'shared']) assert.equal(grantFor({ ...data, mode }), null)
  for (const state of ['paused', 'unbound', 'select']) assert.equal(grantFor({ ...data, state }), null)
  for (const offlineDays of [0, -2, null, '7', 42])
    assert.equal(grantFor({ ...data, offline: true, offlineDays }), null)
  assert.equal(validGrant({ ...player, id: 'kid', until: null }), false)
})
