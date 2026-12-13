import './style.css'
import {
  createIcons,
  CircleHelp,
  Settings,
  Plus,
  ChartNoAxesColumn,
  Timer,
  Pause,
  Undo2,
  Redo2,
  Lightbulb,
  CircleCheck,
  WandSparkles,
  Volume2,
  VolumeX,
  Gamepad2,
  Keyboard,
  Pencil,
  Eraser,
  MousePointer2,
  X,
} from 'lucide'
import {
  box,
  cells,
  col,
  createGame,
  digits,
  edit,
  generate,
  history,
  mask,
  peers,
  position,
  row,
  suggest,
} from './puzzle.js'
import { Pads, moves, keyboard } from './input.js'
import { setup, defaults, guide } from './setup.js'
import { pet } from './pets.js'

const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)]
const icons = () =>
  createIcons({
    icons: {
      CircleHelp,
      Settings,
      Plus,
      ChartNoAxesColumn,
      Timer,
      Pause,
      Undo2,
      Redo2,
      Lightbulb,
      CircleCheck,
      WandSparkles,
      Volume2,
      VolumeX,
      Gamepad2,
      Keyboard,
      Pencil,
      Eraser,
      MousePointer2,
      X,
    },
  })
const dialog = $('dialog'),
  pads = new Pads(),
  key = 'sudoku-duo-v1'
let g,
  active = 0,
  checking = false,
  timer,
  saveTimer,
  audio,
  modalBack,
  last = performance.now()
try {
  g = JSON.parse(localStorage.getItem(key))
} catch {}
g ??= createGame({ ...defaults }, generate('Medium', 19))
function save() {
  clearTimeout(saveTimer)
  try {
    localStorage.setItem(key, JSON.stringify(g))
  } catch {
    message('Browser storage is unavailable. Keep this tab open to continue.')
  }
}
function message(text) {
  clearTimeout(timer)
  $('#message').textContent = text
  $('#message').hidden = !text
  timer = setTimeout(() => ($('#message').hidden = true), 3000)
}
function tone(hz) {
  if (!g.config.sound || !window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') audio.resume()
  const o = audio.createOscillator(),
    gain = audio.createGain()
  o.frequency.value = hz
  gain.gain.value = 0.065
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.19)
  o.connect(gain).connect(audio.destination)
  o.start()
  o.stop(audio.currentTime + 0.2)
}
function pulse(player) {
  const slot = pads.slots[player]
  if (slot && g.config.vibrate)
    navigator
      .getGamepads()
      [slot.index]?.vibrationActuator?.playEffect?.('dual-rumble', {
        duration: 115,
        strongMagnitude: 0.2,
        weakMagnitude: 0.4,
      })
      .catch(() => {})
}

for (const [k, side] of all('.side').entries()) {
  side.innerHTML =
    pet(k) +
    `<div class="panel"><button class="player" title="Use Player ${k + 1} for board clicks"><span><i data-lucide="mouse-pointer-2"></i>Player ${k + 1}</span><small></small></button><div class="keys">${digits.map((n) => `<button aria-label="Player ${k + 1} number ${n}">${n}</button>`).join('')}</div><div class="actions"><button><i data-lucide="pencil"></i>Notes</button><button><i data-lucide="eraser"></i>Erase</button></div></div><button class="device" title="View controls"></button>`
  side.insertAdjacentHTML('beforeend', '<div class="tip" role="status" hidden></div>')
  side.querySelector('.player').onclick = () => {
    active = k
    render()
    message(`Player ${k + 1} now controls board taps.`)
  }
  side.querySelectorAll('.keys button').forEach(
    (b, i) =>
      (b.onclick = () => {
        active = k
        act(k, 'number', i + 1)
      }),
  )
  side.querySelectorAll('.actions button').forEach(
    (b, i) =>
      (b.onclick = () => {
        active = k
        act(k, i ? 'erase' : 'notes')
      }),
  )
  side.querySelector('.device').onclick = help
}
function devices() {
  all('.device').forEach((el, i) => {
    const slot = pads.slots[i]
    el.innerHTML = slot
      ? `<i data-lucide="gamepad-2"></i>Controller ${slot.index + 1}<small><kbd>A</kbd> Place　<kbd>B</kbd> Erase　<kbd>X</kbd> Notes<br>LB / RB · Select　 <kbd>Y</kbd> Hint</small>`
      : `<i data-lucide="keyboard"></i><span>${[...(i ? '←↑↓→' : 'WASD')].map((k) => `<kbd>${k}</kbd>`).join('')}</span>`
  })
  icons()
}
const board = cells.map((i) => {
  const el = document.createElement('button')
  el.tabIndex = -1
  el.onclick = () => act(active, 'cursor', i)
  el.oncontextmenu = (e) => {
    e.preventDefault()
    active = 1
    act(1, 'cursor', i)
  }
  $('#board').append(el)
  return el
})
const wrong = (i) => g.grid[i] && g.grid[i] !== g.solution[i]
function render() {
  const c = g.config
  document.body.classList.toggle('night', c.night)
  document.body.classList.toggle('alt', c.alt)
  $('#level span').textContent = c.source === 'Import' ? 'Imported' : c.level
  const count = g.grid.filter(Boolean).length
  $('#count').textContent = `${count} / 81`
  $('#bar').style.width = `${(100 * count) / 81}%`
  for (const i of cells) {
    const n = g.grid[i],
      sel = g.players.map((p) => p.i === i),
      match = g.players.map((p) => n && c.matching && n === g.grid[p.i])
    const [a, b] = g.players.map(
      (p, k) =>
        sel[k] ||
        match[k] ||
        (c.highlight !== 'Off' &&
          (row(i) === row(p.i) ||
            col(i) === col(p.i) ||
            (c.highlight === 'Lines + box' && box(i) === box(p.i)))),
    )
    const invalid =
      checking || c.errors === 'Instant'
        ? wrong(i)
        : c.errors === 'Conflicts' && n && peers[i].some((j) => g.grid[j] === n)
    const el = board[i]
    el.className = [
      'cell',
      'own' + g.owners[i],
      a && b ? 'both p2' : a ? 'a p1' : b ? 'b p2' : '',
      match.some(Boolean) && 'match',
      invalid && 'bad',
    ]
      .filter(Boolean)
      .join(' ')
    const notes = digits.filter((d) => g.notes[i] & mask(d))
    el.setAttribute(
      'aria-label',
      `${position(i)}: ${n || (notes.length ? 'notes ' + notes.join(', ') : 'empty')}${g.clues[i] ? ', clue' : ''}`,
    )
    const value =
      n ||
      (!notes.length
        ? ''
        : `<span class="marks">${digits.map((d) => `<span>${notes.includes(d) ? d : ''}</span>`).join('')}</span>`)
    const html =
      value +
      sel
        .map((on, k) =>
          on ? `<span class="cursor p${k + 1}">${c.tags ? `<b>P${k + 1}</b>` : ''}</span>` : '',
        )
        .join('')
    if (el.innerHTML !== html) el.innerHTML = html
  }
  all('.side').forEach((side, k) => {
    const p = g.players[k]
    const tip = side.querySelector('.tip')
    if (p.hint && (p.i !== p.hint.i || g.grid[p.i] !== p.hint.old || c.hints === 'Off')) delete p.hint
    tip.hidden = !p.hint
    if (p.hint && tip.querySelector('span')?.textContent !== p.hint.reason) {
      tip.innerHTML = `<span></span><br><button>${p.hint.clear ? 'Clear entry' : 'Reveal'} · Y</button><button>Dismiss</button>`
      tip.querySelector('span').textContent = p.hint.reason
      tip.querySelector('button').onclick = () => act(k, 'hint')
      tip.lastElementChild.onclick = () => {
        delete p.hint
        render()
      }
    }
    side.querySelector('.player small').textContent = position(p.i)
    side.querySelector('.player').setAttribute('aria-pressed', active === k)
    side.querySelector('.actions button').setAttribute('aria-pressed', p.notes)
    side.querySelectorAll('.keys button').forEach((b, j) => {
      b.setAttribute('aria-pressed', j + 1 === p.digit)
      b.classList.toggle('done', c.fade && g.grid.filter((v) => v === j + 1).length === 9)
    })
  })
  $('#undo').disabled = !g.undo.length
  $('#redo').disabled = !g.redo.length
  $('#hint').disabled = c.hints === 'Off' || (!g.players[active].hint && g.hints >= Number(c.hints))
  const title = c.sound ? 'Mute sound' : 'Enable sound'
  if ($('#sound').title !== title) {
    $('#sound').title = title
    $('#sound').setAttribute('aria-label', title)
    $('#sound').innerHTML = `<i data-lucide="volume-${c.sound ? '2' : 'x'}"></i>`
    icons()
  }
  clock()
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, 250)
}

function show(title, content, buttons, back = close) {
  message('')
  modalBack = back
  dialog.innerHTML = `<div class="dialogtop"><h2 id="title">${title}</h2>${back ? '<button class="close" aria-label="Close"><i data-lucide="x"></i></button>' : ''}</div><div class="content">${content}</div><div class="end">${buttons.map(([text], i) => `<button class="${i === buttons.length - 1 ? 'primary' : ''}">${text}</button>`).join('')}</div>`
  if (back) dialog.querySelector('.close').onclick = back
  dialog.querySelectorAll('.end button').forEach((b, i) => (b.onclick = buttons[i][1]))
  icons()
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  dialog.querySelector('.content button, .end button')?.focus({ preventScroll: true })
  return dialog
}
function close() {
  dialog.close()
  document.body.classList.remove('hiddenBoard')
  document.activeElement.blur()
  last = performance.now()
}
dialog.oncancel = (e) => {
  e.preventDefault()
  modalBack?.()
}
function help() {
  show('How to play', guide, [['Got it', close]])
}
function start(c, puzzle) {
  if (puzzle) {
    g = createGame(c, puzzle)
    active = 0
    if (c.prefill) {
      edit(g, 0, 'candidates')
      g.undo = []
    }
  } else g.config = c
  checking = false
  close()
  render()
  save()
}
function configure(fresh) {
  const back = g.finished ? finish : close
  setup(
    g,
    fresh,
    (title, content, buttons) => show(title, content, buttons, back),
    (c, puzzle) => {
      if (puzzle && g.started && !g.finished)
        show('Replace this puzzle?', `<p>Starting a new game will replace your shared progress.</p>`, [
          ['Keep playing', close],
          ['Start game', () => start(c, puzzle)],
        ])
      else start(c, puzzle)
    },
  )
}
function restart() {
  start({ ...g.config }, g)
}
function pause(reason = '') {
  document.body.classList.add('hiddenBoard')
  show(
    'Game paused',
    `<p>${reason || `${g.grid.filter(Boolean).length} of 81 filled · ${g.mistakes} mistakes · ${g.hints} hints used`}</p><div class="quick"><button>Settings</button><button>How to play</button><button>Auto notes</button><button>Clear notes</button><button>Restart</button><button>New game</button></div>`,
    [['Resume', close]],
  )
  const actions = [
    () => configure(false),
    help,
    () => {
      close()
      fill()
    },
    () =>
      show('Clear all notes?', '<p>Your numbers will stay in place.</p>', [
        ['Cancel', close],
        [
          'Clear notes',
          () => {
            close()
            act(0, 'clearNotes')
          },
        ],
      ]),
    () =>
      show('Restart puzzle?', '<p>This clears both players’ progress and resets the clock.</p>', [
        ['Cancel', close],
        ['Restart', restart],
      ]),
    () => configure(true),
  ]
  all('.quick button').forEach((el, i) => (el.onclick = actions[i]))
  $('.end .primary').focus()
}
function hint(k) {
  const p = g.players[k]
  if (p.hint) {
    const { clear, i } = p.hint
    delete p.hint
    return act(k, clear ? 'erase' : 'reveal', g.solution[i])
  }
  if (g.config.hints === 'Off' || g.hints >= Number(g.config.hints)) return message('No hints available.')
  const h = suggest(g, p.i)
  g.hints++
  p.i = h.i
  p.hint = { ...h, old: g.grid[h.i] }
  render()
}
function fill() {
  if (g.notes.some(Boolean))
    show('Refresh notes?', `<p>This replaces your shared pencil marks with all legal candidates.</p>`, [
      ['Cancel', close],
      [
        'Refresh',
        () => {
          close()
          act(0, 'candidates')
        },
      ],
    ])
  else act(0, 'candidates')
}
function finish() {
  const win = g.finished === 'win',
    timeout = g.finished === 'time'
  const buttons = [
    ['Restart', restart],
    ['New game', () => configure(true)],
  ]
  if (!win)
    buttons.push([
      'Continue',
      () => {
        if (timeout) g.config.clock = 'Untimed'
        else g.config.limit = 'Unlimited'
        g.finished = null
        close()
        render()
      },
    ])
  show(
    win ? 'Solved together!' : timeout ? 'Time’s up' : 'Mistake limit reached',
    `<div class="summary">${g.grid.filter(Boolean).length} of 81 filled · ${g.hints} hints · ${g.mistakes} mistakes</div><p>${win ? 'The whole board is correct.' : timeout ? 'Keep solving together without a timer.' : 'Continue with unlimited mistakes or try again.'}${g.config.clock === 'Untimed' ? '' : ` Time played: ${Math.floor(g.elapsed / 60)}m ${Math.floor(g.elapsed % 60)}s.`}</p>`,
    buttons,
    null,
  )
  $('.end .primary').focus()
}
function clock() {
  const c = g.config,
    down = c.clock === 'Countdown',
    seconds = down ? Math.max(0, 60 * c.minutes - Math.floor(g.elapsed)) : Math.floor(g.elapsed)
  const text =
    c.clock === 'Untimed'
      ? 'Untimed'
      : [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':')
  if ($('time').textContent !== text) $('time').textContent = text
  $('.timer').classList.toggle('warn', down && seconds < 60)
  if (down && !seconds && !g.finished) {
    g.finished = 'time'
    save()
    finish()
  }
}
function move(p, [dx, dy]) {
  let x = col(p.i),
    y = row(p.i)
  for (let step = 0; step < 9; step++) {
    x += dx
    y += dy
    if (!g.config.wrap && (x < 0 || x > 8 || y < 0 || y > 8)) return
    x = (x + 9) % 9
    y = (y + 9) % 9
    if (!g.config.skip || !g.clues[y * 9 + x]) {
      p.i = y * 9 + x
      return
    }
  }
}
function act(k, action, n) {
  if (dialog.open || g.finished) return
  if (action === 'pause') return pause()
  if (action === 'help') return help()
  if (!g.started) {
    g.started = true
    last = performance.now()
  }
  const p = g.players[k]
  checking = false
  if (moves[action]) move(p, moves[action])
  else if (action === 'cursor') p.i = n
  else if (action === 'prev' || action === 'next') p.digit = ((p.digit + (action === 'prev' ? 7 : 9)) % 9) + 1
  else if (action === 'select' || action === 'center') p.digit = n || 5
  else if (action === 'notes') {
    p.notes = !p.notes
    tone(510)
  } else if (action === 'undo' || action === 'redo') {
    if (!history(g, action)) message(`Nothing to ${action}.`)
  } else if (action === 'hint') return hint(k)
  else if (action === 'check') {
    checking = true
    const errors = cells.filter(wrong).length
    message(
      errors
        ? `${errors} incorrect ${errors === 1 ? 'entry' : 'entries'} highlighted.`
        : 'All entries are correct so far!',
    )
  } else {
    const mistakes = g.mistakes
    if (action === 'number') p.digit = n
    const response = edit(
      g,
      k,
      action === 'number' || action === 'place' ? (p.notes ? 'note' : 'place') : action,
      n || p.digit,
    )
    if (
      g.config.advance &&
      !response &&
      !p.notes &&
      ['number', 'place'].includes(action) &&
      g.grid[p.i] === g.solution[p.i]
    ) {
      for (let offset = 1; offset < 81; offset++) {
        const j = (p.i + offset) % 81
        if (!g.grid[j] && j !== g.players[1 - k].i) {
          p.i = j
          break
        }
      }
    }
    if (response) message(response)
    else if (mistakes !== g.mistakes && (g.config.errors === 'Instant' || g.config.limit !== 'Unlimited')) {
      pulse(k)
      tone(167)
      if (g.config.limit !== 'Unlimited') message(`Team mistakes: ${g.mistakes} / ${g.config.limit}`)
    } else tone(k ? 660 : 523)
  }
  render()
  if (g.grid.every((v, i) => v === g.solution[i])) {
    g.finished = 'win'
    pulse(0)
    pulse(1)
    tone(880)
  } else if (g.mistakes >= Number(g.config.limit)) g.finished = 'mistakes'
  if (g.finished) {
    save()
    finish()
  }
}

$('#pause').onclick = () => pause()
$('#new').onclick = $('#level').onclick = () => configure(true)
$('#settings').onclick = () => configure(false)
$('#help').onclick = help
$('#sound').onclick = () => {
  g.config.sound = !g.config.sound
  render()
  tone(600)
}
for (const name of ['hint', 'check', 'undo', 'redo']) $('#' + name).onclick = () => act(active, name)
$('#fill').onclick = fill
let tabbing = false
window.onkeydown = (e) => {
  if (dialog.open) return
  if (e.code === 'Tab') tabbing = true
  if (
    tabbing &&
    document.activeElement.matches('button:focus-visible') &&
    ['Enter', 'Space'].includes(e.code)
  )
    return
  const cmd = keyboard(e)
  if (!cmd) return
  e.preventDefault()
  document.activeElement.blur()
  if (!e.repeat || moves[cmd[1]]) act(...cmd)
}
function navigate(action) {
  const el = document.activeElement
  if (action === 'erase' || action === 'pause') return modalBack?.()
  if (action === 'place') return el.click()
  const dir = moves[action] || { prev: [-1, 0], next: [1, 0] }[action]
  if (!dir) return
  if ($('#title').textContent === 'How to play' && dir[1]) {
    dialog.scrollBy(0, dir[1] * 130)
    return
  }
  if (el.type === 'number' && dir[0]) {
    el.stepUp(dir[0])
    el.oninput()
    return
  }
  const list = all('dialog button:not(:disabled),dialog input,dialog textarea')
  const idx = list.indexOf(el),
    step = dir[0] || dir[1]
  let next = list[(idx + step + list.length) % list.length]
  if (dir[1]) {
    const top = (b) => (b.closest('.end') ? dialog.scrollHeight : b.closest('.dialogtop') ? 0 : b.offsetTop)
    const y = top(el),
      x = el.offsetLeft + el.offsetWidth / 2
    const distance = (b) => Math.abs(top(b) - y) * 100 + Math.abs(b.offsetLeft + b.offsetWidth / 2 - x)
    next = list.filter((b) => (top(b) - y) * step > 10).sort((a, b) => distance(a) - distance(b))[0] || next
  }
  next.focus({ preventScroll: true })
  next.scrollIntoView({ block: 'center' })
}
function padAction(k, action, n) {
  if (action === 'connect' || action === 'disconnect') {
    devices()
    if (action === 'disconnect' && !dialog.open && g.started)
      pause(`Player ${k + 1} disconnected. Reconnect or switch to the keyboard.`)
    return
  }
  document.body.classList.add('usingPad')
  if (dialog.open) navigate(action)
  else act(k, action, n)
}
window.onpointerdown = () => {
  tabbing = false
  document.body.classList.remove('usingPad')
}
let hasPads = !!navigator.getGamepads
function frame(now) {
  if (!dialog.open && g.started && !g.finished) {
    const old = Math.floor(g.elapsed)
    g.elapsed += Math.max(0, now - last) / 1000
    if (Math.floor(g.elapsed) !== old) {
      clock()
      if (Math.floor(g.elapsed) % 5 === 0) save()
    }
  }
  last = now
  if (hasPads && !document.hidden) {
    try {
      pads.poll(navigator.getGamepads(), now, { Slow: 210, Normal: 130, Fast: 80 }[g.config.speed], padAction)
    } catch (e) {
      if (e.name !== 'SecurityError') throw e
      hasPads = false
      message('Open in a separate tab to use controllers.')
    }
  }
  requestAnimationFrame(frame)
}
document.onvisibilitychange = () => {
  if (document.hidden && g.started && !dialog.open) pause()
  save()
}
window.onpagehide = save
devices()
render()
if (g.finished) finish()
else if (g.started) pause('Your shared puzzle was saved on this device.')
requestAnimationFrame(frame)
