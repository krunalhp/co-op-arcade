const nine = Array.from({ length: 9 }, (_, i) => i)
export const digits = nine.map((i) => i + 1)
export const cells = Array.from({ length: 81 }, (_, i) => i)
export const row = (i) => Math.floor(i / 9)
export const col = (i) => i % 9
export const box = (i) => Math.floor(row(i) / 3) * 3 + Math.floor(col(i) / 3)
export const units = [row, col, box].flatMap((fn) => nine.map((n) => cells.filter((i) => fn(i) === n)))
export const peers = cells.map((i) =>
  cells.filter((j) => i !== j && (row(i) === row(j) || col(i) === col(j) || box(i) === box(j))),
)
export const levels = { Relaxed: 48, Easy: 41, Medium: 34, Hard: 29, Expert: 25 }
export const mask = (n) => 1 << n
export function candidates(grid, i) {
  if (grid[i]) return 0
  let options = 1022
  for (const j of peers[i]) options &= ~mask(grid[j])
  return options
}

// Stop at the second solution: both generation and import require exactly one.
export function solve(input) {
  if (
    input.length !== 81 ||
    input.some(
      (v, i) => !Number.isInteger(v) || v < 0 || v > 9 || (v && peers[i].some((j) => input[j] === v)),
    )
  )
    return null
  const board = input.slice()
  let solution = null,
    count = 0
  function visit() {
    let index = -1,
      best = 10,
      options
    for (const i of cells) {
      if (board[i]) continue
      const choices = candidates(board, i)
      if (!choices) return
      let size = 0
      for (let bits = choices; bits; bits &= bits - 1) size++
      if (size < best) {
        index = i
        best = size
        options = choices
      }
      if (size === 1) break
    }
    if (index === -1) {
      solution = board.slice()
      count++
      return
    }
    for (const n of digits)
      if (options & mask(n)) {
        board[index] = n
        visit()
        board[index] = 0
        if (count > 1) return
      }
  }
  visit()
  return count === 1 ? solution : null
}

export function generate(level, seed = Math.random() * 4294967296) {
  let state = seed >>> 0
  function shuffle(items) {
    const result = items.slice()
    for (let i = result.length - 1; i > 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      const j = Math.floor((state / 4294967296) * (i + 1))
      ;[result[i], result[j]] = [result[j], result[i]]
    }
    return result
  }
  const order = () => shuffle([0, 1, 2]).flatMap((b) => shuffle([0, 1, 2]).map((i) => b * 3 + i))
  const r = order(),
    c = order(),
    d = shuffle(digits)
  const solution = cells.map((i) => d[(r[row(i)] * 3 + Math.floor(r[row(i)] / 3) + c[col(i)]) % 9])
  let clues = solution.slice(),
    left = 81
  for (const i of shuffle(cells)) {
    clues[i] = 0
    if (!solve(clues)) clues[i] = solution[i]
    else if (--left === levels[level]) break
  }
  return { clues, solution }
}

export const position = (i) => `R${row(i) + 1} · C${col(i) + 1}`
const single = (bits) => bits !== 0 && !(bits & (bits - 1))
export function suggest(game, focus) {
  const { grid, solution } = game
  const wrong = cells.find((i) => grid[i] && grid[i] !== solution[i])
  if (wrong !== undefined)
    return { i: wrong, reason: 'This entry is incorrect. Clear it before looking for singles.', clear: true }
  const order = [focus, ...cells].filter((i) => !grid[i])
  const choices = cells.map((i) => candidates(grid, i))
  for (const i of order)
    if (single(choices[i]))
      return { i, reason: 'Only one number fits after checking this row, column and box.' }
  for (const i of order)
    for (const [u, unit] of units.entries()) {
      if (!unit.includes(i)) continue
      const n = solution[i]
      if (!unit.some((j) => j !== i && choices[j] & mask(n)))
        return {
          i,
          reason: `This is the only place for ${n} in this ${['row', 'column', 'box'][Math.floor(u / 9)]}.`,
        }
    }
  return {
    i: order[0],
    reason: 'No simple singles remain. Compare the candidates here, or reveal the answer.',
  }
}

export function createGame(config, puzzle) {
  const { clues, solution } = puzzle
  const closest = (target) =>
    cells.filter((i) => !clues[i]).sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0]
  return {
    config,
    clues,
    solution,
    grid: clues.slice(),
    notes: cells.map(() => 0),
    owners: cells.map(() => 0),
    players: [
      { i: closest(20), digit: 1, notes: false },
      { i: closest(60), digit: 7, notes: false },
    ],
    elapsed: 0,
    started: false,
    mistakes: 0,
    hints: 0,
    undo: [],
    redo: [],
  }
}

function put(g, i, n, owner) {
  g.grid[i] = n
  g.owners[i] = n ? owner : 0
  g.notes[i] = 0
  if (n && g.config.clean) for (const j of peers[i]) g.notes[j] &= ~mask(n)
}
function snapshot(g) {
  return { grid: g.grid.slice(), owners: g.owners.slice(), notes: g.notes.slice() }
}
export function history(g, key) {
  const saved = g[key].pop()
  if (!saved) return false
  g[key === 'undo' ? 'redo' : 'undo'].push(snapshot(g))
  Object.assign(g, saved)
  return true
}

// A player's entry and any automatic consequences form one team undo step.
export function edit(g, player, action, n) {
  const p = g.players[player],
    i = p.i,
    old = g.grid[i],
    before = snapshot(g)
  if (action === 'candidates') {
    g.notes = cells.map((j) => candidates(g.grid, j))
  } else if (action === 'clearNotes') g.notes.fill(0)
  else {
    if (g.clues[i]) return 'That number is a clue.'
    if (action === 'erase') put(g, i, 0, 0)
    else if (action === 'note') {
      if (old) return 'Erase the number before adding notes.'
      g.notes[i] ^= mask(n)
    } else {
      if (old === n) return ''
      if (old && g.owners[i] !== player + 1)
        return 'Your teammate filled this cell. Erase it first to change it.'
      put(g, i, n, player + 1)
      if (n !== g.solution[i]) g.mistakes++
      else if (g.config.auto !== 'Off' && g.grid.every((v, j) => !v || v === g.solution[j])) {
        // Only inspect units touched by the move. Never cascade through a puzzle.
        const fill = new Set()
        for (const unit of units)
          if (unit.includes(i)) {
            const empty = unit.filter((j) => !g.grid[j])
            if (empty.length === 1) fill.add(empty[0])
          }
        if (g.config.auto === 'Singles')
          for (const j of peers[i]) if (single(candidates(g.grid, j))) fill.add(j)
        for (const j of fill) put(g, j, g.solution[j], 3)
      }
    }
  }
  if (cells.some((j) => before.grid[j] !== g.grid[j] || before.notes[j] !== g.notes[j])) {
    g.undo.push(before)
    if (g.undo.length > 150) g.undo.shift()
    g.redo = []
  }
  return ''
}
