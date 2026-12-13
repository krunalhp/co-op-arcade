import { generate, levels, solve } from './puzzle.js'

export const defaults = {
  source: 'Random',
  level: 'Medium',
  clock: 'Stopwatch',
  minutes: 15,
  errors: 'Instant',
  limit: 'Unlimited',
  hints: 'Unlimited',
  auto: 'Last cell',
  clean: true,
  prefill: false,
  highlight: 'Lines',
  matching: true,
  fade: true,
  tags: true,
  alt: false,
  night: false,
  wrap: true,
  skip: false,
  advance: false,
  speed: 'Normal',
  vibrate: true,
  sound: true,
}

export function setup(g, fresh, show, apply) {
  const c = { ...g.config }
  let tab = fresh ? 'Puzzle' : 'Assists',
    custom = g.config.source === 'Import' ? g.clues.join('') : ''
  const choice = (key, title, items, details = '') =>
    `<div class="group">${title}<div class="options" role="group" aria-label="${title}">${items.map((item) => `<button data-key="${key}" data-value="${item}" aria-pressed="${c[key] === item}">${item}</button>`).join('')}</div>${details ? `<small>${details}</small>` : ''}</div>`
  const toggle = (key, title, details = '') =>
    `<div class="row"><span>${title}<small>${details}</small></span><button class="toggle" aria-label="${title}" data-key="${key}" aria-pressed="${c[key]}"></button></div>`
  function render(focus) {
    const tabs = [fresh ? 'Puzzle' : 'Game', 'Assists', 'Display', 'Controls']
    const contents = {
      Puzzle:
        choice(
          'source',
          'Puzzle type',
          ['Random', 'Daily', 'Import'],
          'Daily puzzles are the same all day at each level.',
        ) +
        (c.source === 'Import'
          ? `<label class="group">Puzzle code<textarea rows="3" maxlength="200" placeholder="81 digits. Use 0 or . for blanks."></textarea></label>`
          : choice(
              'level',
              'Difficulty',
              Object.keys(levels),
              `About ${levels[c.level]} starting numbers. Every puzzle has one solution.`,
            )) +
        choice('clock', 'Timer', ['Untimed', 'Stopwatch', 'Countdown']) +
        (c.clock === 'Countdown'
          ? `<div class="row"><span>Minutes<small>1–180 · Continue untimed when time runs out.</small></span><input aria-label="Minutes" type="number" value="${c.minutes}" min="1" max="180"></div>`
          : '') +
        choice(
          'limit',
          'Team mistakes',
          ['Unlimited', '3', '5', '10'],
          'A limit counts incorrect entries, even after undo.',
        ) +
        toggle('prefill', 'Start with candidate notes'),
      Game: `<div class="summary">${g.config.source === 'Import' ? 'Imported' : g.config.level} · ${g.config.clock}</div><p>${g.hints} hints used · ${g.mistakes} mistakes · ${g.grid.filter(Boolean).length} of 81 filled</p><label class="group">Original puzzle code<textarea readonly rows="3">${g.clues.join('')}</textarea><small>Copy this code into New game → Import to share the puzzle.</small></label><p>Use New game to change the timer, difficulty or mistake limit.</p>`,
      Assists:
        choice(
          'errors',
          'Highlight mistakes',
          ['Off', 'Conflicts', 'Instant'],
          'Conflicts marks duplicates only. Instant checks the solution.',
        ) +
        choice(
          'auto',
          'Auto-fill',
          ['Off', 'Last cell', 'Singles'],
          'Last cell completes a row, column or box with one space left. Singles also fills nearby cells with one legal number. No chain reactions.',
        ) +
        choice(
          'hints',
          'Team hints',
          ['Off', '3', '5', 'Unlimited'],
          'A hint explains the next step before revealing the answer.',
        ) +
        toggle('clean', 'Clean up notes', 'Remove placed numbers from related cells.'),
      Display:
        choice('highlight', 'Cursor highlights', ['Off', 'Lines', 'Lines + box']) +
        toggle('matching', 'Highlight matching numbers') +
        toggle('fade', 'Dim completed digits') +
        toggle('tags', 'Show P1 and P2 labels') +
        toggle('alt', 'Blue and teal cursors', 'Use teal instead of coral for Player 2.') +
        toggle('night', 'Night mode'),
      Controls:
        choice('speed', 'Stick repeat speed', ['Slow', 'Normal', 'Fast']) +
        toggle('wrap', 'Wrap at edges', 'Move from one edge to the opposite side.') +
        toggle('skip', 'Skip starting clues', 'Jump to editable cells when moving.') +
        toggle(
          'advance',
          'Auto-advance',
          'After a correct entry, move to the next empty cell, skipping your partner’s cursor.',
        ) +
        toggle('sound', 'Sound effects') +
        toggle(
          'vibrate',
          'Controller vibration',
          'On supported controllers, pulse on mistakes and completion.',
        ),
    }
    const nav = `<div class="tabs">${tabs.map((t) => `<button data-tab="${t}" aria-pressed="${tab === t}">${t}</button>`).join('')}</div>`
    const dialog = show(
      fresh ? 'New game' : 'Settings',
      nav + contents[tab] + '<div id="error" role="alert"></div>',
      [[fresh ? 'Start game' : 'Save settings', submit]],
    )
    const textarea = dialog.querySelector('textarea')
    if (textarea) {
      textarea.value = fresh ? custom : g.clues.join('')
      textarea.oninput = () => (custom = textarea.value)
      textarea.onfocus = () => textarea.select()
    }
    const minutes = dialog.querySelector('input')
    if (minutes) minutes.oninput = () => (c.minutes = minutes.valueAsNumber)
    for (const b of dialog.querySelectorAll('[data-tab],[data-key]')) {
      const { key, value, tab: t } = b.dataset
      if (focus === (t || key + value)) b.focus()
      b.onclick = () => {
        if (t) tab = t
        else c[key] = value ?? !c[key]
        render(t || key + value)
      }
    }
  }
  function submit() {
    const error = (message) => {
      document.querySelector('#error').textContent = message
      document.querySelector('#error').scrollIntoView({ block: 'center' })
    }
    if (!fresh) return apply(c)
    if (c.clock === 'Countdown' && (!Number.isInteger(c.minutes) || c.minutes < 1 || c.minutes > 180))
      return error('Enter a whole number of minutes from 1 to 180.')
    if (c.clock !== 'Countdown') c.minutes = g.config.minutes
    if (c.source === 'Import') {
      const code = custom.replace(/\s/g, '').replaceAll('.', '0')
      if (!/^\d{81}$/.test(code) || !code.includes('0') || code.replaceAll('0', '').length < 17)
        return error('Enter 81 digits with at least 17 clues and one blank.')
      const clues = Array.from(code, Number),
        solution = solve(clues)
      if (!solution) return error('Check the clues. The puzzle must have exactly one solution.')
      return apply(c, { clues, solution })
    }
    const now = new Date()
    apply(
      c,
      generate(
        c.level,
        c.source === 'Daily'
          ? now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate()
          : undefined,
      ),
    )
  }
  render()
}

export const guide = `<p>Fill each row, column and 3×3 box with 1–9 once. You share the board, notes and undo history. There are no turns or individual scores.</p>
<div class="summary">Two controllers</div><p>Press a button on each pad to connect. Either player can open the team menu with Start. Use the D-pad and A to navigate, B to go back.</p>
${[
  ['Move', 'D-pad or left stick'],
  ['Choose a number', 'LB / RB or point right stick'],
  ['Select 5 · Check', 'Click right · Click left stick'],
  ['Place · Erase', 'A · B'],
  ['Notes · Hint', 'X · Y'],
  ['Undo · Redo', 'LT · RT'],
  ['This guide', 'View / Share'],
]
  .map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`)
  .join('')}
<div class="summary">Shared keyboard</div><p>P1: WASD to move, 1–9 to enter or Q/E to cycle and Space to place. F toggles notes. R erases.</p><p>P2: arrow keys to move, number pad to enter or comma/period to cycle and Enter to place. Slash toggles notes. Backspace erases.</p><p>Esc pauses. H suggests a move. Ctrl+Z undoes and Ctrl+Y redoes.</p>
<div class="summary">Mouse and touch</div><p>Tap a player’s name to choose their cursor, then tap a cell and a keypad number. Right-click a cell to move P2. Each keypad always controls its own cursor.</p><p>Auto notes fills every empty cell with legal candidates. The team menu can clear notes, restart or change settings. Progress saves automatically in this browser.</p>`
