import * as T from 'three'
import { createCity } from './city.js'
import { model } from './models.js'

const { sin, cos, PI, abs, min, max } = Math,
  pitch = (47 * PI) / 180,
  sy = sin(pitch),
  cy = cos(pitch)
const cyan = '#40faff',
  gold = '#ffdc27',
  red = '#ff3157',
  ink = '#091028'
export class Renderer {
  constructor(building) {
    this.gl = new T.WebGLRenderer({ canvas: document.querySelector('#world'), antialias: true })
    this.ctx = document.querySelector('#effects').getContext('2d')
    this.scene = new T.Scene()
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
    this.camera.rotation.x = -pitch
    const sun = new T.DirectionalLight(0xfff1dc, 2.05)
    sun.position.set(-6, 10, 4)
    this.scene.add(new T.HemisphereLight(0xfffaff, 0xac99de, 1.95), sun)
    this.city = createCity(this.scene, building)
    this.pools = new Map()
    this.particles = Array.from({ length: 180 }, () => ({ life: 0 }))
    this.cursor = 0
    this.tracks = new T.InstancedMesh(
      new T.PlaneGeometry(0.24, 0.96).rotateX(-PI / 2),
      new T.MeshBasicMaterial({ color: 0x303047 }),
      160,
    )
    this.tracks.frustumCulled = false
    this.scene.add(this.tracks)
    this.mark = new T.Object3D()
  }
  reset(p) {
    this.x = p.x
    this.z = p.z
    this.span = 29
    this.shake = 0
    this.tracks.count = this.skid = 0
    for (const f of this.particles) f.life = 0
  }
  event(e) {
    if (e.type === 'act') this.tracks.count = this.skid = 0
    const large = ['wreck', 'explosion', 'hurt'].includes(e.type)
    if (large) this.shake = 0.28
    const single = e.type === 'text' || e.type === 'shock'
    const count = single ? 1 : large ? 18 : ['parry', 'smash', 'hit', 'jump'].includes(e.type) ? 7 : 0
    for (let i = 0; i < count; i++) {
      const f = this.particles[this.cursor++ % this.particles.length]
      f.life = f.duration = e.type === 'text' ? 0.82 : 0.18 + Math.random() * 0.28
      f.e = e
      f.vx = Math.random() * 16 - 8
      f.vz = Math.random() * 16 - 8
    }
  }
  place(v) {
    const { kind, x, z, angle } = v
    if (abs(this.cx - x) > this.halfWidth + 5 || abs(this.cz - z) > this.span * 0.62 + 10) return
    if (!this.pools.has(kind)) this.pools.set(kind, { items: [], n: 0 })
    const pool = this.pools.get(kind)
    let obj = pool.items[pool.n++]
    if (!obj) {
      obj = model(kind)
      pool.items.push(obj)
      this.scene.add(obj)
    }
    obj.visible = true
    obj.position.set(x, v.y || 0, z)
    obj.rotation.set(0, -angle, 0, 'YXZ')
    const squash = v.flash > 0 ? 0.15 : 0
    obj.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6)
    if (kind === 'player') {
      obj.rotation.z = v.steer * min(1, abs(v.speed) / 10) * (v.drifting ? 0.2 : 0.095)
      const head = obj.getObjectByName('gunner')
      head.rotation.y = angle - v.aim
      head.position.x = v.swing * sin(v.swingAngle - angle) * 1.1
      if (v.drifting)
        for (const side of [-0.8, 0.8]) {
          this.mark.position.set(
            x + side * cos(angle) - 1.45 * sin(angle),
            0.028,
            z + side * sin(angle) + 1.45 * cos(angle),
          )
          this.mark.rotation.y = -angle
          this.mark.updateMatrix()
          this.tracks.setMatrixAt(this.skid++ % 160, this.mark.matrix)
          this.tracks.count = min(160, this.skid)
          this.tracks.instanceMatrix.needsUpdate = true
        }
    }
  }
  draw(g, dt) {
    const p = g.player,
      w = innerWidth,
      h = innerHeight,
      c = this.ctx,
      cam = this.camera
    if (w !== this.w || h !== this.h) {
      this.w = w
      this.h = h
      const scale = min(1, 1600 / w, 1000 / h)
      this.gl.setSize(Math.round(w * scale), Math.round(h * scale), false)
      c.canvas.width = w
      c.canvas.height = h
    }
    const ease = 1 - Math.exp(-6 * dt)
    this.x += (p.x + p.vx * 0.32 - this.x) * ease
    this.z += (p.z + p.vz * 0.32 - this.z) * ease
    this.span += (29 + min(10, abs(p.speed) * 0.36) - this.span) * (1 - Math.exp(-3 * dt))
    this.shake = max(0, this.shake - dt * 2)
    this.cx = this.x + this.shake * (Math.random() - 0.5)
    this.cz = this.z + this.shake * (Math.random() - 0.5)
    const scale = max(w / 100, min(h / this.span, w / 32))
    cam.right = this.halfWidth = w / scale / 2
    cam.left = -cam.right
    cam.top = h / scale / 2
    cam.bottom = -cam.top
    cam.position.set(this.cx, 80 * sy, this.cz + 80 * cy)
    cam.updateProjectionMatrix()
    this.city(p.x, p.z, g.act)
    for (const pool of this.pools.values()) pool.n = 0
    this.place(p)
    for (const v of g.enemies) this.place(v)
    for (const v of g.props) this.place(v)
    for (const { items, n } of this.pools.values())
      for (let i = n; i < items.length; i++) items[i].visible = false
    this.gl.render(this.scene, cam)
    c.clearRect(0, 0, w, h)
    c.save()
    c.translate(w / 2, h / 2)
    c.scale(scale, scale * sy)
    c.translate(-this.cx, -this.cz)
    this.overlay(g, dt, scale)
    c.restore()
  }
  overlay(g, dt, s) {
    const c = this.ctx,
      p = g.player,
      x = p.x,
      z = p.z - (p.y * cy) / sy
    const arc = (a, b, r, color, width, from = 0, len = PI * 2) => {
      c.beginPath()
      c.arc(a, b, r, from, from + len)
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke()
    }
    const line = (a, b, u, v, color, width) => {
      c.beginPath()
      c.moveTo(a, b)
      c.lineTo(u, v)
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke()
    }
    const text = (t, a, b, color, size) => {
      c.save()
      c.translate(a, b)
      c.scale(1 / s, 1 / (s * sy))
      c.textAlign = 'center'
      c.font = `${max(14, size * s)}px Anton`
      c.lineWidth = 4
      c.strokeStyle = ink
      c.strokeText(t, 0, 0)
      c.fillStyle = color
      c.fillText(t, 0, 0)
      c.restore()
    }
    const beacon = (target, color) => {
      const dx = target.x - this.cx,
        dz = target.z - this.cz,
        k = max(abs(dx) / (this.halfWidth - 2), abs(dz) / (this.h / s / sy / 2 - 2))
      if (k > 1) {
        c.save()
        c.translate(this.cx + dx / k, this.cz + dz / k)
        c.rotate(Math.atan2(dz, dx))
        c.fillStyle = color
        c.beginPath()
        c.moveTo(1, 0)
        c.lineTo(-0.5, 0.8)
        c.lineTo(-0.5, -0.8)
        c.closePath()
        c.fill()
        c.lineWidth = 0.14
        c.strokeStyle = ink
        c.stroke()
        c.restore()
      }
    }
    if (g.zone) {
      const a = g.zone
      arc(a.x, a.z, a.radius, cyan, 0.28)
      beacon(a, cyan)
    }
    for (const e of g.enemies) {
      const big = e.kind === 'boss' || e.kind === 'convoy',
        r = big ? 2.1 : 0.85,
        b = e.z - e.h - 1.2
      if (big) beacon(e, gold)
      line(e.x - r, b, e.x + r, b, ink, 0.32)
      line(e.x - r, b, e.x - r + (2 * r * e.hp) / e.maxHp, b, big ? gold : red, 0.19)
      if (e.windup) {
        arc(e.x, e.z, 1.6, e.windup <= 0.18 ? 'white' : red, 0.17)
        text('!', e.x, b - 0.35, red, 1.3)
      }
      if (e.stun) text('✦', e.x, b - 0.28, gold, 0.85)
      if (e.weak)
        for (const q of e.weak)
          if (q.hp > 0) {
            arc(q.x, q.z, 0.6, ink, 0.28)
            arc(q.x, q.z, 0.6, gold, 0.17, 0, (2 * PI * q.hp) / q.maxHp)
          }
    }
    for (const b of g.bullets)
      line(
        b.x,
        b.z - 0.8,
        b.x - sin(b.angle) * 0.8,
        b.z - 0.8 + cos(b.angle) * 0.8,
        b.kind === 'enemy' ? red : gold,
        0.19,
      )
    if (p.boosting)
      for (const side of [-0.74, 0.74]) {
        const a = x + side * cos(p.angle),
          b = z + side * sin(p.angle)
        line(
          a - 2 * sin(p.angle),
          b + 2 * cos(p.angle),
          a - 4 * sin(p.angle),
          b + 4 * cos(p.angle),
          cyan,
          0.36,
        )
      }
    const gauge = (start, amount, color) => {
      arc(x, z, 2.77, ink, 0.29, start, 1.34)
      arc(x, z, 2.77, color, 0.16, start, 1.34 * max(0, amount))
    }
    gauge(0.9, p.hp / p.maxHp, p.hp < p.maxHp * 0.3 ? red : '#4dffa0')
    gauge(2.47, p.boost / 100, gold)
    gauge(4.04, p.reload ? 1 - p.reload / p.reloadTime : p.ammo / p.maxAmmo, cyan)
    gauge(-0.67, 1 - p.meleeCd / p.meleeTime, 'white')
    const u = sin(p.aim),
      v = -cos(p.aim)
    c.setLineDash([0.28, 0.18])
    line(x + u * 1.2, z + v * 1.2, x + u * 7, z + v * 7, cyan, 0.09)
    c.setLineDash([])
    arc(x + u * 7, z + v * 7, 0.4, cyan, 0.12)
    if (p.swing) {
      const r = p.swingReach,
        a = p.swingArc,
        start = p.swingAngle - PI / 2 - a
      const end = start + 2 * a * (1 - p.swing)
      arc(x, z, r, '#fff5b9aa', p.swing * 0.62, start, end - start)
      c.save()
      c.translate(x, z)
      c.rotate(end)
      c.lineCap = 'round'
      if (p.swingTool === 'Chain') c.setLineDash([0.15, 0.35])
      line(0.9, 0, r, 0, ink, 0.34)
      line(0.9, 0, r, 0, p.swingTool === 'Bat' ? '#ffba56' : '#d5eaff', 0.18)
      if (p.swingTool === 'Fists') arc(r, 0, 0.27, red, 0.45)
      if (p.swingTool === 'Crowbar') arc(r, -0.26, 0.26, red, 0.2, -PI / 2, PI)
      c.restore()
    }
    for (const f of this.particles) {
      if (f.life <= 0) continue
      f.life -= dt
      const e = f.e,
        t = f.duration - f.life
      if (e.type === 'text') text(e.text, e.x, e.z - 2 - t * 4, gold, 0.87)
      else if (e.type === 'shock') line(e.x, e.z, e.toX, e.toZ, cyan, 0.16)
      else {
        c.fillStyle = e.type === 'jump' ? cyan : f.life > 0.15 ? gold : '#ff713b'
        c.fillRect(e.x + t * f.vx, e.z + t * f.vz - 1, 0.3, 0.3)
      }
    }
  }
}
