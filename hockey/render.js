import { POWERS, RINK, RULES, between, holder, stick } from './game.js'

const { cx, cy, goalHalf, depth } = RINK
const TAU = Math.PI * 2
// Everything is drawn in a 1600 x 900 space that is scaled to fit the window.
const DESIGN = { width: 1600, height: 900 }
// The scoreboard's band across the top of the scene.
const HUD = 104
// Player 1 defends the left goal in coral, and player 2 the right goal in blue.
const TEAM = [
  { color: '#ff5a4e', pale: '#ffe3de', deep: '#9a241c' },
  { color: '#2f8dff', pale: '#d9e9ff', deep: '#12489c' },
]
const POWER = {
  giant: { color: '#22b877', tag: 'GIANT' },
  shrink: { color: '#b877ff', tag: 'SHRINK' },
  turbo: { color: '#ff9a2e', tag: 'TURBO' },
  freeze: { color: '#3fd0e6', tag: 'FREEZE' },
  barrier: { color: '#ffd23f', tag: 'SHIELD' },
}
const NAMES = {
  giant: 'Giant striker',
  shrink: 'Shrink rival',
  turbo: 'Turbo puck',
  freeze: 'Ice freeze',
  barrier: 'Goal barrier',
}
const STICK = { body: '#1d2a3a', accent: '#ffd23f' }
// How long a tail lasts behind the puck and behind a striker, in seconds.
const PUCK_TAIL = 0.11
const STRIKER_TAIL = 0.08
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value))
// Rises smoothly from 0 at `low` to 1 at `high`, with no sudden start or stop.
const ramp = (value, low, high) => {
  const t = clamp((value - low) / (high - low))
  return t * t * (3 - 2 * t)
}
// Colours arrive as hex. Tint turns one into red, green and blue for use at any transparency.
const tint = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(',')
const shade = (hex, alpha) => `rgba(${tint(hex)}, ${alpha})`
// The direction from a goal back towards centre ice.
const inward = (x) => (x > cx ? Math.PI : 0)

// The clock reads down in a timed match and up the rest of the time.
export function clock(seconds, up = false) {
  const t = Math.max(0, up ? Math.floor(seconds + 1e-6) : Math.ceil(seconds - 1e-6))
  return `${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}`
}

// The canvas layer: rink, pieces, effects and scoreboard. It reads a game and never
// changes it. `calm` keeps the picture still for players who ask for less motion.
export function createStage(canvas, calm) {
  const ctx = canvas.getContext('2d')
  // The rink and the rest of the scenery never move, so they live on their own canvas.
  const ice = document.createElement('canvas')
  // How the rink fits the window: its scale, and where its corner lands.
  let view = { w: 0, h: 0, dpr: 1, scale: 1, ox: 0, oy: 0 }
  const sparks = []
  const shards = []
  const rings = []
  const floats = []
  // Recent positions of the puck and each striker, for their trails.
  const trails = [[], [], []]
  let glide = null // the slide back to the marks after a goal
  let from = null // where the pieces stood just before a face-off
  let go = 9 // seconds since play was called
  let overtime = 9 // seconds since overtime was called
  const scoreAge = [9, 9] // seconds since each score last changed
  let scorer = 0

  function reset() {
    for (const list of [sparks, shards, rings, floats, ...trails]) list.length = 0
    glide = from = null
    go = overtime = 9
    scoreAge[0] = scoreAge[1] = 9
  }

  function resize() {
    const w = innerWidth
    const h = innerHeight
    // Sharp on dense screens, without asking for a canvas larger than a 4K frame.
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(8300000 / (w * h)))
    const scale = Math.min(w / DESIGN.width, h / DESIGN.height)
    view = { w, h, dpr, scale, ox: (w - DESIGN.width * scale) / 2, oy: (h - DESIGN.height * scale) / 2 }
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    paintRink()
  }

  // Call before the simulation steps. If this turns out to be the moment of a
  // face-off, the pieces are still where the goal left them.
  function watch(game) {
    if (game.phase === 'goal') from = [game.puck, ...game.strikers].map((o) => ({ x: o.x, y: o.y }))
  }

  // What the picture does in answer to a simulation event.
  function react(e, game) {
    switch (e.type) {
      case 'hit': {
        const force = e.speed / RULES.maxPuck
        const striker = game.strikers[e.player]
        const toward = Math.atan2(e.y - striker.y, e.x - striker.x)
        spark(e.x, e.y, toward, 1.9, calm ? 3 : 5 + Math.round(force * 11), 260 + force * 520, '#ffffff', 2.4)
        if (force > 0.6) ring(e.x, e.y, 12, 150, 0.28, TEAM[e.player].color, 3)
        break
      }
      case 'wall':
      case 'stick': {
        const away = Math.atan2(game.puck.vy, game.puck.vx)
        const count = calm ? 2 : 3 + Math.round((e.speed / RULES.maxPuck) * 7)
        const color = e.type === 'stick' ? STICK.accent : '#ffffff'
        spark(e.x, e.y, away, 1.7, count, 220 + e.speed * 0.1, color, 2)
        break
      }
      case 'post':
        spark(e.x, e.y, game.puck.x > e.x ? 0 : Math.PI, 2.4, 8, 380, '#ffffff', 2.2)
        break
      case 'block':
        spark(e.x, e.y, inward(e.x), 2, calm ? 4 : 12, 520, POWER.barrier.color, 2.6)
        ring(e.x, e.y, 20, 190, 0.36, POWER.barrier.color, 4)
        break
      case 'goal':
        ring(e.x, e.y, 30, 420, 0.7, TEAM[e.player].color, 7)
        shard(e.x, e.y, inward(e.x), calm ? 6 : 22, TEAM[e.player].color)
        scorer = e.player
        scoreAge[e.player] = 0
        break
      case 'pickup': {
        const striker = game.strikers[e.player]
        const color = POWER[e.kind].color
        spark(e.x, e.y, 0, TAU, calm ? 5 : 16, 420, color, 2.6)
        ring(e.x, e.y, 22, 110, 0.4, color, 4)
        floats.push({
          text: NAMES[e.kind],
          x: striker.x,
          y: striker.y - striker.r - 26,
          age: 0,
          life: 1.3,
          color,
        })
        break
      }
      case 'go':
        go = 0
        break
      case 'overtime':
        overtime = 0
        break
    }
  }

  // Move the effects on. Nothing moves while a menu is open, and a hard hit
  // stops the picture for an instant along with the simulation.
  function step(dt, game, paused) {
    const pace = paused ? 0 : game.freeze > 0 ? dt * 0.15 : dt
    go += dt
    overtime += dt
    scoreAge[0] += dt
    scoreAge[1] += dt
    if (from && game.phase === 'countdown') {
      glide = { age: 0, from }
      from = null
    }
    if (glide && (glide.age += pace) > 0.45) glide = null
    for (const [kind, list] of [sparks, shards, rings, floats].entries()) {
      for (const p of list) {
        p.age += pace
        if (p.vx === undefined) continue
        p.x += p.vx * pace
        p.y += p.vy * pace
        p.vx *= 1 - 2.2 * pace
        p.vy *= 1 - 2.2 * pace
        if (kind === 1) p.turn += p.spin * pace
      }
      for (let n = list.length - 1; n >= 0; n--) if (list[n].age >= list[n].life) list.splice(n, 1)
    }
    if (paused) return
    const at = place(game)
    const speed = [
      Math.hypot(game.puck.vx, game.puck.vy),
      Math.hypot(game.strikers[0].ax, game.strikers[0].ay),
      Math.hypot(game.strikers[1].ax, game.strikers[1].ay),
    ]
    at.forEach((spot, i) => {
      const span = i ? STRIKER_TAIL : PUCK_TAIL
      for (const p of trails[i]) p.age += pace
      trails[i].push({ x: spot.x, y: spot.y, speed: speed[i], age: 0 })
      for (let n = trails[i].length - 1; n >= 0; n--) if (trails[i][n].age > span) trails[i].splice(n, 1)
    })
  }

  // Where the puck and the strikers are drawn. The simulation moves in 240 Hz ticks, so a
  // frame that falls between two ticks shows the pieces part-way between them. After a goal
  // they slide to their marks instead of jumping there.
  function place(game) {
    const blend = between(game)
    const out = [game.puck, ...game.strikers].map((o) => ({
      x: o.px + (o.x - o.px) * blend,
      y: o.py + (o.y - o.py) * blend,
    }))
    if (glide) {
      const left = 1 - glide.age / 0.45
      out.forEach((at, i) => {
        at.x += (glide.from[i].x - at.x) * left * left
        at.y += (glide.from[i].y - at.y) * left * left
      })
    }
    return out
  }

  function spark(x, y, angle, spread, count, speed, color, size) {
    for (let n = 0; n < count; n++) {
      const a = angle + (Math.random() - 0.5) * spread
      const v = speed * (0.35 + Math.random() * 0.65)
      sparks.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        age: 0,
        life: 0.28 + Math.random() * 0.22,
        tint: tint(color),
        size,
      })
    }
    if (sparks.length > 420) sparks.splice(0, sparks.length - 420)
  }
  function ring(x, y, from, to, life, color, width) {
    rings.push({ x, y, from, to, age: 0, life, color, width })
  }
  // Ice splits into slivers that tumble as they slide.
  function shard(x, y, angle, count, color) {
    for (let n = 0; n < count; n++) {
      const a = angle + (Math.random() - 0.5) * 2.2
      const v = 160 + Math.random() * 420
      shards.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        age: 0,
        life: 0.6 + Math.random() * 0.5,
        turn: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 16,
        size: 4 + Math.random() * 7,
        tint: tint(Math.random() < 0.6 ? '#ffffff' : color),
      })
    }
  }

  function draw(now, game) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(ice, 0, 0)
    const { dpr, scale, ox, oy } = view
    // A hard shot shakes the rink. The effect eases away in the simulation.
    const force = calm ? 0 : game.shake
    ctx.setTransform(
      dpr * scale,
      0,
      0,
      dpr * scale,
      dpr * (ox + Math.sin(now * 0.09) * 11 * force * scale),
      dpr * (oy + Math.cos(now * 0.13) * 7 * force * scale),
    )
    drawShields(now, game)
    drawOrb(now, game)
    drawTrails(game)
    const [puck, ...strikers] = place(game)
    strikers.forEach((at, i) => drawStriker(i, at, game))
    drawPuck(puck, game)
    drawStick(game)
    drawEffects()
    // The scoreboard stays still while the rink shakes.
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy)
    drawScoreboard(game)
    drawBanners(game)
  }

  function paintRink() {
    const { w, h, dpr, scale, ox, oy } = view
    // The window's top-left corner, measured in rink units.
    const edge = -ox / scale
    const ceiling = -oy / scale
    ice.width = canvas.width
    ice.height = canvas.height
    const c = ice.getContext('2d')
    c.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy)

    const x = RINK.left
    const y = RINK.top
    const width = RINK.right - x
    const height = RINK.bottom - y
    const outline = () => round(c, x - 15, y - 15, width + 30, height + 30, RINK.radius + 15)

    const wash = c.createRadialGradient(cx, cy, 150, cx, cy, 1050)
    wash.addColorStop(0, '#182a42')
    wash.addColorStop(1, '#0b1220')
    c.fillStyle = wash
    c.fillRect(edge, ceiling, w / scale, h / scale)

    // Boards throw a shadow, then stand as a pale rail around the ice.
    c.save()
    c.shadowColor = 'rgba(0, 0, 0, 0.6)'
    c.shadowBlur = 28
    c.shadowOffsetY = 14
    outline()
    c.fillStyle = '#22303f'
    c.fill()
    c.restore()
    outline()
    const boards = c.createLinearGradient(0, y - 15, 0, y + 45)
    boards.addColorStop(0, '#f8fbfe')
    boards.addColorStop(1, '#c9d6e2')
    c.lineWidth = 22
    c.strokeStyle = boards
    c.stroke()

    outline()
    const sheet = c.createLinearGradient(0, y, 0, y + height)
    sheet.addColorStop(0, '#f0f8fd')
    sheet.addColorStop(1, '#d2e5f1')
    c.fillStyle = sheet
    c.fill()
    c.save()
    round(c, x, y, width, height, RINK.radius)
    c.clip()

    // Frost: pale patches where the ice was last smoothed.
    for (let n = 0; n < 70; n++) {
      c.globalAlpha = 0.05 + Math.random() * 0.09
      c.fillStyle = Math.random() < 0.7 ? '#ffffff' : '#bcd8ea'
      c.beginPath()
      c.ellipse(
        x + Math.random() * width,
        y + Math.random() * height,
        40 + Math.random() * 130,
        14 + Math.random() * 40,
        Math.random() * TAU,
        0,
        TAU,
      )
      c.fill()
    }
    c.globalAlpha = 1
    // Shade that falls from the boards onto the ice.
    for (const [line, alpha] of [
      [56, 0.06],
      [32, 0.07],
      [15, 0.09],
    ]) {
      round(c, x, y, width, height, RINK.radius)
      c.lineWidth = line
      c.strokeStyle = `rgba(70, 110, 150, ${alpha})`
      c.stroke()
    }

    // Centre line, face-off circle and dot.
    c.fillStyle = '#e2473c'
    c.fillRect(cx - 4, y, 8, height)
    c.strokeStyle = c.fillStyle = '#2f6fd0'
    c.lineWidth = 5
    c.beginPath()
    c.arc(cx, cy, 112, 0, TAU)
    c.stroke()
    c.beginPath()
    c.arc(cx, cy, 9, 0, TAU)
    c.fill()
    // Each goal wears its defender's colour in a crease.
    for (const side of [0, 1]) {
      c.beginPath()
      c.arc(
        side ? RINK.right : x,
        cy,
        150,
        side ? Math.PI / 2 : -Math.PI / 2,
        side ? (Math.PI * 3) / 2 : Math.PI / 2,
      )
      c.fillStyle = shade(TEAM[side].color, 0.2)
      c.fill()
      c.lineWidth = 4
      c.strokeStyle = TEAM[side].color
      c.stroke()
    }
    c.restore()

    // A pocket with a net behind each goal mouth, between two posts.
    for (const side of [0, 1]) {
      const mouth = side ? RINK.right : x
      c.fillStyle = '#0a1420'
      round(
        c,
        side ? mouth : mouth - depth,
        cy - goalHalf,
        depth,
        goalHalf * 2,
        side ? [0, 12, 12, 0] : [12, 0, 0, 12],
      )
      c.fill()
      c.lineWidth = 1.5
      c.strokeStyle = 'rgba(255, 255, 255, 0.16)'
      for (let n = 1; n < 4; n++) {
        const across = mouth + (side ? 1 : -1) * n * 12
        c.beginPath()
        c.moveTo(across, cy - goalHalf)
        c.lineTo(across, cy + goalHalf)
        c.stroke()
      }
      for (const down of [-0.5, 0, 0.5]) {
        c.beginPath()
        c.moveTo(mouth, cy + down * goalHalf * 2)
        c.lineTo(mouth + (side ? 1 : -1) * depth, cy + down * goalHalf * 2)
        c.stroke()
      }
      for (const down of [-1, 1]) {
        c.beginPath()
        c.arc(mouth, cy + down * goalHalf, 7, 0, TAU)
        c.fillStyle = TEAM[side].color
        c.fill()
        c.lineWidth = 2.5
        c.strokeStyle = '#ffffff'
        c.stroke()
      }
    }

    // The scoreboard's band shades the top of the scene.
    const band = c.createLinearGradient(0, 0, 0, HUD)
    band.addColorStop(0, 'rgba(8, 14, 26, 0.9)')
    band.addColorStop(0.75, 'rgba(8, 14, 26, 0.5)')
    band.addColorStop(1, 'rgba(8, 14, 26, 0)')
    c.fillStyle = band
    c.fillRect(edge, ceiling, w / scale, HUD - ceiling)
  }

  // A goal barrier is a glowing bow across its goal mouth.
  function drawShields(now, game) {
    for (const side of [0, 1]) {
      if (game.effects[side].barrier <= 0) continue
      const mouth = side ? RINK.right : RINK.left
      ctx.save()
      ctx.lineCap = 'round'
      ctx.globalAlpha = 0.6 + 0.25 * Math.sin(now / 130)
      ctx.shadowColor = POWER.barrier.color
      ctx.shadowBlur = 18
      ctx.strokeStyle = POWER.barrier.color
      ctx.lineWidth = 7
      ctx.beginPath()
      ctx.moveTo(mouth, cy - goalHalf + 5)
      ctx.quadraticCurveTo(mouth + (side ? -30 : 30), cy, mouth, cy + goalHalf - 5)
      ctx.stroke()
      ctx.restore()
    }
  }

  function drawOrb(now, game) {
    const orb = game.orb
    if (!orb) return
    const color = POWER[orb.kind].color
    ctx.save()
    ctx.translate(orb.x, orb.y)
    const halo = ctx.createRadialGradient(0, 0, 8, 0, 0, 46)
    halo.addColorStop(0, color)
    halo.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.globalAlpha = 0.3 + 0.2 * Math.sin(now / 220)
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(0, 0, 46, 0, TAU)
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(0, 0, 20, 0, TAU)
    ctx.fill()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(0, 0, 16, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = ctx.fillStyle = '#ffffff'
    ctx.lineWidth = 2.6
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.beginPath()
    // Each power has a simple white mark.
    if (orb.kind === 'giant' || orb.kind === 'shrink') {
      const way = orb.kind === 'giant' ? -1 : 1
      ctx.moveTo(0, 7 * way)
      ctx.lineTo(0, -7 * way)
      ctx.moveTo(-5, -2 * way)
      ctx.lineTo(0, -7 * way)
      ctx.lineTo(5, -2 * way)
    } else if (orb.kind === 'turbo') {
      ctx.moveTo(2, -8)
      ctx.lineTo(-5, 1)
      ctx.lineTo(-0.5, 1)
      ctx.lineTo(-2, 8)
      ctx.lineTo(5, -1)
      ctx.lineTo(0.5, -1)
      ctx.closePath()
    } else if (orb.kind === 'freeze') {
      for (let n = 0; n < 3; n++) {
        const a = (n * TAU) / 6
        ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8)
        ctx.lineTo(-Math.cos(a) * 8, -Math.sin(a) * 8)
      }
    } else {
      for (const across of [-5, 0, 5]) {
        ctx.moveTo(across, -6)
        ctx.lineTo(across, 6)
      }
    }
    ctx.stroke()
    ctx.restore()
  }

  // Fast movement leaves a tail behind the puck and the strikers.
  function drawTrails(game) {
    const [puck, ...strikers] = place(game)
    ;[puck, ...strikers].forEach((at, i) => {
      const trail = trails[i]
      if (trail.length < 2) return
      const span = i ? STRIKER_TAIL : PUCK_TAIL
      const fire = !i && game.puck.fire > 0
      const half = (i ? game.strikers[i - 1].r * 1.3 : 30) / 2
      // The tail's strength follows speed smoothly, so it never pops in or out.
      const speed = trail[trail.length - 1].speed
      const strength = fire ? 1 : i ? ramp(speed, 240, 720) : ramp(speed, 280, 1700)
      const tail = trail[0]
      if (strength < 0.01 || Math.hypot(at.x - tail.x, at.y - tail.y) < 1) return
      // The tail is one ribbon, widest at the piece and tapering to a point where it is
      // oldest. One shape painted once has the same shade at every refresh rate.
      const points = [...trail.slice(0, -1), { x: at.x, y: at.y, age: 0 }]
      const left = []
      const right = []
      for (const [n, p] of points.entries()) {
        const a = points[Math.max(0, n - 1)]
        const b = points[Math.min(points.length - 1, n + 1)]
        const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const w = half * clamp(1 - p.age / span)
        const nx = (-(b.y - a.y) / length) * w
        const ny = ((b.x - a.x) / length) * w
        left.push([p.x + nx, p.y + ny])
        right.push([p.x - nx, p.y - ny])
      }
      ctx.beginPath()
      for (const [x, y] of [...left, ...right.reverse()]) ctx.lineTo(x, y)
      ctx.closePath()
      // It fades along its length, from the piece back to its oldest point.
      const paint = ctx.createLinearGradient(tail.x, tail.y, at.x, at.y)
      const peak = strength * (fire ? 0.8 : i ? 0.5 : 0.65)
      const color = fire ? '#ff7a1e' : i ? TEAM[i - 1].color : '#2d5a8c'
      paint.addColorStop(0, shade(color, 0))
      paint.addColorStop(0.5, shade(color, peak * 0.25))
      paint.addColorStop(1, shade(fire ? '#ffd23f' : color, peak))
      ctx.fillStyle = paint
      if (fire) ctx.globalCompositeOperation = 'lighter'
      ctx.fill()
      ctx.globalCompositeOperation = 'source-over'
    })
  }

  function drawStriker(i, at, game) {
    const striker = game.strikers[i]
    const team = TEAM[i]
    const r = striker.r
    ctx.save()
    ctx.translate(at.x, at.y)
    ctx.fillStyle = 'rgba(20, 40, 70, 0.26)'
    ctx.beginPath()
    ctx.ellipse(3, 7, r * 1.03, r * 0.9, 0, 0, TAU)
    ctx.fill()
    const body = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r)
    body.addColorStop(0, team.pale)
    body.addColorStop(0.6, team.color)
    body.addColorStop(1, team.deep)
    ctx.fillStyle = body
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, TAU)
    ctx.fill()
    // A ring and a handle give the disc its shape.
    ctx.lineWidth = Math.max(2, r * 0.075)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.74, 0, TAU)
    ctx.stroke()
    ctx.fillStyle = team.deep
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.3, 0, TAU)
    ctx.fill()
    ctx.fillStyle = team.pale
    ctx.beginPath()
    ctx.arc(-r * 0.08, -r * 0.1, r * 0.17, 0, TAU)
    ctx.fill()
    // Ice Freeze coats the striker in frost.
    if (game.effects[i].freeze > 0) {
      ctx.fillStyle = 'rgba(150, 232, 245, 0.5)'
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, TAU)
      ctx.fill()
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
      ctx.lineWidth = 2
      ctx.lineCap = 'round'
      for (let n = 0; n < 3; n++) {
        const a = (n * TAU) / 6
        ctx.beginPath()
        ctx.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62)
        ctx.lineTo(-Math.cos(a) * r * 0.62, -Math.sin(a) * r * 0.62)
        ctx.stroke()
      }
    }
    ctx.restore()
    // Each power shows the time it has left as a ring around the player holding it.
    // A second power gets its own ring outside the first.
    let rim = r + 9
    for (const kind of POWERS) {
      const left = game.effects[holder(i, kind)][kind]
      if (left <= 0) continue
      ctx.lineCap = 'round'
      for (const [span, width, color] of [
        [TAU, 3, 'rgba(255, 255, 255, 0.55)'],
        [(TAU * left) / RULES.duration, 4.5, POWER[kind].color],
      ]) {
        ctx.beginPath()
        ctx.arc(at.x, at.y, rim, -TAU / 4, -TAU / 4 + span)
        ctx.lineWidth = width
        ctx.strokeStyle = color
        ctx.stroke()
      }
      rim += 8
    }
  }

  function drawPuck(at, game) {
    const puck = game.puck
    // The puck lands oversized on its face-off spot and settles to size.
    const settle = glide ? (1 - glide.age / 0.45) ** 2 : 0
    const squash = calm ? 0 : puck.squash * 0.3
    const pop = 1 + 0.5 * settle
    ctx.save()
    ctx.translate(at.x, at.y)
    ctx.fillStyle = 'rgba(15, 30, 55, 0.3)'
    ctx.beginPath()
    ctx.ellipse(2, 6, puck.r * pop, puck.r * 0.88 * pop, 0, 0, TAU)
    ctx.fill()
    // Only the stretch from a hard hit follows the puck's direction. Its shine stays put,
    // lit from the upper left like the strikers, so it does not jump when the puck turns.
    const heading = Math.atan2(puck.vy, puck.vx)
    ctx.rotate(heading)
    ctx.scale((1 + squash) * pop, (1 - squash * 0.7) * pop)
    ctx.rotate(-heading)
    const disc = ctx.createRadialGradient(-5, -6, 2, 0, 0, puck.r)
    disc.addColorStop(0, '#55697e')
    disc.addColorStop(1, '#0d1520')
    ctx.fillStyle = disc
    ctx.beginPath()
    ctx.arc(0, 0, puck.r, 0, TAU)
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)'
    ctx.stroke()
    ctx.restore()
    // A turbo puck burns until the other player touches it.
    if (puck.fire > 0) {
      ctx.globalCompositeOperation = 'lighter'
      const glow = ctx.createRadialGradient(at.x, at.y, 6, at.x, at.y, 54)
      glow.addColorStop(0, `rgba(255, 170, 40, ${0.65 * Math.min(1, puck.fire)})`)
      glow.addColorStop(1, 'rgba(255, 90, 0, 0)')
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(at.x, at.y, 54, 0, TAU)
      ctx.fill()
      ctx.globalCompositeOperation = 'source-over'
    }
  }

  // The spinning stick turns above the ice, so the strikers pass beneath it. Like them it is
  // drawn part-way between two ticks.
  function drawStick(game) {
    if (!game.options.spinner) return
    const { half, r } = RULES.stick
    const at = stick(game, game.before + (game.elapsed - game.before) * between(game))
    const bar = () => round(ctx, -half - r, -r, (half + r) * 2, r * 2, r)
    ctx.save()
    ctx.translate(at.x + 3, at.y + 8)
    ctx.rotate(at.angle)
    bar()
    ctx.fillStyle = 'rgba(20, 40, 70, 0.26)'
    ctx.fill()
    ctx.restore()
    ctx.save()
    ctx.translate(at.x, at.y)
    ctx.rotate(at.angle)
    bar()
    ctx.fillStyle = STICK.body
    ctx.fill()
    // A bright band near each end makes the turn easy to follow.
    ctx.fillStyle = STICK.accent
    for (const end of [-1, 1]) ctx.fillRect(end * (half - 16) - 9, -r, 18, r * 2)
    bar()
    ctx.lineWidth = 2.5
    ctx.strokeStyle = '#ffffff'
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, r + 3, 0, TAU)
    ctx.fillStyle = STICK.body
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, 4.5, 0, TAU)
    ctx.fillStyle = STICK.accent
    ctx.fill()
    ctx.restore()
  }

  function drawEffects() {
    ctx.lineCap = 'round'
    // Sparks are short streaks along their own path.
    for (const p of sparks) {
      ctx.strokeStyle = `rgba(${p.tint}, ${(1 - p.age / p.life) * 0.9})`
      ctx.lineWidth = p.size
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035)
      ctx.stroke()
    }
    // Shards are slivers of ice.
    for (const p of shards) {
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.turn)
      ctx.fillStyle = `rgba(${p.tint}, ${1 - (p.age / p.life) ** 2})`
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    // Rings spread out from a hit, a pickup or a goal.
    for (const p of rings) {
      const k = p.age / p.life
      ctx.strokeStyle = shade(p.color, (1 - k) * 0.8)
      ctx.lineWidth = p.width * (1 - k * 0.6)
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.from + (p.to - p.from) * (1 - (1 - k) ** 2), 0, TAU)
      ctx.stroke()
    }
    // A power's name rises from the striker that claimed it.
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '800 20px Nunito, sans-serif'
    for (const p of floats) {
      ctx.fillStyle = shade(p.color, Math.min(1, (p.life - p.age) / 0.4))
      ctx.fillText(p.text, p.x, p.y - p.age * 34)
    }
  }

  function drawScoreboard(game) {
    const timed = game.options.mode === 'timed'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const side of [0, 1]) {
      // A score grows for a moment when it changes.
      const pop = calm ? 1 : 1 + 0.4 * Math.max(0, 1 - scoreAge[side] / 0.45) ** 2
      ctx.textAlign = 'center'
      ctx.save()
      ctx.translate(side ? 1462 : 138, 50)
      ctx.scale(pop, pop)
      ctx.fillStyle = TEAM[side].color
      ctx.font = '800 14px Nunito, sans-serif'
      ctx.fillText(`PLAYER ${side + 1}`, 0, -38)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
      ctx.font = '46px Anton, sans-serif'
      ctx.fillText(game.score[side], 0, 0)
      ctx.restore()
      // Each power a player holds has a bar that runs out beside their score.
      let slot = 0
      for (const kind of POWERS) {
        const left = game.effects[holder(side, kind)][kind]
        if (left <= 0) continue
        const at = side ? 1400 - 64 - slot * 84 : 200 + slot * 84
        ctx.textAlign = 'left'
        ctx.fillStyle = POWER[kind].color
        ctx.font = '800 11px Nunito, sans-serif'
        ctx.fillText(POWER[kind].tag, at, 42)
        for (const [span, color] of [
          [64, 'rgba(255, 255, 255, 0.2)'],
          [(64 * left) / RULES.duration, POWER[kind].color],
        ]) {
          round(ctx, at, 50, span, 6, 3)
          ctx.fillStyle = color
          ctx.fill()
        }
        slot++
      }
    }
    const overtime = game.overtime
    const label = overtime
      ? 'OVERTIME · NEXT GOAL WINS'
      : timed
        ? `${game.options.minutes}-MINUTE MATCH`
        : game.options.mode === 'sudden'
          ? 'SUDDEN DEATH'
          : `FIRST TO ${game.options.target}`
    const low = timed && !overtime && game.clock < 10
    ctx.textAlign = 'center'
    ctx.fillStyle = 'rgba(175, 195, 220, 0.95)'
    ctx.font = '800 14px Nunito, sans-serif'
    ctx.fillText(label, cx, 16)
    round(ctx, cx - 66, 30, 132, 46, 23)
    ctx.fillStyle = low ? 'rgba(255, 90, 78, 0.28)' : 'rgba(255, 255, 255, 0.1)'
    ctx.fill()
    ctx.fillStyle = low ? '#ff8a7c' : '#ffffff'
    ctx.font = '30px Anton, sans-serif'
    // A timed match counts down. Overtime and the other modes count up.
    const seconds = timed ? game.clock : game.elapsed
    ctx.fillText(`${overtime ? 'OT ' : ''}${clock(seconds, overtime || !timed)}`, cx, 54)
  }

  // A dark band across the rink carries a big message for a moment.
  function banner(text, sub, color, alpha) {
    const y = cy - 170
    ctx.globalAlpha = clamp(alpha)
    ctx.fillStyle = 'rgba(12, 20, 34, 0.8)'
    ctx.fillRect(-view.ox / view.scale, y - 66, view.w / view.scale, 132)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.font = '92px Anton, sans-serif'
    ctx.fillText(text, cx, y - (sub ? 14 : 0))
    if (sub) {
      ctx.fillStyle = '#ffffff'
      ctx.font = '800 24px Nunito, sans-serif'
      ctx.fillText(sub, cx, y + 44)
    }
    ctx.globalAlpha = 1
  }

  function drawBanners(game) {
    const { phase, phaseTime } = game
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (phase === 'countdown') {
      // Each count pops in, holds, then fades.
      const n = 3 - Math.floor(phaseTime / 0.8)
      const held = (phaseTime % 0.8) / 0.8
      const pop = calm ? 1 : 1.35 - 0.35 * Math.min(1, held * 4)
      ctx.save()
      ctx.translate(cx, cy - 170)
      ctx.scale(pop, pop)
      ctx.globalAlpha = held > 0.75 ? (1 - held) / 0.25 : 1
      ctx.fillStyle = 'rgba(12, 20, 34, 0.6)'
      ctx.beginPath()
      ctx.arc(0, 0, 78, 0, TAU)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = '120px Anton, sans-serif'
      ctx.fillText(n, 0, 6)
      ctx.restore()
    }
    if (go < 0.5) banner('GO!', '', '#ffffff', 1 - go / 0.5)
    if (phase === 'goal') {
      const fade = Math.min(1, phaseTime / 0.12, (RULES.celebration - phaseTime) / 0.3)
      banner('GOAL!', `Player ${scorer + 1} scores`, TEAM[scorer].color, fade)
    }
    if (overtime < 2.2) banner('OVERTIME', 'Next goal wins', POWER.barrier.color, (2.2 - overtime) / 0.4)
  }

  function round(c, x, y, width, height, radius) {
    c.beginPath()
    c.roundRect(x, y, width, height, radius)
  }

  return { resize, reset, watch, react, step, draw }
}
