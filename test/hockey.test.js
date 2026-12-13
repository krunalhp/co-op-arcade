import test from 'node:test'
import assert from 'node:assert/strict'
import {
  RINK,
  RULES,
  TICK,
  POWERS,
  advance as forward,
  between,
  createGame,
  clearPowers,
  holder,
  step,
  targetRadius,
} from '../hockey/game.js'
import { DEADZONE, Input } from '../hockey/input.js'

const still = [
  { x: 0, y: 0 },
  { x: 0, y: 0 },
]
// advance() takes one frame at a time, so long waits are fed to it in slices.
const advance = (s, input, seconds, out = []) => {
  while (seconds > 1e-9) {
    const dt = Math.min(seconds, 1 / 60)
    forward(s, input, dt, out)
    seconds -= dt
  }
  return out
}
const speed = (p) => Math.hypot(p.vx, p.vy)
const inside = (p) => p.x > RINK.left && p.x < RINK.right && p.y > RINK.top && p.y < RINK.bottom

function started(options) {
  const s = createGame({ seed: 7, powerups: false, ...options })
  advance(s, still, 3)
  assert.equal(s.phase, 'play')
  return s
}

function shot(s, player) {
  const t = s.strikers[player],
    p = s.puck
  // The puck waits far enough ahead for the striker to be at full speed when it arrives.
  const ahead = player ? -150 : 150
  Object.assign(p, { x: t.x + ahead, y: t.y, vx: 0, vy: 0 })
  const input = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ]
  input[player] = { x: player ? -1 : 1, y: 0 }
  const events = advance(s, input, 0.3)
  const hit = events.find((e) => e.type === 'hit')
  return { hit, speed: speed(p) }
}

test('the same play lands on the same puck at 60, 144 and 240 frames per second', () => {
  // Pads are read twelve times a second, a rate every refresh divides evenly, so every tick
  // gets the same input however the frames between them are sliced.
  const padsAt = (tick) => {
    const step = Math.floor(tick / 20)
    return [
      { x: Math.cos(step * 1.7 + 1), y: Math.sin(step * 2.3) },
      { x: Math.sin(step * 1.1), y: Math.cos(step * 0.7 + 2) },
    ]
  }
  const run = (hz) => {
    const s = createGame({ seed: 3, powerups: false })
    for (let n = 0; n < hz * 6; n++) forward(s, padsAt((n * 240) / hz), 1 / hz)
    return [s.puck, ...s.strikers].flatMap((o) => [o.x, o.y]).concat(s.score)
  }
  const base = run(240)
  for (const hz of [60, 144]) assert.ok(run(hz).every((v, i) => Math.abs(v - base[i]) < 1e-6))
})

test('a moving striker hands its momentum to the puck for a power shot', () => {
  const s = started()
  const { hit, speed: out } = shot(s, 0)
  assert.ok(hit && out > RULES.speed * 1.5 && out < RULES.speed * 2, `puck speed ${out}`)
  assert.ok(s.puck.vx > 0 && Math.abs(s.puck.vy) < 1)
  assert.equal(s.lastTouch, 0)
  // The striker pinned at the centre line has no real velocity, so it cannot shoot.
  const t = s.strikers[0],
    p = s.puck
  Object.assign(p, { x: RINK.cx + 1, y: RINK.cy, vx: 0, vy: 0 })
  Object.assign(t, { x: RINK.cx - t.r, y: RINK.cy })
  advance(s, [{ x: 1, y: 0 }, still[1]], 0.1)
  assert.ok(speed(p) < RULES.speed * 0.2, `pinned puck speed ${speed(p)}`)
})

test('the friction setting changes how long the puck glides, down to no friction at all', () => {
  // A slow puck crossing open ice meets neither a board nor a striker, so only ice slows it.
  const glide = (friction) => {
    const s = started({ friction })
    Object.assign(s.puck, { x: RINK.cx, y: RINK.cy, vx: 600, vy: 0 })
    advance(s, still, 0.5)
    return speed(s.puck)
  }
  // Full friction takes 0.8 of the puck's speed each second, compounding.
  const expected = { 0: 600, 0.4: 600 * Math.exp(-0.16), 1: 600 * Math.exp(-0.4) }
  for (const [friction, want] of Object.entries(expected)) {
    const got = glide(Number(friction))
    assert.ok(Math.abs(got - want) < 1, `friction ${friction}: ${got.toFixed(1)}, not ${want.toFixed(1)}`)
  }
  // Standard ice is the default.
  const s = started()
  assert.equal(s.options.friction, 0.4)
})

test('the striker speed setting scales how fast both strikers move', () => {
  const travel = (speed) => {
    const s = started({ speed })
    const from = s.strikers.map((t) => t.x)
    advance(
      s,
      [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
      ],
      0.25,
    )
    return s.strikers.map((t, i) => Math.abs(t.x - from[i]))
  }
  const normal = travel(1),
    fast = travel(1.5)
  assert.ok(normal[0] > 100 && normal[0] < RULES.speed * 0.25, `normal striker moved ${normal[0]}`)
  for (const i of [0, 1])
    assert.ok(Math.abs(fast[i] / normal[i] - 1.5) < 0.01, `ratio ${fast[i] / normal[i]}`)
})

test('each striker stays in its own half and inside the rounded corners', () => {
  const s = started()
  for (const dir of [
    [1, 0],
    [1, -1],
    [1, 1],
  ]) {
    advance(
      s,
      [
        { x: dir[0], y: dir[1] },
        { x: -dir[0], y: -dir[1] },
      ],
      2,
    )
    assert.ok(Math.abs(s.strikers[0].x + s.strikers[0].r - RINK.cx) < 1e-6)
    assert.ok(Math.abs(s.strikers[1].x - s.strikers[1].r - RINK.cx) < 1e-6)
  }
  const corners = [
    [-1, -1],
    [-1, 1],
  ]
  for (const [x, y] of corners) {
    advance(
      s,
      [
        { x, y },
        { x: -x, y },
      ],
      2,
    )
    for (const [i, t] of s.strikers.entries()) {
      assert.ok(t.x > RINK.left + t.r - 1e-6 && t.x < RINK.right - t.r + 1e-6)
      assert.ok(t.y > RINK.top + t.r - 1e-6 && t.y < RINK.bottom - t.r + 1e-6)
      // The striker rests against the corner's arc, a board-radius less its own from the centre.
      const corner = {
        x: RINK.cx + Math.sign(x) * (i ? -610 : 610),
        y: RINK.cy + Math.sign(y) * 248,
      }
      const gap = Math.hypot(t.x - corner.x, t.y - corner.y) - (RINK.radius - t.r)
      assert.ok(Math.abs(gap) < 1, `striker ${i} sits ${gap.toFixed(3)} from the boards`)
    }
  }
})

test('boards bounce the puck back and never let it through a corner', () => {
  const s = started()
  Object.assign(s.puck, { x: RINK.cx, y: RINK.cy, vx: 0, vy: -1000 })
  const events = advance(s, still, 0.6)
  assert.ok(s.puck.vy > 700 && Math.abs(s.puck.vx) < 1, [s.puck.vx, s.puck.vy])
  assert.ok(s.puck.y > RINK.top && events.some((e) => e.type === 'wall'))
  let seed = 99
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let n = 0; n < 6000; n++) {
    const input = [
      { x: rand() * 2 - 1, y: rand() * 2 - 1 },
      { x: rand() * 2 - 1, y: rand() * 2 - 1 },
    ]
    advance(s, input, TICK)
    if (n % 40 === 0) {
      const a = rand() * Math.PI * 2
      Object.assign(s.puck, { x: RINK.cx, y: RINK.cy, vx: Math.cos(a) * 2600, vy: Math.sin(a) * 2600 })
    }
    const p = s.puck
    assert.ok(Number.isFinite(p.x + p.y), 'puck position is finite')
    assert.ok(inside(p) || p.x < RINK.left || p.x > RINK.right, `puck escaped at ${p.x},${p.y}`)
  }
})

test('a goal counts for the other player, then the puck waits in the half of whoever conceded', () => {
  const s = started()
  // The match opens at centre ice.
  assert.deepEqual([s.puck.x, s.puck.y], [RINK.cx, RINK.cy])
  Object.assign(s.puck, { x: RINK.right - 30, y: RINK.cy, vx: 1500, vy: 0 })
  const events = advance(s, still, 0.5)
  assert.ok(events.some((e) => e.type === 'goal' && e.player === 0 && e.x === RINK.right))
  assert.deepEqual(s.score, [1, 0])
  assert.equal(s.phase, 'goal')
  advance(s, still, 2)
  assert.equal(s.phase, 'countdown')
  advance(s, still, 3)
  assert.equal(s.phase, 'play')
  assert.deepEqual(s.score, [1, 0])
  // Player 2 conceded and defends the right goal, so the puck is theirs to play, at rest
  // between the centre line and their striker.
  assert.deepEqual([s.puck.x, s.puck.y, speed(s.puck)], [RINK.cx + 230, RINK.cy, 0])
  assert.ok(s.puck.x < s.strikers[1].x - 100)
  // Then player 2 scores in the left goal and the puck goes to player 1's half.
  Object.assign(s.puck, { x: RINK.left + 30, y: RINK.cy, vx: -1500, vy: 0 })
  advance(s, still, 5)
  assert.deepEqual(s.score, [1, 1])
  assert.deepEqual([s.phase, s.puck.x, s.puck.y], ['play', RINK.cx - 230, RINK.cy])
})

test('the spinning stick rides up and down the centre line and bats the puck away', () => {
  const spun = (options) => {
    const s = started({ friction: 0, spinner: true, ...options })
    // Play has just begun: the stick lies level at the bottom of its run, 230 below centre ice,
    // turning clockwise. Its right half swings down and its left half swings up.
    s.elapsed = 0
    return s
  }
  const drop = (x) => {
    const s = spun()
    // The puck falls onto the stick from just above, 60 to one side of the hub.
    Object.assign(s.puck, { x: RINK.cx + x, y: RINK.cy + 230 - 9 - 18 - 3, vx: 0, vy: 600 })
    const events = advance(s, still, 0.05)
    assert.ok(
      events.some((e) => e.type === 'stick'),
      `no stick event at ${x}`,
    )
    return s.puck.vy
  }
  // The stick's surface moves at 3.2 x 60 = 192, away from the puck on the right and into it
  // on the left, and the puck leaves with 0.92 of the closing speed on top of the surface's.
  const right = drop(60),
    left = drop(-60)
  assert.ok(Math.abs(right - (192 - 0.92 * (600 - 192))) < 25, `right half sent it off at ${right}`)
  assert.ok(Math.abs(left - (-192 - 0.92 * (600 + 192))) < 25, `left half sent it off at ${left}`)

  // The fastest shot there is cannot pass through it.
  const fast = spun()
  Object.assign(fast.puck, { x: RINK.cx + 40, y: RINK.cy, vx: 0, vy: 4800 })
  advance(fast, still, 0.1)
  assert.ok(fast.puck.vy < 0 && fast.puck.y < RINK.cy + 230, `fast puck at ${fast.puck.y}`)
  assert.ok(speed(fast.puck) <= RULES.maxPuck + 1e-6)

  // A puck left at centre ice is swept off the line as the stick climbs past, a quarter of the
  // way through its seven-second trip. Without the stick it stays put.
  for (const spinner of [true, false]) {
    const s = spun({ spinner, friction: 1 })
    Object.assign(s.puck, { x: RINK.cx, y: RINK.cy, vx: 0, vy: 0 })
    advance(s, still, 1)
    assert.deepEqual([s.puck.x, s.puck.y], [RINK.cx, RINK.cy], 'the stick arrived early')
    advance(s, still, 1.5)
    assert.equal(s.puck.x !== RINK.cx || s.puck.y !== RINK.cy, spinner)
    assert.ok(inside(s.puck))
  }
})

test('the three game modes end a match by goals, by time with overtime, or at once', () => {
  const goals = started({ mode: 'goals', target: 3 })
  for (let n = 0; n < 2; n++) {
    Object.assign(goals.puck, { x: RINK.right - 30, y: RINK.cy, vx: 1500, vy: 0 })
    advance(goals, still, 4.5)
    assert.equal(goals.phase, 'play')
  }
  Object.assign(goals.puck, { x: RINK.left + 30, y: RINK.cy, vx: -1500, vy: 0 })
  advance(goals, still, 4.5)
  assert.equal(goals.phase, 'play')
  assert.deepEqual(goals.score, [2, 1])
  Object.assign(goals.puck, { x: RINK.right - 30, y: RINK.cy, vx: 1500, vy: 0 })
  advance(goals, still, 4)
  assert.equal(goals.phase, 'over')
  assert.equal(goals.winner, 0)
  assert.deepEqual(goals.effects[0], { giant: 0, shrink: 0, turbo: 0, freeze: 0, barrier: 0 })
  const sudden = started({ mode: 'sudden' })
  Object.assign(sudden.puck, { x: RINK.right - 30, y: RINK.cy, vx: 1500, vy: 0 })
  advance(sudden, still, 0.5)
  assert.equal(sudden.phase, 'goal')
  assert.equal(sudden.pending, true)
  advance(sudden, still, 2)
  assert.equal(sudden.phase, 'over')
  const timed = started({ mode: 'timed', minutes: 2 })
  // The clock only runs while the puck is in play, so the countdown has not used any of it.
  assert.ok(Math.abs(timed.clock - (120 - (3 - RULES.countdown))) < 0.05, `clock ${timed.clock}`)
  Object.assign(timed.puck, { x: RINK.left + 30, y: RINK.cy, vx: -1500, vy: 0 })
  advance(timed, still, 4.5)
  assert.deepEqual(timed.score, [0, 1])
  // Two minutes is 28,800 ticks, less the few that have already run.
  advance(timed, still, 120)
  assert.equal(timed.phase, 'over')
  assert.equal(timed.winner, 1)
  assert.equal(timed.overtime, false)
  const tie = started({ mode: 'timed', minutes: 2 })
  advance(tie, still, 122)
  assert.equal(tie.phase, 'play')
  assert.equal(tie.overtime, true)
  assert.ok(tie.clock > 0 && tie.clock < 3, `overtime clock ${tie.clock}`)
  Object.assign(tie.puck, { x: RINK.right - 30, y: RINK.cy, vx: 1500, vy: 0 })
  advance(tie, still, 0.5)
  assert.equal(tie.winner, 0)
  advance(tie, still, 2)
  assert.equal(tie.phase, 'over')
})

test('power-ups spawn on centre ice and go to whoever last touched the puck', () => {
  const s = createGame({ seed: 11 })
  advance(s, still, 3 + 9)
  assert.equal(s.orb, null)
  advance(s, still, 7)
  assert.ok(s.orb, 'an orb appears between 10 and 15 seconds')
  assert.ok(Math.abs(s.orb.x - RINK.cx) <= 76 && Math.abs(s.orb.y - RINK.cy) <= 161)
  assert.ok(POWERS.includes(s.orb.kind))
  const off = started({ powerups: false })
  advance(off, still, 40)
  assert.equal(off.orb, null)
  for (const player of [0, 1]) {
    const g = started({ powerups: true })
    advance(g, still, 16)
    // The puck starts beside the orb and rolls through it toward the middle of the rink.
    Object.assign(g.puck, {
      x: g.orb.x + (player ? -60 : 60),
      y: g.orb.y,
      vx: player ? 900 : -900,
      vy: 0,
    })
    g.lastTouch = player
    const pickup = advance(g, still, 0.2).find((e) => e.type === 'pickup')
    assert.equal(pickup?.player, player)
    assert.equal(g.orb, null)
    // The orb's power is the only one live, and its eight seconds run from the pickup.
    const live = POWERS.filter((k) => g.effects[holder(player, k)][k] > 0)
    assert.deepEqual(live, [pickup.kind])
    const left = g.effects[holder(player, pickup.kind)][pickup.kind]
    assert.ok(left <= RULES.duration && left > RULES.duration - 0.2, `${pickup.kind} has ${left}s left`)
    const own = g.effects[player],
      rival = g.effects[1 - player]
    if (own.giant) assert.equal(targetRadius(g, player), RULES.striker * 1.4)
    if (rival.shrink) assert.equal(targetRadius(g, 1 - player), RULES.striker * 0.7)
  }
})

test('each power lasts eight seconds and changes play the way it says', () => {
  const fresh = () => {
    const g = started({ powerups: true })
    clearPowers(g)
    g.orb = null
    g.orbTimer = 99
    return g
  }
  const giant = fresh()
  giant.effects[0].giant = 8
  advance(giant, still, 1)
  assert.ok(Math.abs(giant.strikers[0].r - RULES.striker * 1.4) < 0.2)
  const shrink = fresh()
  shrink.effects[1].shrink = 8
  advance(shrink, still, 1)
  assert.ok(Math.abs(shrink.strikers[1].r - RULES.striker * 0.7) < 0.2)
  // Ice Freeze slows the rival's striker to 60%. Both set off for the centre line and are
  // measured before either reaches the puck waiting at centre ice.
  const freeze = fresh()
  freeze.effects[1].freeze = 8
  advance(
    freeze,
    [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
    ],
    0.25,
  )
  const a = freeze.strikers[0].x - (RINK.cx - 400),
    b = RINK.cx + 400 - freeze.strikers[1].x
  assert.ok(Math.abs(b / a - 0.6) < 0.01, `frozen striker moved ${b / a}`)
  // Turbo doubles the next shot and is then spent.
  const plain = shot(fresh(), 0).speed,
    turbo = fresh()
  turbo.effects[0].turbo = 8
  const fired = shot(turbo, 0)
  assert.ok(Math.abs(fired.speed / plain - 2) < 1e-9, `${plain} vs ${fired.speed}`)
  assert.equal(turbo.effects[0].turbo, 0)
  assert.equal(turbo.puck.fireBy, 0)
  // A Goal Barrier stops one shot and is then gone. The striker waits off the shot's path.
  const guard = fresh()
  guard.effects[0].barrier = 8
  Object.assign(guard.strikers[0], { y: RINK.cy - 300 })
  Object.assign(guard.puck, { x: RINK.left + 60, y: RINK.cy, vx: -1500, vy: 0 })
  assert.ok(advance(guard, still, 0.3).some((e) => e.type === 'block' && e.player === 0))
  assert.deepEqual(guard.score, [0, 0])
  assert.equal(guard.effects[0].barrier, 0)
  assert.ok(guard.puck.vx > 0)
  Object.assign(guard.puck, { x: RINK.left + 60, y: RINK.cy, vx: -1500, vy: 0 })
  advance(guard, still, 0.3)
  assert.deepEqual(guard.score, [0, 1])
  // The fastest shot cannot slip across the goal line between two ticks.
  const quick = fresh()
  quick.effects[0].barrier = 8
  Object.assign(quick.puck, { x: RINK.left + 19, y: RINK.cy, vx: -RULES.turboMax, vy: 0 })
  assert.ok(advance(quick, still, 0.05).some((e) => e.type === 'block' && e.player === 0))
  assert.deepEqual(quick.score, [0, 0])
  assert.equal(quick.effects[0].barrier, 0)
  // Everything expires after eight seconds of play.
  const all = fresh()
  for (const k of POWERS) all.effects[0][k] = 8
  assert.equal(advance(all, still, 8.2).filter((e) => e.type === 'expire').length, POWERS.length)
  assert.ok(POWERS.every((k) => all.effects[0][k] === 0))
  // Timers wait while a hard hit freezes play.
  const held = fresh()
  held.effects[0].giant = 8
  Object.assign(held.puck, { x: held.strikers[0].x + 60, y: RINK.cy, vx: -2600, vy: 0 })
  held.lastTouch = 1
  const push = [{ x: 1, y: 0 }, still[1]]
  assert.ok(advance(held, push, 0.01).some((e) => e.type === 'hit'))
  assert.ok(held.freeze > 0)
  const waiting = held.effects[0].giant
  advance(held, push, 0.02)
  assert.equal(held.effects[0].giant, waiting)
  advance(held, push, 0.1)
  assert.ok(held.effects[0].giant < waiting)
})

test('step is one tick and refuses to advance a finished match', () => {
  const s = createGame({ seed: 1 })
  assert.equal(step(s).length, 1)
  assert.ok(Math.abs(s.phaseTime - TICK) < 1e-12)
  const over = started({ mode: 'sudden' })
  Object.assign(over.puck, { x: RINK.right - 30, y: RINK.cy, vx: 1500, vy: 0 })
  advance(over, still, 4)
  assert.equal(over.phase, 'over')
  assert.equal(step(over).length, 0)
})

test('a frame between two ticks can be drawn part-way between them', () => {
  // A screen draws each piece at its last position plus `between` of its last move. At
  // 144 Hz a steady puck must then move the same distance every frame, whether the frame
  // held one tick or two.
  const s = started()
  Object.assign(s.puck, { x: 300, y: 250, vx: 480, vy: 0 })
  const drawn = () => s.puck.px + (s.puck.x - s.puck.px) * between(s)
  forward(s, still, 1 / 144)
  let last = drawn()
  for (let n = 0; n < 40; n++) {
    forward(s, still, 1 / 144)
    const at = drawn()
    assert.ok(Math.abs(at - last - s.puck.vx / 144) < 0.05, `frame ${n} moved ${at - last}`)
    last = at
  }
  // After a goal the pieces stand on their marks, not part-way back from the net.
  Object.assign(s.puck, { x: RINK.right - 30, y: RINK.cy, vx: 1500, vy: 0 })
  while (s.phase !== 'countdown') forward(s, still, 1 / 144)
  assert.deepEqual([s.puck.px, s.puck.py], [RINK.cx + 230, RINK.cy])
  assert.deepEqual(
    s.strikers.map((t) => t.px),
    s.strikers.map((t) => t.x),
  )
})

function pad(index, axes = [0, 0], pressed = {}) {
  return {
    index,
    axes,
    buttons: Array.from({ length: 17 }, (_, j) => ({ pressed: !!pressed[j], value: pressed[j] ? 1 : 0 })),
  }
}

test('two controllers drive their own striker with a 0.15 deadzone and a d-pad', () => {
  const input = new Input(),
    a = pad(0, [0.1, 0.6]),
    b = pad(1, [0, 0], { 14: true })
  const first = input.sample([a, b], 1000)
  assert.deepEqual(first.pads, [true, true])
  // Outside the dead zone the stick keeps its direction and its reach is stretched to fill it.
  const tilt = Math.hypot(0.1, 0.6),
    reach = (tilt - DEADZONE) / (1 - DEADZONE)
  assert.ok(Math.abs(Math.hypot(first.move[0].x, first.move[0].y) - reach) < 1e-9)
  assert.ok(Math.abs(Math.atan2(first.move[0].y, first.move[0].x) - Math.atan2(0.6, 0.1)) < 1e-9)
  assert.deepEqual(first.move[1], { x: -1, y: 0 })
  const tiny = new Input().sample([pad(2, [0.149, 0])], 1000)
  assert.deepEqual(tiny.move[0], { x: 0, y: 0 })
  assert.deepEqual(tiny.pads, [true, false])
})

test('keyboard fallback moves both strikers and menu keys fire once per press', () => {
  const input = new Input()
  input.key('KeyW', true)
  input.key('KeyD', true)
  input.key('ArrowLeft', true)
  input.key('Enter', true)
  input.key('Enter', true)
  const { move, menu, pads } = input.sample([], 1000)
  // Up is negative, so equal parts up and right make a diagonal.
  assert.ok(Math.abs(move[0].x + move[0].y) < 1e-9 && Math.abs(Math.hypot(move[0].x, move[0].y) - 1) < 1e-9)
  assert.deepEqual(move[1], { x: -1, y: 0 })
  assert.deepEqual(pads, [false, false])
  assert.equal(menu.confirm, true)
  input.key('KeyD', false)
  assert.deepEqual(input.sample([], 1001).move[0], { x: 0, y: -1 })
  assert.equal(input.sample([], 1002).menu.confirm, undefined)
})

test('a pad keeps its side when it reconnects, and losing one is reported once', () => {
  const input = new Input(),
    b = pad(1)
  input.sample([pad(0), b], 1000)
  const later = input.sample([b], 1001)
  assert.deepEqual(later.pads, [false, true])
  assert.equal(later.lost, true)
  assert.equal(input.sample([b], 1002).lost, false)
  const back = input.sample([pad(4), b], 1003)
  assert.deepEqual(back.pads, [true, true])
  assert.equal(back.lost, false)
  const swapped = new Input()
  swapped.sample([b, pad(0)], 1000)
  assert.deepEqual(swapped.pads, [true, true])
})

test('menu buttons press once, while d-pad and stick directions repeat', () => {
  const input = new Input(),
    a = pad(0, [0, 0.9])
  input.sample([a], 1000)
  input.sample([a], 1050)
  assert.equal(input.sample([a], 1090).menu.down, true)
  assert.equal(input.sample([a], 1200).menu.down, undefined)
  assert.equal(input.sample([a], 1400).menu.down, true)
  const held = new Input()
  held.sample([pad(0, [0, 0], { 0: true })], 1500)
  assert.equal(held.sample([pad(0, [0, 0], { 0: true })], 1501).menu.confirm, undefined)
  const wake = new Input().sample([pad(0, [0, 0], { 9: true })], 1500)
  assert.equal(wake.menu.pause, undefined)
})
