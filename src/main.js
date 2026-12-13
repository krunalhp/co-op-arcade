import './style.css'
import {
  createIcons,
  Gamepad2,
  Keyboard,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Play,
  Pause,
  ChevronsRight,
} from 'lucide'
import { Controls } from './input.js'
import { enable, mute, sound, motor } from './audio.js'

const $ = (id) => document.getElementById(id),
  article = document.querySelector('article')
const icons = () =>
  createIcons({
    icons: { Gamepad2, Keyboard, Volume2, VolumeX, Maximize, Minimize, Play, Pause, ChevronsRight },
  })
const controls = new Controls()
const roles = ['P1 • Wheelman', 'P2 • Enforcer']
let game,
  view,
  mode = 'home',
  previous,
  muted = false,
  devices = '',
  pending = {},
  selection = 0
const time = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
function show(next, html = '') {
  mode = next
  selection = 0
  pending = {}
  $('home').hidden = mode !== 'home'
  $('overlay').hidden = !html
  $('hud').hidden = $('pause').hidden = mode !== 'play'
  article.innerHTML = html
  document.activeElement.blur()
  document.querySelectorAll('.selected').forEach((el) => el.classList.remove('selected'))
  if (mode !== 'play') motor(null)
}
function home() {
  game = null
  show('home')
}
async function start() {
  show('loading', '<h2>Starting engines…</h2>')
  try {
    const [{ Game }, { Renderer }, { loadAssets }] = await Promise.all([
      import('./game.js'),
      import('./render.js'),
      import('./models.js'),
    ])
    view ??= new Renderer(await loadAssets().catch(console.warn))
    game = new Game()
    view.reset(game.player)
    show('play')
  } catch (err) {
    console.error(err)
    show(
      'error',
      '<h2>Unable to start</h2><p>Use a browser with WebGL 2 and hardware acceleration enabled.</p><button id="quit">Back</button>',
    )
    $('quit').onclick = home
  }
}
function guide() {
  previous = mode
  const lines = [
    [
      ['Steer', 'Left stick / A D'],
      ['Gas • Brake & reverse', 'RT LT / W S'],
      ['Drift to charge', 'A / Space'],
      ['Nitro', 'Y / Left Shift'],
      ['Sideswipe', 'LB RB / Q E'],
      ['Pause', 'Start / Esc'],
    ],
    [
      ['Aim • Release for auto', 'Right stick / Arrows'],
      ['Fire', 'RT / J'],
      ['Swing • Parry', 'LT or LB / K'],
      ['Switch gun', 'X / U'],
      ['Switch melee', 'Y / I'],
      ['Pause', 'Start / Esc'],
    ],
  ]
  show(
    'guide',
    `<h2>Controls</h2><div class="row">${lines.map((rows, i) => `<div class="role"><b>${roles[i]}</b>${rows.map(([action, keys]) => `<div class="line">${action}<span>${keys}</span></div>`).join('')}</div>`).join('')}</div><p>Survive four districts in one car. Ram rivals into reach and swing as the red warning flashes to parry.<br>Use two controllers, share a keyboard, or mix both. A / X / Y correspond to × / □ / △.</p><button class="primary" id="back">Back</button>`,
  )
  $('back').onclick = () => (previous === 'home' ? home() : pause())
}
function resume() {
  show(game.phase)
  if (mode === 'draft') draft()
}
function pause(reason = '') {
  show(
    'paused',
    `<h2>Paused</h2><p>${reason || game.district + ' • ' + game.title}</p><button class="primary" id="resume">Resume</button><button id="help">Controls</button><button id="quit">Quit Run</button>`,
  )
  $('resume').onclick = resume
  $('help').onclick = guide
  $('quit').onclick = home
}
function finish() {
  show(
    game.phase,
    `<h2>${game.phase === 'won' ? 'Turf claimed!' : 'Run over'}</h2><p>${game.district} • ${time(Math.floor(game.time))} • ${game.kills} takedowns • ${game.score} pts</p><button class="primary" id="again">Run again</button><button id="quit">Main menu</button>`,
  )
  $('again').onclick = start
  $('quit').onclick = home
}
function draft() {
  const d = game.draft
  show(
    'draft',
    `<h2>Pit stop • <span id="remaining"></span></h2><div class="row">${d.choices.map((cards, i) => `<div class="role"><b>${roles[i]}</b>${cards.map((c) => `<button>${c.name}<span>${c.desc}</span></button>`).join('')}</div>`).join('')}</div><p>Choose with D-pad or A/D and ←/→. Lock in with A or Space and J.</p>`,
  )
  article.querySelectorAll('.role').forEach((col, i) =>
    col.querySelectorAll('button').forEach(
      (el, j) =>
        (el.onclick = () => {
          if (!d.locked[i]) {
            d.selected[i] = j
            pending['confirm' + (i + 1)] = true
          }
        }),
    ),
  )
}
function updateDraft() {
  const d = game.draft
  $('remaining').textContent = Math.ceil(d.remaining)
  article.querySelectorAll('.role').forEach((col, i) => {
    col.firstChild.textContent = roles[i] + (d.locked[i] ? ' ✓' : '')
    col.querySelectorAll('button').forEach((el, j) => {
      el.classList.toggle('selected', d.selected[i] === j)
      el.disabled = d.locked[i]
    })
  })
}
function label(id, value) {
  if ($(id).textContent !== value) $(id).textContent = value
}
function hud() {
  const p = game.player
  label('act', `0${game.act + 1} / 04 • ${game.district}`)
  label('goal', game.objective)
  label('clock', time(Math.ceil(Math.max(0, game.actDuration - game.actTime))))
  label(
    'loadout',
    `Hull ${Math.ceil(p.hp)} • Nitro ${Math.round(p.boost)}%   |   ${p.gun} ${p.reload ? '↻' : p.ammo} • ${p.melee}   |   ${game.kills} KOs`,
  )
  label('notice', game.actTime < 2.4 ? game.title : '')
  motor(p.speed)
}
function toggle(id, name, icon) {
  const btn = $(id)
  btn.setAttribute('aria-label', name)
  btn.innerHTML = `<i data-lucide="${icon}"></i>`
  icons()
}
$('sound').onclick = () => {
  muted = !muted
  mute(muted)
  toggle('sound', muted ? 'Unmute' : 'Mute', muted ? 'volume-x' : 'volume-2')
}
$('screen').hidden = !document.fullscreenEnabled
$('screen').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
document.onfullscreenchange = () =>
  toggle(
    'screen',
    document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen',
    document.fullscreenElement ? 'minimize' : 'maximize',
  )
$('start').onclick = start
$('guide').onclick = guide
$('pause').onclick = () => pause()
document.addEventListener(
  'click',
  () => {
    enable()
    sound('click')
  },
  true,
)
function keyCode(e) {
  return (
    e.code ||
    (/^[a-z]$/i.test(e.key)
      ? `Key${e.key.toUpperCase()}`
      : e.key === ' '
        ? 'Space'
        : e.key === 'Shift'
          ? 'ShiftLeft'
          : e.key)
  )
}
window.onkeydown = (e) => {
  const code = keyCode(e)
  if (e.altKey || e.ctrlKey || e.metaKey || code === 'Tab') return
  if (document.activeElement.tagName === 'BUTTON' && ['Space', 'Enter'].includes(code) && mode !== 'play')
    return
  e.preventDefault()
  if (!e.repeat) {
    enable()
    controls.keys.add(code)
    controls.taps.add(code)
  }
}
window.onkeyup = (e) => controls.keys.delete(keyCode(e))
window.onblur = () => {
  controls.keys.clear()
  controls.taps.clear()
  if (['play', 'draft'].includes(mode)) pause()
}
function menu(i) {
  const buttons = document.querySelectorAll(mode === 'home' ? '.menu button' : 'article button')
  if (!buttons.length) return
  if (i.menu) {
    selection = (selection + i.menu + buttons.length) % buttons.length
    buttons.forEach((el, j) => el.classList.toggle('selected', selection === j))
    sound('click')
  }
  if (i.back || (i.start && mode === 'paused')) {
    if (mode === 'paused') resume()
    else if (mode === 'guide') $('back').click()
    else if (mode !== 'home') home()
  } else if (i.enter || i.start) buttons[selection].click()
}
let gamepadsAvailable = !!navigator.getGamepads
function tick() {
  let pads = []
  if (gamepadsAvailable)
    try {
      pads = navigator.getGamepads()
    } catch (error) {
      if (error.name !== 'SecurityError') throw error
      gamepadsAvailable = false
    }
  const input = controls.read(pads)
  if (devices !== controls.pads.join()) {
    devices = controls.pads.join()
    let count = 0
    controls.pads.forEach((id, i) => {
      if (id !== null) count++
      $(i ? 'rider' : 'driver').innerHTML =
        id === null
          ? '<i data-lucide="keyboard"></i>Keyboard'
          : `<i data-lucide="gamepad-2"></i>Pad ${id + 1}`
    })
    document.querySelector('small').textContent = !gamepadsAvailable
      ? 'Open in a new browser tab for controller support'
      : count === 2
        ? 'Both controllers connected'
        : 'Press any button to connect a controller'
    icons()
  }
  if (mode !== 'play' && mode !== 'draft') return menu(input)
  if (input.lost || input.start || input.back)
    return pause(input.lost ? 'Controller disconnected. Reconnect or use the keyboard.' : '')
  game.step(1 / 60, Object.assign(input, pending))
  pending = {}
  for (const event of game.events.splice(0)) {
    sound(event.type)
    view.event(event)
  }
  if (game.phase !== mode) {
    if (game.phase === 'draft') draft()
    else if (game.phase === 'play') show('play')
    else finish()
  }
}
let last = performance.now(),
  acc = 0
function frame(now) {
  const dt = Math.min(0.2, (now - last) / 1000)
  last = now
  acc += dt
  while (acc >= 1 / 60) {
    tick()
    acc -= 1 / 60
  }
  if (mode === 'play') {
    view.draw(game, dt)
    hud()
  } else if (mode === 'draft') updateDraft()
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
