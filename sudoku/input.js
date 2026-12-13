const keys = [
  {
    KeyW: 'up',
    KeyA: 'left',
    KeyS: 'down',
    KeyD: 'right',
    KeyQ: 'prev',
    KeyE: 'next',
    Space: 'place',
    KeyF: 'notes',
    KeyR: 'erase',
    KeyH: 'hint',
  },
  {
    ArrowUp: 'up',
    ArrowLeft: 'left',
    ArrowDown: 'down',
    ArrowRight: 'right',
    Comma: 'prev',
    Period: 'next',
    Enter: 'place',
    Slash: 'notes',
    Backspace: 'erase',
    Delete: 'erase',
    NumpadEnter: 'place',
    Numpad0: 'erase',
    NumpadDecimal: 'notes',
  },
]
export function keyboard(e) {
  if (e.altKey) return
  if (e.ctrlKey || e.metaKey) {
    if (e.code === 'KeyZ') return [0, e.shiftKey ? 'redo' : 'undo']
    if (e.code === 'KeyY') return [0, 'redo']
    return
  }
  if (e.code === 'Escape') return [0, 'pause']
  if (e.code === 'F1') return [0, 'help']
  if (/^Digit[1-9]$/.test(e.code)) return [0, 'number', Number(e.code.slice(-1))]
  if (/^Numpad[1-9]$/.test(e.code)) return [1, 'number', Number(e.code.slice(-1))]
  for (const [player, map] of keys.entries()) if (map[e.code]) return [player, map[e.code]]
}

const actions = [
  'place',
  'erase',
  'notes',
  'hint',
  'prev',
  'next',
  'undo',
  'redo',
  'help',
  'pause',
  'check',
  'center',
  'up',
  'down',
  'left',
  'right',
]
const repeat = ['left', 'right', 'up', 'down', 'prev', 'next']
export const moves = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }

export class Pads {
  slots = [null, null]
  poll(pads, now, speed, emit) {
    for (const [i, s] of this.slots.entries())
      if (s && !pads[s.index]) {
        this.slots[i] = null
        emit(i, 'disconnect')
      }
    for (const pad of pads) {
      if (!pad || this.slots.some((s) => s?.index === pad.index)) continue
      const i = this.slots.indexOf(null)
      if (i < 0) break
      // The button that wakes the controller shouldn't place a number or dismiss a menu.
      const until = {}
      pad.buttons.forEach((b, j) => {
        if (b.pressed || b.value > 0.5) until[actions[j]] = Infinity
      })
      this.slots[i] = { index: pad.index, until, stick: 0 }
      emit(i, 'connect')
    }
    this.slots.forEach((slot, i) => {
      if (!slot) return
      const pad = pads[slot.index],
        [x, y, u, v] = pad.axes
      const directions = { left: x < -0.55, right: x > 0.55, up: y < -0.55, down: y > 0.55 }
      // A deflection points into the 3×3 keypad. Returning to neutral keeps the pick.
      const stick =
        Math.hypot(u, v) > 0.55
          ? 5 + Math.round(u / Math.hypot(u, v)) + 3 * Math.round(v / Math.hypot(u, v))
          : 0
      if (stick && stick !== slot.stick) emit(i, 'select', stick)
      slot.stick = stick
      for (const [k, action] of actions.entries()) {
        const down = pad.buttons[k]?.pressed || pad.buttons[k]?.value > 0.5 || directions[action]
        if (!down) {
          delete slot.until[action]
          continue
        }
        const next = slot.until[action]
        if (next !== undefined && (!repeat.includes(action) || now < next)) continue
        slot.until[action] = now + (next === undefined ? 315 : speed)
        emit(i, action)
      }
    })
  }
}
