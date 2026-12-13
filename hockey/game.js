// Fixed 240 Hz simulation. Data in, events out: nothing here touches the DOM.
export const TICK = 1 / 240
// Design space is 1600 x 900. Goals sit in the middle of the left and right walls.
export const RINK = {
  left: 60,
  top: 108,
  right: 1540,
  bottom: 864,
  radius: 130,
  goalHalf: 92,
  depth: 46,
  cx: 800,
  cy: 486,
}
export const RULES = {
  striker: 36,
  puck: 18,
  speed: 720,
  maxPuck: 2600,
  turboMax: 4800,
  restitution: 0.92,
  wallBounce: 0.86,
  // Puck damping per second at full friction. The friction option scales it from 0 to 1.
  friction: 0.8,
  // The spinning stick: half its length, half its width, radians per second, how far its
  // hub travels either side of centre ice, and how many seconds one trip there and back takes.
  stick: { half: 90, r: 9, spin: 3.2, travel: 230, period: 7 },
  // How far from the centre line the puck waits for the player who just conceded.
  serve: 230,
  duration: 8,
  giant: 1.4,
  shrink: 0.7,
  turbo: 2,
  frozen: 0.6,
  countdown: 2.4,
  celebration: 1.6,
}
export const POWERS = ['giant', 'shrink', 'turbo', 'freeze', 'barrier']

const { cx, cy, goalHalf, depth } = RINK,
  REST = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ],
  clamp = (value, low, high) => Math.min(high, Math.max(low, value))

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    return ((t ^ (t << 14)) >>> 0) / 4294967296
  }
}

// Distance from a circle of radius r to the board it touches, with the inward normal.
// It stays positive while the whole circle is inside the rink's rounded corners.
function wall(x, y, r) {
  const a = RINK.right - cx - r,
    b = RINK.bottom - cy - r,
    c = RINK.radius - r,
    qx = Math.abs(x - cx) - (a - c),
    qy = Math.abs(y - cy) - (b - c)
  if (qx > 0 && qy > 0) {
    const dx = x - (cx + Math.sign(x - cx) * (a - c)),
      dy = y - (cy + Math.sign(y - cy) * (b - c)),
      d = Math.hypot(dx, dy)
    return { d: c - d, nx: -dx / d, ny: -dy / d }
  }
  if (qx > qy) return { d: a - Math.abs(x - cx), nx: -Math.sign(x - cx) || 1, ny: 0 }
  return { d: b - Math.abs(y - cy), nx: 0, ny: -Math.sign(y - cy) || 1 }
}

export const targetRadius = (s, i) =>
  RULES.striker * (s.effects[i].giant > 0 ? RULES.giant : 1) * (s.effects[i].shrink > 0 ? RULES.shrink : 1)

export function clearPowers(s) {
  for (const e of s.effects) for (const k of POWERS) e[k] = 0
  s.orb = null
}

// Remembers where the puck and strikers stand, so a screen can draw them between two ticks.
function mark(s) {
  s.before = s.elapsed
  s.puck.px = s.puck.x
  s.puck.py = s.puck.y
  for (const t of s.strikers) {
    t.px = t.x
    t.py = t.y
  }
}

// How far the current frame sits between the last tick and the next, from 0 to 1.
export const between = (s) => clamp(s.acc / TICK, 0, 1)

// Where the spinning stick is after `t` seconds of play. Its hub rides the centre line, from
// the bottom of its run to the top and back, while the stick turns about it.
export function stick(s, t = s.elapsed) {
  const { spin, travel, period } = RULES.stick,
    phase = (t / period) * Math.PI * 2
  return {
    x: cx,
    y: cy + travel * Math.cos(phase),
    vy: ((-travel * Math.PI * 2) / period) * Math.sin(phase),
    angle: t * spin,
  }
}

// A match opens at centre ice. After a goal the puck waits in the half of the player who conceded.
function faceOff(s) {
  const p = s.puck
  p.x = s.serve === null ? cx : cx + (s.serve ? RULES.serve : -RULES.serve)
  p.y = cy
  p.vx = p.vy = p.squash = p.fire = 0
  p.fireBy = null
  for (const [i, t] of s.strikers.entries()) {
    t.x = cx + (i ? 400 : -400)
    t.y = cy
    t.vx = t.vy = t.ax = t.ay = 0
    t.r = targetRadius(s, i)
  }
  clearPowers(s)
  s.orbTimer = 10 + s.rng() * 5
  s.lastTouch = null
  s.phase = 'countdown'
  s.phaseTime = 0
  s.freeze = 0
  s.count = 0
  // Nothing is drawn part-way to its mark: the pieces are simply there.
  mark(s)
}

export function createGame(options = {}) {
  const s = {
    // `speed` multiplies how fast the strikers move, and `friction` runs from 0 (none) to 1.
    options: {
      mode: 'goals',
      target: 5,
      minutes: 3,
      speed: 1,
      friction: 0.4,
      powerups: true,
      spinner: false,
      ...options,
    },
    score: [0, 0],
    // The player the puck is served to: nobody at the opening face-off.
    serve: null,
    phase: 'countdown',
    overtime: false,
    winner: null,
    pending: false,
    clock: 0,
    elapsed: 0,
    top: 0,
    hits: [0, 0],
    freeze: 0,
    shake: 0,
    acc: 0,
    puck: { x: cx, y: cy, vx: 0, vy: 0, r: RULES.puck, squash: 0, fire: 0, fireBy: null },
    strikers: [0, 1].map((i) => ({
      x: cx + (i ? 400 : -400),
      y: cy,
      vx: 0,
      vy: 0,
      ax: 0,
      ay: 0,
      r: RULES.striker,
    })),
    effects: [0, 1].map(() => ({ giant: 0, shrink: 0, turbo: 0, freeze: 0, barrier: 0 })),
    orb: null,
    rng: mulberry32(options.seed ?? (Math.random() * 4294967296) | 0),
  }
  s.clock = s.options.minutes * 60
  faceOff(s)
  return s
}

// Strikers follow their pads but stay inside their own half and off the boards.
function move(s, input) {
  for (const [i, t] of s.strikers.entries()) {
    let { x, y } = input[i] || REST[i]
    const m = Math.hypot(x, y)
    if (m > 1) {
      x /= m
      y /= m
    }
    const speed = RULES.speed * s.options.speed * (s.effects[i].freeze > 0 ? RULES.frozen : 1),
      k = Math.min(1, TICK * 22),
      px = t.x,
      py = t.y
    t.vx += (x * speed - t.vx) * k
    t.vy += (y * speed - t.vy) * k
    t.x += t.vx * TICK
    t.y += t.vy * TICK
    t.r += (targetRadius(s, i) - t.r) * Math.min(1, TICK * 14)
    if (i) t.x = Math.max(t.x, cx + t.r)
    else t.x = Math.min(t.x, cx - t.r)
    const w = wall(t.x, t.y, t.r)
    if (w.d < 0) {
      t.x -= w.nx * w.d
      t.y -= w.ny * w.d
    }
    // The speed the striker really moved at, which is zero while it is pinned.
    t.ax = (t.x - px) / TICK
    t.ay = (t.y - py) / TICK
  }
}

function bounce(p, nx, ny, e) {
  const vn = p.vx * nx + p.vy * ny
  if (vn >= 0) return 0
  p.vx -= (1 + e) * vn * nx
  p.vy -= (1 + e) * vn * ny
  return -vn
}

function finish(s, winner, ev) {
  s.phase = 'over'
  s.winner = winner
  ev.push({ type: 'over', winner })
}

// The striker is a moving wall: the puck's velocity relative to it reverses.
function strike(s, ev) {
  const p = s.puck
  for (const [i, t] of s.strikers.entries()) {
    const reach = t.r + p.r,
      dx = p.x - t.x,
      dy = p.y - t.y,
      d = Math.hypot(dx, dy)
    if (d >= reach) continue
    const nx = d > 1e-3 ? dx / d : i ? -1 : 1,
      ny = d > 1e-3 ? dy / d : 0
    p.x = t.x + nx * reach
    p.y = t.y + ny * reach
    const e = s.effects[i]
    if (p.fireBy !== i) p.fire = 0
    const vn = (p.vx - t.ax) * nx + (p.vy - t.ay) * ny
    if (vn >= 0) continue
    p.vx -= (1 + RULES.restitution) * vn * nx
    p.vy -= (1 + RULES.restitution) * vn * ny
    s.lastTouch = i
    s.hits[i]++
    const turbo = e.turbo > 0
    if (turbo) {
      e.turbo = 0
      p.vx *= RULES.turbo
      p.vy *= RULES.turbo
      p.fire = 1.2
      p.fireBy = i
      ev.push({ type: 'turbo', player: i })
    }
    const speed = Math.hypot(p.vx, p.vy),
      cap = turbo ? RULES.turboMax : RULES.maxPuck,
      out = Math.min(speed, cap)
    if (speed > cap) {
      p.vx *= cap / speed
      p.vy *= cap / speed
    }
    s.top = Math.max(s.top, out)
    p.squash = clamp(out / 1600, 0, 1)
    if (out > 1300) {
      s.freeze = 0.045
      s.shake = Math.max(s.shake, clamp((out - 1300) / 2400, 0, 1))
    }
    ev.push({ type: 'hit', speed: out, x: p.x - nx * p.r, y: p.y - ny * p.r, player: i })
  }
}

// The spinning stick is a moving wall as well: the puck bounces off the part it touches,
// and takes that part's speed with it.
function deflect(s, ev) {
  const p = s.puck,
    k = stick(s),
    { half, r, spin } = RULES.stick,
    ux = Math.cos(k.angle),
    uy = Math.sin(k.angle),
    // The nearest point to the puck on the stick's centre line.
    along = clamp((p.x - k.x) * ux + (p.y - k.y) * uy, -half, half),
    qx = k.x + ux * along,
    qy = k.y + uy * along,
    dx = p.x - qx,
    dy = p.y - qy,
    d = Math.hypot(dx, dy),
    reach = r + p.r
  if (d >= reach) return
  const nx = d > 1e-3 ? dx / d : -uy,
    ny = d > 1e-3 ? dy / d : ux
  p.x = qx + nx * reach
  p.y = qy + ny * reach
  // That point rides up or down with the hub and swings around it.
  const vn = (p.vx + spin * (qy - k.y)) * nx + (p.vy - k.vy - spin * (qx - k.x)) * ny
  if (vn >= 0) return
  p.vx -= (1 + RULES.restitution) * vn * nx
  p.vy -= (1 + RULES.restitution) * vn * ny
  const speed = Math.hypot(p.vx, p.vy),
    cap = p.fire > 0 ? RULES.turboMax : RULES.maxPuck
  if (speed > cap) {
    p.vx *= cap / speed
    p.vy *= cap / speed
  }
  if (-vn > 40) ev.push({ type: 'stick', speed: -vn, x: qx + nx * r, y: qy + ny * r })
}

// Boards, posts and goal shields. The pocket behind each mouth catches the puck.
function walls(s, ev) {
  const p = s.puck
  if (p.x < RINK.left || p.x > RINK.right) {
    const side = p.x < cx ? 0 : 1,
      inward = side ? -1 : 1
    // The fastest shot can cross the goal line between two ticks, so the shield catches it here too.
    if (s.effects[side].barrier > 0 && Math.abs(p.y - cy) < goalHalf) {
      s.effects[side].barrier = 0
      p.x = (side ? RINK.right : RINK.left) + inward * p.r
      bounce(p, inward, 0, RULES.wallBounce)
      ev.push({ type: 'block', player: side, x: side ? RINK.right : RINK.left, y: p.y })
      return
    }
    const back = p.x < cx ? RINK.left - depth + p.r : RINK.right + depth - p.r
    if ((p.x < cx && p.x < back) || (p.x > cx && p.x > back)) {
      p.x = back
      p.vx *= -0.3
    }
    const low = cy - goalHalf + p.r,
      high = cy + goalHalf - p.r
    if (p.y < low || p.y > high) {
      p.y = clamp(p.y, low, high)
      p.vy *= -0.5
    }
    return
  }
  const w = wall(p.x, p.y, p.r)
  if (w.d >= 0) return
  const side = p.x < cx ? 0 : 1,
    line = side ? RINK.right : RINK.left,
    inward = side ? -1 : 1,
    dy = Math.abs(p.y - cy)
  if (w.nx && !w.ny && dy < goalHalf) {
    // The puck is in a goal mouth's span, so it meets a post, a shield or nothing.
    if (dy + p.r > goalHalf) {
      const px = line,
        py = cy + Math.sign(p.y - cy) * goalHalf,
        dx = p.x - px,
        ey = p.y - py,
        d = Math.hypot(dx, ey)
      if (d >= p.r) return
      p.x = px + (dx / d) * p.r
      p.y = py + (ey / d) * p.r
      if (bounce(p, dx / d, ey / d, RULES.wallBounce)) ev.push({ type: 'post', x: px, y: py })
    } else if (s.effects[side].barrier > 0) {
      s.effects[side].barrier = 0
      p.x = line + inward * p.r
      bounce(p, inward, 0, RULES.wallBounce)
      ev.push({ type: 'block', player: side, x: line, y: p.y })
    }
    return
  }
  p.x -= w.nx * w.d
  p.y -= w.ny * w.d
  const speed = bounce(p, w.nx, w.ny, RULES.wallBounce)
  if (speed > 40) ev.push({ type: 'wall', speed, x: p.x - w.nx * p.r, y: p.y - w.ny * p.r })
}

function spawnOrb(s) {
  const p = s.puck
  for (let n = 0; n < 16; n++) {
    const x = cx + (s.rng() - 0.5) * 150,
      y = cy + (s.rng() - 0.5) * 320
    if (Math.hypot(x - p.x, y - p.y) > 80) {
      s.orb = { x, y, kind: POWERS[(s.rng() * POWERS.length) | 0] }
      return
    }
  }
  s.orb = { x: cx, y: cy - 210, kind: POWERS[(s.rng() * POWERS.length) | 0] }
}

// Freeze and Shrink Rival act on the rival, so their clock runs on the rival.
export const holder = (player, kind) => (kind === 'shrink' || kind === 'freeze' ? 1 - player : player)
const held = (s, player, kind) => s.effects[holder(player, kind)][kind] > 0

// A power that would only refresh one the player already holds is drawn again.
function grant(s, player) {
  let kind = s.orb.kind
  for (let n = 0; n < 4 && held(s, player, kind); n++) kind = POWERS[(s.rng() * POWERS.length) | 0]
  const own = s.effects[player],
    rival = s.effects[1 - player],
    target = kind === 'shrink' || kind === 'freeze' ? rival : own
  // Growing cancels being shrunk, and shrinking the rival cancels their growth.
  if (kind === 'giant') own.shrink = 0
  if (kind === 'shrink') rival.giant = 0
  target[kind] = RULES.duration
  return kind
}

function goal(s, scorer, ev) {
  s.score[scorer]++
  s.phase = 'goal'
  s.phaseTime = 0
  s.shake = 1
  s.serve = 1 - scorer
  s.pending =
    s.options.mode === 'sudden' ||
    s.overtime ||
    (s.options.mode === 'goals' && s.score[scorer] >= s.options.target)
  if (s.pending) s.winner = scorer
  // Player 1 scores in the right goal, and player 2 in the left.
  ev.push({ type: 'goal', player: scorer, x: scorer ? RINK.left : RINK.right, y: cy })
}

function play(s, ev) {
  const p = s.puck,
    f = Math.exp(-RULES.friction * s.options.friction * TICK)
  p.vx *= f
  p.vy *= f
  if (Math.hypot(p.vx, p.vy) < 6) p.vx = p.vy = 0
  p.x += p.vx * TICK
  p.y += p.vy * TICK
  p.fire = Math.max(0, p.fire - TICK)
  p.squash = Math.max(0, p.squash - TICK * 4)
  strike(s, ev)
  if (s.options.spinner) deflect(s, ev)
  walls(s, ev)
  if (p.x < RINK.left || p.x > RINK.right) {
    // The puck's centre crossed a goal line inside the mouth.
    goal(s, p.x < cx ? 1 : 0, ev)
    return
  }
  if (s.options.powerups) {
    s.orbTimer -= TICK
    if (!s.orb && s.orbTimer <= 0) spawnOrb(s)
    if (s.orb && s.lastTouch !== null && Math.hypot(p.x - s.orb.x, p.y - s.orb.y) < p.r + 20) {
      const player = s.lastTouch
      ev.push({ type: 'pickup', player, kind: grant(s, player), x: s.orb.x, y: s.orb.y })
      s.orb = null
      s.orbTimer = 10 + s.rng() * 5
    }
  }
  for (const [i, e] of s.effects.entries())
    for (const kind of POWERS) {
      if (e[kind] <= 0) continue
      e[kind] -= TICK
      if (e[kind] <= 0) {
        e[kind] = 0
        ev.push({ type: 'expire', player: i, kind })
      }
    }
  s.elapsed += TICK
  if (s.overtime) s.clock += TICK
  else if (s.options.mode === 'timed') {
    s.clock = Math.max(0, s.clock - TICK)
    if (s.clock <= 0) {
      if (s.score[0] === s.score[1]) {
        s.overtime = true
        ev.push({ type: 'overtime' })
      } else finish(s, s.score[0] > s.score[1] ? 0 : 1, ev)
    }
  }
}

// One 240 Hz tick. Events describe everything a screen or speaker might react to.
export function step(s, input = REST) {
  const ev = []
  mark(s)
  if (s.phase === 'over') return ev
  if (s.freeze > 0) {
    s.freeze = Math.max(0, s.freeze - TICK)
    return ev
  }
  s.phaseTime += TICK
  s.shake = Math.max(0, s.shake - TICK * 2.5)
  move(s, input)
  if (s.phase === 'play') play(s, ev)
  else if (s.phase === 'countdown') {
    // The puck waits on its spot and nudges away any striker that crowds it.
    const p = s.puck
    for (const [i, t] of s.strikers.entries()) {
      const need = t.r + p.r + 2,
        dx = t.x - p.x || (i ? 1 : -1),
        dy = t.y - p.y,
        d = Math.hypot(dx, dy)
      if (d < need) {
        t.x = p.x + (dx / d) * need
        t.y = p.y + (dy / d) * need
        const w = wall(t.x, t.y, t.r)
        if (w.d < 0) {
          t.x -= w.nx * w.d
          t.y -= w.ny * w.d
        }
        t.x = i ? Math.max(t.x, cx + t.r) : Math.min(t.x, cx - t.r)
      }
    }
    const count = 3 - Math.floor(s.phaseTime / 0.8)
    if (count !== s.count) {
      s.count = count
      ev.push({ type: 'count', count })
    }
    if (s.phaseTime >= RULES.countdown) {
      s.phase = 'play'
      s.phaseTime = 0
      ev.push({ type: 'go' })
    }
  } else {
    // Goal celebration: the puck settles in the net.
    const p = s.puck
    p.vx *= 0.9
    p.vy *= 0.9
    p.x += p.vx * TICK
    p.y += p.vy * TICK
    walls(s, ev)
    if (s.phaseTime >= RULES.celebration) {
      if (s.pending) finish(s, s.winner, ev)
      else faceOff(s)
    }
  }
  return ev
}

// Runs whole ticks from a frame's elapsed time, so every refresh rate plays the same.
export function advance(s, input, dt, out = []) {
  s.acc += clamp(dt, 0, 0.1)
  for (let n = 0; s.acc >= TICK && n < 30; n++) {
    s.acc -= TICK
    for (const e of step(s, input)) out.push(e)
  }
  if (s.acc >= TICK) s.acc %= TICK
  return out
}
