export class Controls {
  keys = new Set()
  taps = new Set()
  prev = {}
  pads = [null, null]
  read(connected) {
    const pads = this.pads
    const lost = pads.some((id) => id !== null && !connected[id])
    for (let i = 0; i < 2; i++) if (!connected[pads[i]]) pads[i] = null
    for (const p of connected)
      if (p && !pads.includes(p.index) && pads.includes(null)) pads[pads.indexOf(null)] = p.index
    const [a, b] = pads.map((id) => connected[id])
    const key = (name) => Number(this.keys.has(name) || this.taps.has(name)),
      btn = (p, i) => p?.buttons[i]?.value || 0
    const axis = (p, i) => p?.axes[i] || 0
    const edge = (name, value) => {
      const first = value && !this.prev[name]
      this.prev[name] = value
      return !!first
    }
    const direction = (p, neg, pos, id) => {
      const v = axis(p, 0) + axis(p, 1)
      const left = edge(id + '-', key(neg) || btn(p, 14) || btn(p, 12) || v < -0.55)
      return Number(edge(id + '+', key(pos) || btn(p, 15) || btn(p, 13) || v > 0.55)) - left
    }
    const x = key('ArrowRight') - key('ArrowLeft') || axis(b, 2),
      z = key('ArrowDown') - key('ArrowUp') || axis(b, 3)
    const steer = axis(a, 0)
    const pick1 = direction(a, 'KeyA', 'KeyD', 'a'),
      pick2 = direction(b, 'ArrowLeft', 'ArrowRight', 'b')
    const confirm1 = edge('p1', key('Space') || btn(a, 0)),
      confirm2 = edge('p2', key('KeyJ') || btn(b, 0))
    const input = {
      lost,
      steer: key('KeyD') - key('KeyA') || (Math.abs(steer) > 0.14 ? steer : 0),
      throttle: key('KeyW') || btn(a, 7),
      brake: key('KeyS') || btn(a, 6),
      drift: !!(key('Space') || btn(a, 0)),
      boost: !!(key('ShiftLeft') || btn(a, 3)),
      ram: Number(edge('right', key('KeyE') || btn(a, 5))) - edge('left', key('KeyQ') || btn(a, 4)),
      aim: Math.hypot(x, z) > 0.22 ? Math.atan2(x, -z) : null,
      fire: key('KeyJ') || btn(b, 7) > 0.2,
      melee: key('KeyK') || btn(b, 6) > 0.2 || btn(b, 4),
      cycle: edge('cycle', key('KeyU') || btn(b, 2)),
      swap: edge('swap', key('KeyI') || btn(b, 3)),
      pick1,
      pick2,
      confirm1,
      confirm2,
      menu: pick1 || pick2 || Number(edge('down', key('ArrowDown'))) - edge('up', key('ArrowUp')),
      enter: edge('enter', key('Enter')) || confirm1 || confirm2,
      start: edge('start', btn(a, 9) || btn(b, 9)),
      back: edge('back', key('Escape') || btn(a, 1) || btn(b, 1)),
    }
    this.taps.clear()
    return input
  }
}
