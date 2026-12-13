import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'

const dt = 1 / 60
function frames(game, count, input = {}) {
  for (let i = 0; i < count; i++) game.step(dt, input)
}

function emptyStreet() {
  const game = new Game(() => 0.5)
  game.enemies.length = game.props.length = 0
  return game
}

test('driving, drifting, boosting and reverse follow the street coordinates', () => {
  const game = emptyStreet(),
    p = game.player
  frames(game, 45, { throttle: 1 })
  assert.ok(p.z < 0 && p.x === 0)
  const initial = p.boost
  frames(game, 12, { throttle: 1, steer: 1, drift: true })
  assert.ok(p.drifting && p.angle > 0 && p.x > 0 && p.boost > initial)
  frames(game, 15, { boost: true })
  assert.ok(p.boosting && p.boost < initial)
  frames(game, 90, { brake: 1 })
  assert.ok(p.speed < 0)
})

test('building faces stop cars and shots on negative coordinates', () => {
  const game = emptyStreet(),
    p = game.player
  Object.assign(p, { x: -40, z: -14, angle: Math.PI / 2 })
  frames(game, 90, { throttle: 1 })
  assert.ok(p.x <= -32.1 && p.x > -33)
  game.step(dt, { fire: true, aim: Math.PI / 2 })
  frames(game, 4)
  assert.equal(game.bullets.length, 0)
})

test('the alley through block (-1,-1) permits eastbound traffic', () => {
  const game = emptyStreet(),
    p = game.player
  Object.assign(p, { x: -40, z: -20, angle: Math.PI / 2 })
  frames(game, 150, { throttle: 1 })
  assert.ok(p.x > -10)
  assert.equal(p.hp, p.maxHp)
})

test('sideswipe stuns an adjacent escort, then respects cooldown', () => {
  const game = emptyStreet(),
    e = game.spawn('escort', 1, 0)
  game.step(dt, { ram: 1 })
  frames(game, 7)
  assert.ok(e.hp < e.maxHp && e.stun > 0 && e.vx > 0)
  game.step(dt, { ram: -1 })
  assert.equal(game.events.filter((e) => e.type === 'ram').length, 1)
})

test('parry requires a fresh press in the attack window and steals the weapon', () => {
  for (const held of [true, false]) {
    const game = emptyStreet(),
      p = game.player,
      e = game.spawn('bike', 1, 0)
    Object.assign(e, { weapon: 'Chain', x: 2.3, windup: 0.08 })
    Object.assign(p, { holding: held, meleeCd: 0.3 })
    frames(game, 6, { melee: true })
    assert.equal(e.weapon, held ? 'Chain' : 'Fists')
    assert.equal(p.melee, held ? 'Bat' : 'Chain')
    assert.equal(p.hp === p.maxHp, !held)
  }
})

test('switching guns and melee cycles all tools, empty magazines auto-reload', () => {
  const game = emptyStreet(),
    p = game.player
  for (const [gun, melee] of [
    ['SMG', 'Chain'],
    ['Nailgun', 'Crowbar'],
    ['Sawed-Off', 'Fists'],
    ['Pistol', 'Bat'],
  ]) {
    game.step(dt, { cycle: true, swap: true })
    assert.deepEqual([p.gun, p.melee], [gun, melee])
  }
  frames(game, 160, { fire: true, aim: 0 })
  assert.equal(p.ammo, 0)
  assert.ok(p.reload > 0)
  frames(game, 61)
  assert.equal(p.ammo, p.maxAmmo)
})

test('props launch, damage, repair, and award boost only once', () => {
  for (const kind of ['ramp', 'hydrant', 'barrel', 'barrier', 'repair', 'cart']) {
    const game = emptyStreet(),
      p = game.player
    p.hp = 60
    game.props.push({ kind, x: 0, z: 0, angle: 0 })
    frames(game, 3)
    assert.equal(game.props.length, 0)
    if (kind === 'ramp' || kind === 'hydrant') assert.ok(p.y > 0)
    if (kind === 'barrel' || kind === 'barrier') assert.ok(p.hp < 60)
    if (kind === 'repair') assert.equal(p.hp, 80)
    if (kind === 'cart') assert.equal(p.boost, 95)
  }
})

test('pit stop freezes combat, wraps choices, and locks each player independently', () => {
  const game = emptyStreet()
  game.actTime = 180 - dt
  game.step(dt)
  const d = game.draft
  game.step(dt, { pick1: -1, confirm1: true })
  game.step(dt, { pick1: 1, pick2: 1 })
  assert.deepEqual(d.selected, [2, 1])
  assert.equal(game.phase, 'draft')
  assert.equal(game.time, dt)
  game.step(dt, { confirm2: true })
  assert.equal(game.act, 1)
  assert.deepEqual(game.player.mods, [d.choices[0][2].name, d.choices[1][1].name])
})

test('convoy cannot be skipped by waiting; overtime expires in defeat', () => {
  const game = emptyStreet()
  game.startAct(1)
  game.actTime = 180 - dt
  game.step(dt)
  assert.equal(game.phase, 'play')
  assert.equal(game.actDuration, 240)
  game.actTime = 240 - dt
  game.step(dt)
  assert.equal(game.phase, 'lost')
})

test('the shrinking zone damages outside players and death ends the run', () => {
  const game = emptyStreet()
  game.startAct(2)
  const radius = game.zone.radius
  game.player.z = radius + 5
  game.player.hp = 1
  frames(game, 10)
  assert.ok(game.zone.radius < radius)
  assert.equal(game.phase, 'lost')
  const elapsed = game.time
  game.step(dt, { fire: true })
  assert.equal(game.time, elapsed)
})

test('complete 60 Hz co-op run: drive, shoot and swing, stop in the zone, accept timed drafts', () => {
  const game = new Game(() => 0.5)
  const seen = new Set()
  let broken = false,
    ticks = 0
  for (; ticks < 15 * 60 * 60; ticks++) {
    game.step(dt, { throttle: game.act === 2 ? 0 : 1, fire: true, melee: true })
    for (const event of game.events.splice(0)) {
      seen.add(event.type)
      if (event.text === 'ARMOR BREAK!') broken = true
    }
    if (game.phase === 'lost' || game.phase === 'won') break
  }
  assert.equal(game.phase, 'won')
  assert.equal(game.act, 3)
  assert.equal(new Set(game.player.mods).size, 6)
  assert.ok(ticks >= 12 * 60 * 60)
  assert.ok(seen.has('draft') && seen.has('won') && broken)
})
