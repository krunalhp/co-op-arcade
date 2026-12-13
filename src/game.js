/**
 * new Game(); step(dtSeconds, input) at 60 Hz. Distances in street units.
 * HUD: game.time (elapsed play seconds), actTime (seconds this act), actDuration
 * (180, extended by 60 in overtime), title, district, objective (live string), kills, score, zone (null or
 * {x,z,radius}), boss (null or live enemy). game.act is zero based.
 * player: x,z,y (jump height), angle, vx,vz, speed (signed), steer, drifting,
 * boosting, boost (0..100), hp,maxHp, aim, gun, melee (display names), ammo,
 * maxAmmo, reload (seconds remaining), reloadTime, meleeCd, meleeTime (full
 * cooldown), ramCd (full 1.2s), swing (0..1 remaining), swingAngle, flash
 * (hit seconds), mods (display names). Auto aim on null.
 * enemies: kind,x,z,y,angle,vx,vz,hp,maxHp,flash,stun (seconds), windup
 * (seconds before attack, 0 idle), side (-1/+1), armor (0..1), weapon (name).
 * Boss weak points: boss.weak = [{x,z,hp,maxHp}, ...] in world coordinates.
 * props: kind,x,z,angle. bullets: kind (gun name or 'enemy'),x,z,angle,vx,vz.
 * phase 'draft': game.draft = {remaining (seconds), choices: [P1 cards,P2
 * cards], selected: [index,index], locked: [bool,bool]}; cards {name,desc}.
 * Drain events.splice(0) each frame: {type,x,z}, types 'shot','swing','ram',
 * 'hit','hurt','wreck','explosion','parry','jump','smash','repair','draft',
 * 'act','won','lost','boost','reload','shock' (also toX,toZ for lightning),
 * 'text' (also text for floating feedback). New Game to restart.
 */
import { hasAlley } from './streets.js'
const { sin, cos, abs, hypot, min, max, atan2, PI } = Math
const clamp = (n, lo, hi) => max(lo, min(n, hi))
const street = (x) => Math.round(x / 40) * 40
const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
const bearing = (a, b) => atan2(b.x - a.x, a.z - b.z)
const delta = (a) => atan2(sin(a), cos(a))
const offset = (v, right, forward) => ({
  x: v.x + right * cos(v.angle) + forward * sin(v.angle),
  z: v.z + right * sin(v.angle) - forward * cos(v.angle),
})
function wallDepth(x, z, dz, extent) {
  const outer = abs(dz) + extent - 10
  if (outer <= 0 || !hasAlley(Math.floor(x / 40), Math.floor(z / 40))) return outer
  return min(outer, 16.5 - abs(dz) + extent)
}
const solid = (x, z, margin = 0) =>
  abs(x - street(x)) > 10 - margin && wallDepth(x, z, z - street(z), margin) > 0

// Slide along the nearest face of the containing block, preserving tangential speed.
function resolveWall(v) {
  const dx = v.x - street(v.x),
    dz = v.z - street(v.z)
  const w = abs(cos(v.angle)),
    l = abs(sin(v.angle))
  const ox = abs(dx) + v.r * w + v.h * l - 10
  const extent = v.r * l + v.h * w
  const oz = wallDepth(v.x, v.z, dz, extent)
  if (ox <= 0 || oz <= 0) return 0
  const axis = ox < oz ? 'x' : 'z',
    key = 'v' + axis
  const sign = Math.sign(ox < oz ? dx : oz < abs(dz) + extent - 10 ? -dz : dz)
  v[axis] -= sign * min(ox, oz)
  const impact = max(0, v[key] * sign)
  v[key] -= sign * impact * 1.1
  return impact
}

function clear(a, b, margin = 0) {
  const n = Math.ceil(distance(a, b) / 1.5)
  for (let i = 1; i < n; i++) {
    if (solid(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, margin)) return false
  }
  return true
}

// Capsule distance to the long axis, including the ends of the rig.
function gap(v, pt) {
  const x = pt.x - v.x,
    z = pt.z - v.z,
    c = cos(v.angle),
    s = sin(v.angle)
  return hypot(x * c + z * s, max(0, abs(x * s - z * c) - v.h + v.r)) - v.r
}

const acts = [
  ['Biker Swarm', 'Downtown'],
  ['Convoy Takedown', 'Industrial Docks'],
  ['Hotzone Holdout', 'Night Market'],
  ['War Rig', 'Highway Overpass'],
]
const guns = {
  Pistol: { mag: 12, reload: 1, delay: 0.23, damage: 14, spread: 0 },
  SMG: { mag: 36, reload: 1.35, delay: 0.075, damage: 6, spread: 0.08 },
  Nailgun: { mag: 20, reload: 1.25, delay: 0.16, damage: 11, spread: 0.02 },
  'Sawed-Off': { mag: 2, reload: 1.1, delay: 0.42, damage: 13, spread: 0.3 },
}
const tools = {
  Fists: { delay: 0.27, reach: 2.8, arc: 1, damage: 13, push: 3, stun: 0.12 },
  Bat: { delay: 0.55, reach: 4, arc: 1.3, damage: 37, push: 18, stun: 0.38 },
  Chain: { delay: 0.82, reach: 5, arc: 2.2, damage: 29, push: 9, stun: 1.35 },
  Crowbar: { delay: 0.65, reach: 3.5, arc: 1.1, damage: 42, push: 6, stun: 0.28 },
}
const decks = [
  [
    ['Spiked Bumpers', 'Double impact damage'],
    ['Drift Tires', 'Faster turns and boost gain'],
    ['Armor Plating', '+40 hull and 25% less damage'],
    ['Nitro Ram', 'Boost to smash through rivals'],
  ],
  [
    ['Chain Lightning', 'Melee shocks nearby rivals'],
    ['Extended Bat', '+50% melee reach'],
    ['Dual SMGs', 'Double SMG firepower'],
    ['Explosive Shells', 'Shots deal splash damage'],
  ],
].map((deck) => deck.map(([name, desc]) => ({ name, desc })))

const stats = {
  player: [1.1, 2.1, 100, 0],
  bike: [0.5, 1.25, 32, 0],
  escort: [1.1, 2.1, 70, 0.2],
  convoy: [1.35, 2.7, 330, 0.35],
  boss: [1.8, 3.5, 4500, 0.76],
}
function vehicle(kind, pos, angle) {
  const [r, h, hp, armor] = stats[kind]
  return {
    kind,
    ...pos,
    angle,
    r,
    h,
    hp,
    maxHp: hp,
    armor,
    y: 0,
    vy: 0,
    vx: 0,
    vz: 0,
    flash: 0,
    stun: 0,
    windup: 0,
    attack: 1,
    side: 1,
    contact: 0,
    weapon: 'Bat',
  }
}

export class Game {
  constructor(random = Math.random) {
    this.random = random
    this.time = this.kills = this.score = 0
    this.events = []
    this.player = {
      ...vehicle('player', { x: 0, z: 0 }, 0),
      speed: 0,
      steer: 0,
      boost: 75,
      boosting: false,
      drifting: false,
      aim: 0,
      gun: 'Pistol',
      melee: 'Bat',
      meleeCd: 0,
      meleeTime: tools.Bat.delay,
      swing: 0,
      swingAngle: 0,
      ramCd: 0,
      ramTime: 0,
      fireCd: 0,
      mods: [],
      parry: 0,
      holding: false,
    }
    this.bullets = []
    this.pool = []
    this.equip('Pistol')
    this.startAct(0)
  }

  emit(type, at = this.player, extra) {
    this.events.push({ type, x: at.x, z: at.z, ...extra })
  }

  startAct(act) {
    this.act = act
    this.title = acts[act][0]
    this.district = acts[act][1]
    this.phase = 'play'
    this.draft = this.boss = this.zone = null
    this.actTime = this.wave = this.destroyed = this.spawnCount = 0
    this.actDuration = 180
    this.nextSpawn = 4
    this.enemies = []
    this.props = []
    this.tiles = new Set()
    this.pool.push(...this.bullets.splice(0))
    const p = this.player
    if (act === 2) this.zone = { x: street(p.x), z: street(p.z), radius: 68 }
    this.populate()
    this.direct()
    this.spawn('bike', -1, 8)
    this.spawn('bike', 1, 12)
    if (act) this.emit('act')
  }

  get objective() {
    if (this.act === 0) return 'Survive the biker swarm'
    if (this.act === 1) {
      const truck = this.enemies.find((e) => e.kind === 'convoy')
      if (!truck) return this.destroyed === 6 ? 'Survive the escorts' : 'Clear escorts until the next convoy'
      const dir = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][
        (Math.round((bearing(this.player, truck) * 4) / PI) + 8) % 8
      ]
      return `Chase the convoy ${dir} · ${this.destroyed}/6`
    }
    if (this.zone)
      return distance(this.player, this.zone) > this.zone.radius
        ? 'Return to the hotzone!'
        : 'Stay inside the hotzone'
    if (!this.boss)
      return this.phase === 'won'
        ? 'War rig destroyed'
        : `Survive until the rig returns · ${Math.ceil(this.wave * 72 - this.actTime)}s`
    return this.boss.weak.some((w) => w.hp > 0) ? 'Hit the rig’s weak points' : 'Finish the war rig'
  }

  step(dt, input = {}) {
    if (this.phase === 'draft') return this.choose(dt, input)
    if (this.phase !== 'play') return
    this.time += dt
    this.actTime += dt
    this.drive(dt, input)
    this.populate()
    this.fight(dt, input)
    for (const e of this.enemies) if (e.hp > 0) this.chase(e, dt)
    this.projectiles(dt)
    this.interact(this.player)
    for (const e of this.enemies) if (e.hp > 0) this.interact(e)
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]
      if (e.hp <= 0) this.enemies.splice(i, 1)
      else if (distance(e, this.player) > 54) {
        if (e.kind === 'convoy' || e.kind === 'boss') this.position(e, 22)
        else this.enemies.splice(i, 1)
      }
    }
    this.direct(dt)
  }

  direct(dt = 0) {
    const p = this.player
    if (this.zone) {
      this.zone.radius = max(15, 68 - (this.actTime * 53) / 180)
      if (distance(p, this.zone) > this.zone.radius) this.hurt(7 * dt, true)
    }
    if (p.hp <= 0) {
      this.phase = 'lost'
      this.emit('lost')
      return
    }
    if (this.act === 1 && this.wave < 3 && this.actTime >= this.wave * 70) {
      this.wave++
      this.spawn('convoy', -1, 15)
      this.spawn('convoy', 1, 21)
      this.spawn('escort', 1, 8)
      this.emit('text', p, { text: `CONVOY ${this.wave}/3` })
    }
    // The rig pulls out to re-armor twice. A fast takedown buys a breather
    // against escort waves, not a minute shooting an invulnerable target.
    if (this.act === 3 && !this.boss && this.actTime >= this.wave * 72) {
      this.wave++
      this.boss = this.spawn('boss', this.wave === 2 ? -1 : 1, 16)
      this.boss.hp *= (4 - this.wave) / 3
      this.boss.weak = [-1, 1].map((side) => ({ side, hp: 120, maxHp: 120 }))
      this.weakPoints()
    }
    if (this.boss && this.boss.hp <= (this.boss.maxHp * (3 - this.wave)) / 3) {
      if (this.wave === 3) {
        this.boss = null
        this.phase = 'won'
        this.emit('won')
        return
      }
      this.enemies.splice(this.enemies.indexOf(this.boss), 1)
      this.boss = null
      this.emit('text', p, { text: 'RIG RETREAT!' })
      this.spawn('escort', -1, -12)
      this.spawn('escort', 1, -12)
    }
    if (this.actTime + 1e-8 >= 180 && (this.act === 3 || (this.act === 1 && this.destroyed < 6))) {
      if (this.actDuration === 180) this.emit('text', p, { text: 'OVERTIME! +60s' })
      this.actDuration = 240
      if (this.actTime + 1e-8 >= this.actDuration) {
        this.phase = 'lost'
        this.emit('lost')
        return
      }
    } else if (this.actTime + 1e-8 >= 180) {
      const choices = decks.map((deck) => {
        const cards = deck.filter((card) => !p.mods.includes(card.name))
        if (cards.length > 3) cards.splice(Math.floor(this.random() * cards.length), 1)
        return cards
      })
      this.phase = 'draft'
      this.draft = { choices, remaining: 10, selected: [0, 0], locked: [false, false] }
      this.emit('draft')
      return
    }
    if (this.actTime < this.nextSpawn) return
    const wave = this.act === 2
    const count = wave ? 5 : this.act === 0 ? 2 : 1
    for (let i = 0; i < count && this.enemies.length < 10; i++) {
      const index = this.spawnCount++
      const armored = this.act === 1 || (wave && i % 2 === 0) || (this.act === 0 && index % 9 === 8)
      this.spawn(armored ? 'escort' : 'bike', index % 2 ? 1 : -1, (index % 4 < 2 ? 1 : -1) * (16 + i * 2))
    }
    this.nextSpawn = this.actTime + [5, 5, 13, 4][this.act] * (1 - 0.35 * min(1, this.actTime / 180))
  }

  choose(dt, input) {
    const d = this.draft,
      p = this.player
    d.remaining -= dt
    for (let i = 0; i < 2; i++) {
      if (d.locked[i]) continue
      const n = d.choices[i].length
      d.selected[i] = (d.selected[i] + (input[`pick${i + 1}`] || 0) + n) % n
      d.locked[i] = !!input[`confirm${i + 1}`]
    }
    if (d.remaining > 1e-8 && !d.locked.every(Boolean)) return
    const [car, weapon] = d.choices.map((cards, i) => cards[d.selected[i]].name)
    p.mods.push(car, weapon)
    if (car === 'Armor Plating') p.maxHp += 40
    if (weapon === 'Dual SMGs') this.equip('SMG')
    p.hp = p.maxHp
    p.boost = 100
    this.startAct(this.act + 1)
  }

  drive(dt, input) {
    const p = this.player,
      tires = p.mods.includes('Drift Tires')
    for (const k of ['flash', 'ramCd', 'ramTime', 'parry', 'meleeCd', 'fireCd']) p[k] = max(0, p[k] - dt)
    p.swing = max(0, p.swing - dt * 3.8)
    p.steer += ((input.steer || 0) - p.steer) * min(1, dt * 14)
    const brake = input.brake || 0,
      throttle = input.throttle || 0
    const drift = input.drift && abs(p.speed) > 5 && abs(p.steer) > 0.15 && p.y === 0
    p.drifting = !!drift
    if (drift) p.boost = min(100, p.boost + dt * (tires ? 42 : 25))
    const boost = !!input.boost && p.boost > (p.boosting ? 0 : 4)
    if (boost && !p.boosting) this.emit('boost')
    if (boost) p.boost = max(0, p.boost - 32 * dt)
    p.boosting = boost
    const turn = p.steer * (drift ? 3.1 : 2.2) * (tires ? 1.15 : 1) * clamp(abs(p.speed) / 6, 0.4, 1)
    p.angle = delta(p.angle + dt * turn * (p.speed < -1 ? -1 : 1))
    const s = sin(p.angle),
      c = cos(p.angle)
    let speed = p.vx * s - p.vz * c,
      slide = p.vx * c + p.vz * s
    speed += dt * ((boost ? 42 : 19 * throttle) - brake * (speed > 0 ? 31 : 14))
    speed *= Math.exp(-dt * (boost ? 0.42 : throttle || brake ? 0.25 : 0.85))
    speed = clamp(speed, -10, boost ? 36 : max(22, p.speed - 20 * dt))
    if (input.ram && !p.ramCd && !p.y) {
      slide = 23 * input.ram
      p.ramTime = 0.24
      p.ramCd = 1.2
      this.emit('ram')
    }
    slide *= Math.exp(-dt * (p.ramTime ? 4 : drift ? 3.3 : 14))
    p.vx = speed * s + slide * c
    p.vz = -speed * c + slide * s
    this.move(p, dt)
    p.speed = p.vx * s - p.vz * c
  }

  move(v, dt) {
    v.x += v.vx * dt
    v.z += v.vz * dt
    v.y = max(0, v.y + v.vy * dt)
    v.vy = v.y ? v.vy - 26 * dt : 0
    const impact = resolveWall(v)
    if (impact > 13) {
      if (v === this.player) this.hurt(3)
      else if (v.stun) this.hit(v, 20)
    }
  }

  spawn(kind, side, forward) {
    const e = vehicle(kind, { x: 0, z: 0 }, 0)
    e.side = side
    e.weapon = this.random() < 0.45 ? 'Chain' : 'Bat'
    this.position(e, forward)
    this.enemies.push(e)
    return e
  }

  position(e, forward) {
    const p = this.player
    const at = offset(p, 4 * e.side, forward)
    e.angle = p.angle
    if (e.kind === 'convoy' || solid(at.x, at.z, e.h) || !clear(p, at)) {
      const vertical =
        abs(p.z - street(p.z)) <= 6 && abs(p.x - street(p.x)) <= 6
          ? abs(cos(p.angle)) >= abs(sin(p.angle))
          : abs(p.x - street(p.x)) < abs(p.z - street(p.z))
      e.angle = vertical ? (cos(p.angle) >= 0 ? 0 : PI) : sin(p.angle) >= 0 ? PI / 2 : -PI / 2
      Object.assign(
        at,
        offset(
          { x: vertical ? street(p.x) : p.x, z: vertical ? p.z : street(p.z), angle: e.angle },
          4 * e.side,
          forward,
        ),
      )
    }
    Object.assign(e, at)
    e.route = e.angle
    e.vx = p.vx
    e.vz = p.vz
    e.windup = 0
    resolveWall(e)
    if (e.weak) this.weakPoints()
  }

  weakPoints() {
    for (const w of this.boss.weak) Object.assign(w, offset(this.boss, w.side * 1.4, -1.75))
  }

  chase(e, dt) {
    const p = this.player,
      d = distance(p, e)
    const rig = e.kind === 'boss',
      truck = e.kind === 'convoy',
      ranged = rig || truck
    for (const k of ['flash', 'attack', 'contact', 'stun']) e[k] = max(0, e[k] - dt)
    if (e.stun) {
      e.windup = 0
      e.vx *= Math.exp(-dt * 3)
      e.vz *= Math.exp(-dt * 3)
    } else {
      // Pursue a moving slot at the door. Trucks run ahead; the rig closes in
      // between volleys. Use a road junction as waypoint around blind corners.
      const lane = ranged ? 3 : e.r + 1.7
      const lead = rig ? (e.attack > 1 ? 0 : 10) : e.kind === 'escort' ? 1.4 : 0
      let goal = offset(p, lane * e.side, lead)
      // Pursuers anticipate cruising speed, not a surprise sideswipe.
      let vx = p.ramTime ? p.speed * sin(p.angle) : p.vx
      let vz = p.ramTime ? -p.speed * cos(p.angle) : p.vz
      if (solid(goal.x, goal.z, e.r)) goal = p
      if (truck) {
        // Stay in lane on the current road. Ease off once a block ahead so
        // the players can catch up after a crash, but never reverse to them.
        const ahead = (e.x - p.x) * sin(e.route) - (e.z - p.z) * cos(e.route)
        const speed = clamp(17 + (12 - ahead) * 0.6, 0, 21)
        vx = sin(e.route) * speed
        vz = -cos(e.route) * speed
        goal = { x: e.x, z: e.z }
        if (abs(sin(e.route)) > 0.5) goal.z = street(e.z) + lane * e.side * sin(e.route)
        else goal.x = street(e.x) + lane * e.side * cos(e.route)
      } else if (d > 8 && !clear(e, goal, e.r)) {
        const junction = { x: street(e.x), z: street(e.z) }
        if (abs(e.x - junction.x) < 7) junction.z = street(p.z)
        else junction.x = street(p.x)
        goal = junction
        vx = vz = 0
      }
      vx += (goal.x - e.x) * 2.2
      vz += (goal.z - e.z) * 2.2
      for (const other of this.enemies) {
        if (other === e) continue
        const sep = distance(other, e),
          overlap = other.r + e.r + 1.8 - sep
        if (overlap > 0) {
          vx += ((e.x - other.x) * overlap * 4) / max(0.1, sep)
          vz += ((e.z - other.z) * overlap * 4) / max(0.1, sep)
        }
      }
      const rate = min(1, (ranged ? 24 : 29) / max(1, hypot(vx, vz)))
      e.vx += (vx * rate - e.vx) * dt * (ranged ? 4 : 8)
      e.vz += (vz * rate - e.vz) * dt * (ranged ? 4 : 8)
      const heading = hypot(e.vx, e.vz) > 3 ? atan2(e.vx, -e.vz) : p.angle
      e.angle += clamp(delta(heading - e.angle), -dt * 5, dt * 5)
      const range = ranged ? 25 : 4.6
      if (e.windup > 0) {
        e.windup = max(0, e.windup - dt)
        if (!e.windup) {
          e.attack = rig ? 3 : 2.5
          if (d < range && clear(e, p)) {
            if (ranged) {
              for (let i = rig ? -1 : 0; i <= (rig ? 1 : 0); i++)
                this.shoot(e, bearing(e, p) + i * 0.26, rig ? 5 : 3)
            } else if (p.parry) this.disarm(e, true)
            else this.hurt(e.weapon === 'Fists' ? 2 : e.kind === 'bike' ? 4 : 6)
          }
        }
      } else if (!e.attack && d < range && clear(e, p)) e.windup = ranged ? 0.9 : 0.6
    }
    this.move(e, dt)
    if (rig) this.weakPoints()
    if (abs(e.y - p.y) > 1 || e.hp <= 0) return
    const overlap = max(p.r - gap(e, p), e.r - gap(p, e))
    if (overlap <= 0) return
    const a = bearing(p, e)
    e.x += sin(a) * overlap
    e.z -= cos(a) * overlap
    resolveWall(e)
    if (e.contact) return
    const nitro = p.boosting && p.mods.includes('Nitro Ram')
    if (p.ramTime || nitro || abs(p.speed) > 12) {
      this.hit(e, (nitro ? 90 : p.ramTime ? 50 : 24) * (p.mods.includes('Spiked Bumpers') ? 2 : 1))
      this.push(e, a, 20, 0.85)
      if (ranged && !p.ramTime && !nitro) this.hurt(4)
    } else if (rig && !e.stun) this.hurt(3)
    e.contact = 0.6
  }

  push(e, a, force, stun) {
    const scale = e.kind === 'boss' ? 0.12 : e.kind === 'convoy' ? 0.5 : 1
    e.vx = sin(a) * force * scale
    e.vz = -cos(a) * force * scale
    e.stun = max(e.stun, stun * scale)
    e.windup = 0
  }

  hurt(amount, zone = false) {
    const p = this.player
    if (p.hp <= 0 || (!zone && (p.flash || p.y > 0.8))) return
    p.hp = max(0, p.hp - amount * (p.mods.includes('Armor Plating') ? 0.75 : 1))
    if (!p.flash) {
      p.flash = 0.5
      this.emit('hurt')
    }
  }

  hit(e, amount, armor = e.armor) {
    if (e.hp <= 0) return
    e.hp = max(0, e.hp - amount * (1 - armor))
    if (!e.flash) this.emit('hit', e)
    e.flash = 0.1
    if (e.hp > 0) return
    this.emit('wreck', e)
    this.kills++
    const p = this.player
    if (abs(p.speed) > 8 && p.hp > 0) p.hp = min(p.maxHp, p.hp + 1)
    if (e.kind === 'convoy') this.destroyed++
    this.score += { bike: 100, escort: 200, convoy: 1000, boss: 5000 }[e.kind]
    if (this.kills % 6 === 0 || e.kind === 'convoy')
      this.props.push({ kind: 'repair', x: e.x, z: e.z, angle: 0 })
  }

  equip(name) {
    const p = this.player
    p.gun = name
    p.maxAmmo = p.ammo = guns[name].mag
    p.reloadTime = guns[name].reload
    p.reload = 0
  }

  disarm(e, parry) {
    const p = this.player
    if (e.weapon !== 'Fists') {
      p.melee = e.weapon
      e.weapon = 'Fists'
    }
    if (parry) {
      this.emit('parry', e)
      this.push(e, bearing(p, e), 14, 1.6)
      p.boost = min(100, p.boost + 15)
    }
    this.emit('text', e, { text: parry ? 'PARRY!' : 'DISARM!' })
  }

  fight(dt, input) {
    const p = this.player
    const next = (obj, name) => {
      const list = Object.keys(obj)
      return list[(list.indexOf(name) + 1) % list.length]
    }
    if (input.cycle) this.equip(next(guns, p.gun))
    if (input.swap) p.melee = next(tools, p.melee)
    if (p.reload) {
      p.reload = max(0, p.reload - dt)
      if (!p.reload) p.ammo = p.maxAmmo
    }
    p.aim = input.aim ?? p.angle
    if (input.aim == null) {
      let closest = 34
      for (const e of this.enemies) {
        const d = distance(p, e)
        if (d >= closest || !clear(p, e)) continue
        closest = d
        const target = e.weak?.find((w) => w.hp > 0) || e
        p.aim = bearing(p, { x: target.x + (e.vx * d) / 85, z: target.z + (e.vz * d) / 85 })
      }
    }
    if (input.fire && !p.fireCd && !p.reload) {
      const gun = guns[p.gun],
        shotgun = p.gun === 'Sawed-Off'
      const count = shotgun ? 7 : p.gun === 'SMG' && p.mods.includes('Dual SMGs') ? 2 : 1
      for (let i = 0; i < count; i++) {
        const spread = shotgun ? i / 3 - 1 : this.random() * 2 - 1
        this.shoot(p, p.aim + spread * gun.spread, gun.damage)
      }
      this.emit('shot')
      p.fireCd = gun.delay
      if (!--p.ammo) {
        p.reload = p.reloadTime
        this.emit('reload')
      }
    }
    if (input.melee && !p.holding) {
      p.parry = 0.18
      for (const e of this.enemies) {
        if (e.windup && e.windup <= p.parry && !['boss', 'convoy'].includes(e.kind) && distance(e, p) < 4.6)
          this.disarm(e, true)
      }
    }
    p.holding = !!input.melee
    const tool = tools[p.melee]
    p.meleeTime = tool.delay
    if (!input.melee || p.meleeCd) return
    p.meleeCd = tool.delay
    p.swing = 1
    p.swingAngle = p.aim
    this.emit('swing')
    const reach = tool.reach * (p.mods.includes('Extended Bat') ? 1.5 : 1)
    p.swingReach = reach
    p.swingArc = tool.arc
    p.swingTool = p.melee
    for (const e of this.enemies) {
      const a = bearing(p, e)
      if (e.hp <= 0 || gap(e, p) > reach || abs(delta(a - p.aim)) > tool.arc || !clear(p, e)) continue
      if (tool === tools.Crowbar) e.armor = max(0, e.armor - 0.2)
      if (tool === tools.Chain && e.windup && e.weapon !== 'Fists' && e.h <= 2.1) this.disarm(e, false)
      this.hit(e, tool.damage)
      this.push(e, a, tool.push, tool.stun)
      if (p.mods.includes('Chain Lightning')) {
        for (const other of this.enemies) {
          if (other === e || other.hp <= 0 || distance(e, other) > 7) continue
          this.emit('shock', e, { toX: other.x, toZ: other.z })
          this.hit(other, 18)
        }
      }
    }
  }

  shoot(v, angle, damage) {
    const enemy = v !== this.player,
      speed = enemy ? 23 : 85
    const b = this.pool.pop() || {}
    Object.assign(b, {
      kind: enemy ? 'enemy' : v.gun,
      x: v.x,
      z: v.z,
      angle,
      damage,
      vx: sin(angle) * speed,
      vz: -cos(angle) * speed,
      life: enemy ? 1.6 : v.gun === 'Sawed-Off' ? 0.19 : 0.45,
    })
    this.bullets.push(b)
  }

  projectiles(dt) {
    const p = this.player
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]
      b.life -= dt
      // Two samples keep fast projectiles from skipping a bike at 60 Hz.
      for (let j = 0; j < 2 && b.life > 0; j++) {
        b.x += (b.vx * dt) / 2
        b.z += (b.vz * dt) / 2
        if (solid(b.x, b.z)) b.life = 0
        else if (b.kind === 'enemy') {
          if (gap(p, b) < 0.12) {
            this.hurt(b.damage)
            b.life = 0
          }
        } else {
          for (const e of this.enemies) {
            if (e.hp <= 0 || gap(e, b) > 0.22) continue
            const weak = e.weak?.find((w) => w.hp > 0 && distance(w, b) < 2.35)
            if (weak) {
              weak.hp = max(0, weak.hp - b.damage)
              if (!weak.hp) {
                e.armor = max(0, e.armor - 0.27)
                this.emit('explosion', weak)
                this.emit('text', weak, { text: 'ARMOR BREAK!' })
              }
            }
            this.hit(e, b.damage, weak ? 0 : b.kind === 'Nailgun' ? e.armor * 0.45 : e.armor)
            if (p.mods.includes('Explosive Shells')) {
              for (const other of this.enemies)
                if (other !== e && distance(b, other) < 4) this.hit(other, b.damage * 0.65)
            }
            b.life = 0
            break
          }
          if (b.life > 0) {
            const barrel = this.props.find((o) => o.kind === 'barrel' && distance(o, b) < 0.8)
            if (barrel) {
              this.smash(barrel)
              b.life = 0
            }
          }
        }
      }
      if (b.life <= 0) this.pool.push(this.bullets.splice(i, 1)[0])
    }
  }

  populate() {
    const p = this.player,
      x = street(p.x),
      z = street(p.z)
    if (this.tiles.has(`${x},${z}`) && this.tileX === x && this.tileZ === z) return
    this.tileX = x
    this.tileZ = z
    const keep = new Set()
    const kinds = ['cart', 'barrel', 'ramp', 'barrier', 'hydrant', 'repair']
    // Each junction owns the stretches immediately east and south of it.
    for (let i = x - 80; i <= x + 40; i += 40)
      for (let j = z - 80; j <= z + 40; j += 40) {
        const tile = `${i},${j}`
        keep.add(tile)
        if (this.tiles.has(tile)) continue
        for (let axis = 0; axis < 2; axis++) {
          const origin = { x: i, z: j, angle: axis ? PI / 2 : PI }
          for (let n = 0; n < 3; n++) {
            const index = abs((i / 40) * 3 + (j / 40) * 5 + axis * 2 + n * 7 + this.act) % kinds.length
            const kind = this.act === 3 && n === 0 ? 'barrel' : kinds[index]
            const lane = kind === 'hydrant' ? 8.5 : kind === 'barrier' ? 2 : 5.8
            const pos = offset(origin, (n === 1 ? -1 : 1) * lane, 9 + n * 11)
            if (distance(p, pos) > 5) this.props.push({ kind, ...pos, angle: origin.angle, tile })
          }
        }
      }
    this.tiles = keep
    this.props = this.props.filter((o) => (o.tile ? keep.has(o.tile) : distance(o, p) < 65))
  }

  interact(v) {
    if (v.y > 0.4 || v.hp <= 0) return
    for (let i = this.props.length - 1; i >= 0; i--) {
      const o = this.props[i]
      if (abs(o.x - v.x) > 6 || abs(o.z - v.z) > 6) continue
      const radius = o.kind === 'ramp' ? 1.65 : o.kind === 'barrier' ? 1.2 : 0.78
      if (gap(v, o) > radius) continue
      if (o.kind === 'repair') {
        if (v !== this.player || v.hp >= v.maxHp) continue
        v.hp = min(v.maxHp, v.hp + 20)
        this.emit('repair', v)
      } else if (o.kind === 'ramp' || o.kind === 'hydrant') {
        v.vy = o.kind === 'ramp' ? 10 : 13
        this.emit('jump', o)
      } else if (o.kind === 'barrier') {
        if (v === this.player) {
          if (!v.boosting && !v.ramTime) this.hurt(3)
        } else this.hit(v, 25)
        v.vx *= 0.55
        v.vz *= 0.55
      } else if (o.kind === 'cart' && v === this.player) {
        v.boost = min(100, v.boost + 20)
        this.score += 25
      }
      this.smash(o)
    }
  }

  smash(o) {
    this.props.splice(this.props.indexOf(o), 1)
    if (o.kind === 'barrel') {
      this.emit('explosion', o)
      if (distance(this.player, o) < 5) this.hurt(9)
      for (const e of this.enemies) {
        if (distance(e, o) > 6) continue
        this.hit(e, 85)
        this.push(e, bearing(o, e), 20, 1)
      }
    } else if (o.kind !== 'repair') this.emit('smash', o)
  }
}
