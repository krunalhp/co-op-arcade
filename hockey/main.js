import { RULES, createGame, advance, clearPowers } from './game.js'
import { Input } from './input.js'
import { Sound } from './audio.js'
import { clock, createStage } from './render.js'
import './style.css'

const KEYS =
  'D-pad or left stick moves, A confirms and Start or Esc pauses. Keyboard: W A S D and arrow keys, Enter and Esc.'
// Settings that change the match being played at once. The rest start with the next game.
const LIVE = ['speed', 'friction', 'powerups', 'spinner']
const percent = (value) => `${Math.round(value * 100)}%`
const ON_OFF = [
  [true, 'On'],
  [false, 'Off'],
]

const canvas = document.getElementById('rink')
const overlay = document.getElementById('overlay')
const mute = document.getElementById('mute')
const dom = {}
for (const id of ['kicker', 'title', 'pads', 'rows', 'note', 'hint']) dom[id] = document.getElementById(id)

const sound = new Sound()
const input = new Input()
const stage = createStage(canvas, matchMedia('(prefers-reduced-motion: reduce)').matches)

// ---- Settings and menus ----

const DEFAULTS = {
  mode: 'goals',
  target: 5,
  minutes: 3,
  speed: 1,
  friction: 0.4,
  powerups: true,
  spinner: false,
  sound: true,
}
const STORE = 'faceoff-settings'
function loadSettings() {
  try {
    const { ice, ...saved } = JSON.parse(localStorage.getItem(STORE)) || {}
    // Friction used to be one of three ice surfaces. A saved choice keeps its feel.
    return { ...DEFAULTS, friction: [0.1, 0.4, 0.9][ice] ?? DEFAULTS.friction, ...saved }
  } catch {
    return { ...DEFAULTS }
  }
}
function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(settings))
  } catch {
    // Storage can be blocked. The game still runs with this session's settings.
  }
}
function newGame() {
  const { sound: _, ...options } = settings
  return createGame(options)
}

let settings = loadSettings()
let game = newGame()
// The open menu: 'menu', 'pause' or 'over'. Play runs while it is null.
let screen = 'menu'
let list = []
let items = []
let focus = 0
let reason = ''
let overAt = null

function menuRows() {
  if (screen === 'over')
    return [
      { label: 'Rematch', run: start, primary: true },
      { label: 'Change setup', run: quit },
    ]
  const table = [
    {
      key: 'mode',
      label: 'Game mode',
      options: [
        ['goals', 'First to X'],
        ['timed', 'Timed match'],
        ['sudden', 'Sudden death'],
      ],
    },
  ]
  if (settings.mode === 'timed')
    table.push({
      key: 'minutes',
      label: 'Match length',
      options: [
        [2, '2 min'],
        [3, '3 min'],
        [5, '5 min'],
      ],
    })
  else if (settings.mode === 'goals')
    table.push({
      key: 'target',
      label: 'First to',
      options: [
        [5, '5 goals'],
        [7, '7 goals'],
        [10, '10 goals'],
      ],
    })
  table.push(
    { key: 'speed', label: 'Striker speed', min: 1, max: 2, step: 0.1 },
    { key: 'friction', label: 'Ice friction', min: 0, max: 1, step: 0.1 },
    { key: 'powerups', label: 'Power-ups', options: ON_OFF },
    { key: 'spinner', label: 'Spinning stick', options: ON_OFF },
  )
  if (screen === 'pause')
    return [
      { label: 'Resume', run: resume, primary: true },
      { label: 'Rematch', run: start },
      ...table,
      { label: 'Quit to menu', run: quit },
    ]
  return [...table, { label: 'Start match', run: start, primary: true }]
}

// What the chosen rules mean, for the menu to show under the settings.
function ruleNote() {
  // Before a match the note follows the choices. During one it states the rules in force.
  const { mode, target, minutes } = screen === 'menu' ? settings : game.options
  if (mode === 'timed') return `${minutes} minutes on the clock. A level score goes to overtime.`
  return mode === 'sudden' ? 'The next goal wins.' : `First to ${target} goals wins.`
}
function notes() {
  if (screen === 'over')
    return `Final score ${game.score[0]} – ${game.score[1]}  ·  Fastest shot ${Math.round(game.top).toLocaleString()}  ·  ${clock(game.elapsed, true)} played`
  const rules = ['mode', 'target', 'minutes'].some((key) => settings[key] !== game.options[key])
  return (
    reason ||
    (screen === 'pause' && rules
      ? 'Match rules start with the next game. Rematch begins it now.'
      : ruleNote())
  )
}

function build() {
  list = menuRows()
  focus = Math.max(0, Math.min(focus, list.length - 1))
  items = list.map((row, index) => {
    const el = document.createElement('div')
    el.className = 'row' + (row.run ? ' action' : '')
    const click = (run) => {
      focus = index
      run()
    }
    el.onpointerenter = () => {
      if (screen && focus !== index) {
        focus = index
        focusPaint()
      }
    }
    if (row.run) {
      const button = document.createElement('button')
      button.type = 'button'
      button.tabIndex = -1
      button.textContent = row.label
      if (row.primary) button.className = 'primary'
      button.onclick = () => click(row.run)
      el.append(button)
      return el
    }
    const label = document.createElement('span')
    label.className = 'label'
    label.textContent = row.label
    const group = document.createElement('div')
    el.append(label, group)
    if (row.step) {
      group.className = 'slider'
      const range = document.createElement('input')
      range.type = 'range'
      range.tabIndex = -1
      range.min = row.min
      range.max = row.max
      range.step = row.step
      range.value = settings[row.key]
      range.setAttribute('aria-label', row.label)
      const readout = document.createElement('output')
      readout.textContent = percent(settings[row.key])
      // Dragging must not rebuild the menu, or the handle would slip from under the pointer.
      range.oninput = () => {
        focus = index
        focusPaint()
        set(row.key, Number(range.value), false)
        readout.textContent = percent(settings[row.key])
      }
      // Keys belong to the players, so the handle gives them back once it is let go.
      range.onchange = () => range.blur()
      group.append(range, readout)
    } else {
      group.className = 'segments'
      for (const [value, text] of row.options) {
        const button = document.createElement('button')
        button.type = 'button'
        button.tabIndex = -1
        button.textContent = text
        button.setAttribute('aria-pressed', value === settings[row.key])
        if (value === settings[row.key]) button.classList.add('on')
        button.onclick = () => click(() => set(row.key, value))
        group.append(button)
      }
    }
    return el
  })
  dom.rows.replaceChildren(...items)
  dom.note.textContent = notes()
  focusPaint()
}
function focusPaint() {
  items.forEach((el, index) => el.classList.toggle('focus', index === focus))
  // A short window scrolls the panel, so the chosen row is brought into view.
  items[focus]?.scrollIntoView({ block: 'nearest' })
}

function set(key, value, rebuild = true) {
  if (settings[key] === value) return
  settings[key] = value
  save()
  if (LIVE.includes(key)) {
    game.options[key] = value
    if (key === 'powerups') clearPowers(game)
  }
  if (rebuild) build()
  sound.play('move')
}
// Left and right stop at the ends of a slider. Confirm steps up and starts again from the low end.
function change(row, step, wrap = false) {
  if (!row?.key) return
  if (row.step) {
    const count = Math.round((row.max - row.min) / row.step)
    const at = Math.round((settings[row.key] - row.min) / row.step) + step
    const next = wrap ? (at + count + 1) % (count + 1) : Math.max(0, Math.min(count, at))
    // Rounding keeps a tenth a tenth after many steps.
    return set(row.key, Number((row.min + next * row.step).toFixed(2)))
  }
  const values = row.options.map(([value]) => value)
  const at = Math.max(0, values.indexOf(settings[row.key]))
  set(row.key, values[(at + step + values.length) % values.length])
}

function show(name, why = '') {
  screen = name
  reason = why
  focus = 0
  const winner = game.winner
  dom.kicker.textContent =
    name === 'over' ? 'Full time' : name === 'pause' ? 'Paused' : 'Two-player air hockey'
  dom.title.textContent =
    name === 'over' ? `Player ${winner + 1} wins` : name === 'pause' ? 'Match paused' : 'Face-Off'
  dom.title.className = name === 'over' ? `p${winner}` : ''
  dom.pads.hidden = name === 'over'
  dom.hint.textContent = KEYS
  build()
  overlay.hidden = false
}
function hide() {
  screen = null
  reason = ''
  overlay.hidden = true
}
function start() {
  game = newGame()
  stage.reset()
  overAt = null
  hide()
  sound.play('confirm')
}
function resume() {
  hide()
  sound.play('confirm')
}
function quit() {
  // A fresh rink with the chosen settings sits behind the menu.
  game = newGame()
  stage.reset()
  overAt = null
  show('menu')
}

function steer(menu) {
  if (menu.up || menu.down) {
    focus = (focus + (menu.down ? 1 : list.length - 1)) % list.length
    focusPaint()
    sound.play('move')
  }
  if (menu.left || menu.right) change(list[focus], menu.right ? 1 : -1)
  if (menu.confirm) {
    const row = list[focus]
    if (row.run) row.run()
    else change(row, 1, true)
  }
  if (menu.back && screen === 'pause') resume()
  if (menu.pause) (screen === 'pause' ? resume : start)()
}

let badgeText = ''
// Live controller badges: a pad that answered this frame, or the keys that stand in for it.
function badges(pads) {
  const text = pads.map((on, i) => (on ? 'Controller connected' : i ? 'Arrow keys' : 'W A S D keys'))
  if (text.join() === badgeText) return
  badgeText = text.join()
  dom.pads.replaceChildren(
    ...text.map((note, i) => {
      const badge = document.createElement('span')
      badge.className = 'pad' + (pads[i] ? ' live' : '')
      badge.textContent = `P${i + 1}  ${note}`
      return badge
    }),
  )
}

// ---- Sound ----

function applySound() {
  sound.on = settings.sound
  document.body.classList.toggle('muted', !settings.sound)
  mute.setAttribute('aria-label', settings.sound ? 'Mute sound' : 'Unmute sound')
  mute.title = settings.sound ? 'Mute sound (M)' : 'Unmute sound (M)'
}
mute.onclick = () => {
  sound.unlock()
  settings.sound = !settings.sound
  save()
  applySound()
  sound.play('confirm')
}

// The speaker follows the simulation. Faster shots and bounces are louder.
function react(e) {
  const strength = e.speed / RULES.maxPuck
  if (e.type === 'hit') sound.play('hit', strength)
  else if (e.type === 'wall' || e.type === 'stick') sound.play('wall', strength)
  else if (
    ['post', 'block', 'goal', 'pickup', 'turbo', 'expire', 'count', 'go', 'overtime', 'over'].includes(e.type)
  )
    sound.play(e.type)
}

// ---- Keys ----

const SCROLL = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'])
window.onkeydown = (e) => {
  if (SCROLL.has(e.code)) e.preventDefault()
  if (e.repeat) return
  sound.unlock()
  input.key(e.code, true)
}
window.onkeyup = (e) => input.key(e.code, false)
window.addEventListener('blur', () => {
  // Keys that were down when the window lost focus never report being released.
  input.keys.clear()
  if (!screen) show('pause', 'The window lost focus.')
})
document.onvisibilitychange = () => {
  if (document.hidden && !screen) show('pause', 'The tab was hidden.')
}

function pads() {
  try {
    return navigator.getGamepads?.() || []
  } catch {
    // Some browsers refuse controllers on plain files. The keyboard still works.
    return []
  }
}

// ---- Play ----

function play(move, dt, now) {
  stage.watch(game)
  for (const e of advance(game, move, dt)) {
    stage.react(e, game)
    react(e)
  }
  // Let the winning moment be seen before the menu covers it.
  if (game.phase === 'over') {
    if (overAt === null) overAt = now
    else if (now - overAt > 900) show('over')
  }
}

let last = performance.now()
function frame(now) {
  requestAnimationFrame(frame)
  // A frame that arrives late must not fast-forward the match.
  const dt = Math.min((now - last) / 1000, 0.1)
  last = now
  const state = input.sample(pads(), now)
  badges(state.pads)
  if (state.menu.mute) mute.onclick()
  if (state.lost && !screen)
    show('pause', 'A controller disconnected. Keyboard controls still work, or reconnect it and resume.')
  if (screen) steer(state.menu)
  else if (state.menu.pause) show('pause')
  else play(state.move, dt, now)
  stage.step(dt, game, screen !== null)
  stage.draw(now, game)
}

applySound()
show('menu')
stage.resize()
addEventListener('resize', stage.resize)
requestAnimationFrame(frame)
