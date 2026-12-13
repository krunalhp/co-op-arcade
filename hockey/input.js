// Two controllers in fixed player slots, plus a keyboard fallback for each striker.
const KEYS = {
  KeyW: [0, 0, -1],
  KeyA: [0, -1, 0],
  KeyS: [0, 0, 1],
  KeyD: [0, 1, 0],
  ArrowUp: [1, 0, -1],
  ArrowLeft: [1, -1, 0],
  ArrowDown: [1, 0, 1],
  ArrowRight: [1, 1, 0],
}
const MENU = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  Space: 'confirm',
  Escape: 'pause',
  Backspace: 'back',
  KeyM: 'mute',
}
const BUTTONS = {
  0: 'confirm',
  1: 'back',
  8: 'mute',
  9: 'pause',
  12: 'up',
  13: 'down',
  14: 'left',
  15: 'right',
}
const REPEATS = ['up', 'down', 'left', 'right']
// A held direction repeats after a pause, then at a steady rate.
const DELAY = 300,
  REPEAT = 130
export const DEADZONE = 0.15

function stick(x, y) {
  const m = Math.hypot(x, y)
  if (m < DEADZONE) return { x: 0, y: 0 }
  const k = Math.min(1, (m - DEADZONE) / (1 - DEADZONE)) / m
  return { x: x * k, y: y * k }
}

export class Input {
  // Each slot holds the index of the pad that owns that player's striker.
  slots = [null, null]
  // The side each pad was last given, so it comes back on it after a reconnect.
  sides = new Map()
  pads = [false, false]
  keys = new Set()
  queue = []
  lost = false

  key(code, down) {
    if (!down) return this.keys.delete(code)
    if (this.keys.has(code)) return
    this.keys.add(code)
    if (MENU[code]) this.queue.push(MENU[code])
  }

  sample(pads, now) {
    // Gamepads arrive as a sparse list, keyed by pad index rather than by position.
    const live = new Map()
    for (const pad of pads) if (pad) live.set(pad.index, pad)
    for (const [i, slot] of this.slots.entries()) {
      if (slot && !live.has(slot.index)) {
        this.slots[i] = null
        this.pads[i] = false
        this.lost = true
      }
    }
    for (const [index, pad] of live) {
      if (this.slots.some((slot) => slot?.index === index)) continue
      const i = [this.sides.get(index), 0, 1].find((side) => side != null && !this.slots[side])
      if (i == null) break
      this.slots[i] = { index, was: {}, next: {}, fresh: 2 }
      this.sides.set(index, i)
      this.pads[i] = true
    }
    const move = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ]
    const menu = {}
    for (const action of this.queue) menu[action] = true
    this.queue.length = 0
    for (const code of this.keys) {
      if (!KEYS[code]) continue
      const [player, x, y] = KEYS[code]
      move[player].x += x
      move[player].y += y
    }
    for (const [i, slot] of this.slots.entries()) {
      if (!slot) continue
      const pad = live.get(slot.index),
        s = stick(pad.axes[0] || 0, pad.axes[1] || 0),
        down = (j) => pad.buttons[j]?.pressed || pad.buttons[j]?.value > 0.5,
        dpad = { up: down(12), down: down(13), left: down(14), right: down(15) }
      move[i].x += s.x + (dpad.right ? 1 : 0) - (dpad.left ? 1 : 0)
      move[i].y += s.y + (dpad.down ? 1 : 0) - (dpad.up ? 1 : 0)
      const held = { ...dpad }
      for (const j in BUTTONS) held[BUTTONS[j]] = down(j)
      // The stick steers menus too, once it is pushed well past the dead zone.
      if (pad.axes[0] > 0.6) held.right = true
      if (pad.axes[0] < -0.6) held.left = true
      if (pad.axes[1] > 0.6) held.down = true
      if (pad.axes[1] < -0.6) held.up = true
      for (const action in held) {
        if (!held[action]) {
          delete slot.was[action]
          delete slot.next[action]
          continue
        }
        if (slot.fresh) {
          // A pad can report buttons held from waking it, so those wait to be pressed again.
          if (!REPEATS.includes(action)) slot.was[action] = true
          continue
        }
        if (slot.was[action]) {
          if (!REPEATS.includes(action) || now < slot.next[action]) continue
          slot.next[action] = now + REPEAT
        } else slot.next[action] = now + DELAY
        slot.was[action] = true
        menu[action] = true
      }
      if (slot.fresh) slot.fresh--
    }
    for (const m of move) {
      const size = Math.hypot(m.x, m.y)
      if (size > 1) {
        m.x /= size
        m.y /= size
      }
    }
    const lost = this.lost
    this.lost = false
    return { move, menu, pads: [...this.pads], lost }
  }
}
