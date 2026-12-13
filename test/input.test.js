import test from 'node:test'
import assert from 'node:assert/strict'
import { Controls } from '../src/input.js'

function pad(index) {
  return { index, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0 })) }
}

test('both controllers can act simultaneously, with independent trigger and stick axes', () => {
  const controls = new Controls(),
    a = pad(0),
    b = pad(1)
  a.axes[0] = -0.65
  a.buttons[7].value = 0.73
  a.buttons[4].value = 1
  b.axes[2] = 0.8
  b.axes[3] = 0.8
  b.buttons[7].value = 1
  b.buttons[3].value = 1
  const input = controls.read([a, b])
  assert.equal(input.throttle, 0.73)
  assert.equal(input.steer, -0.65)
  assert.equal(input.aim, (3 * Math.PI) / 4)
  assert.ok(input.fire && input.swap)
  assert.equal(input.ram, -1)
  assert.equal(input.boost, false)
  const held = controls.read([a, b])
  assert.ok(held.fire && !held.swap && !held.ram)
})

test('disconnect does not promote the enforcer; keyboard and a replacement driver both work', () => {
  const controls = new Controls(),
    b = pad(1)
  controls.read([pad(0), b])
  b.buttons[7].value = 1
  const input = controls.read([null, b])
  assert.ok(input.lost && input.fire && !input.throttle)
  controls.keys.add('KeyW')
  assert.equal(controls.read([null, b]).throttle, 1)
  controls.keys.clear()
  const a = pad(2)
  a.buttons[6].value = 0.42
  const next = controls.read([null, b, a])
  assert.ok(!next.lost && next.fire)
  assert.equal(next.brake, 0.42)
})
