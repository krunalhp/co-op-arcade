import test from 'node:test'
import assert from 'node:assert/strict'
import { solve, generate, createGame, edit, history, levels, mask, suggest } from '../sudoku/puzzle.js'
import { Pads } from '../sudoku/input.js'
import { defaults } from '../sudoku/setup.js'

const puzzle = Array.from(
  '530070000600195000098000060800060003400803001700020006060000280000419005000080079',
  Number,
)
const solution = Array.from(
  '534678912672195348198342567859761423426853791713924856961537284287419635345286179',
  Number,
)
function game(clues = puzzle) {
  return createGame({ ...defaults }, { clues, solution })
}

test('import accepts unique puzzles only, and all difficulty levels generate valid daily games', () => {
  assert.deepEqual(solve(puzzle), solution)
  assert.equal(solve(Array(81).fill(0)), null)
  assert.equal(solve([5, 5, ...puzzle.slice(2)]), null)
  for (const level of Object.keys(levels)) {
    const generated = generate(level, 20261213)
    assert.deepEqual(solve(generated.clues), generated.solution)
    assert.deepEqual(generate(level, 20261213), generated)
    assert.notDeepEqual(generate(level, 20261214).clues, generated.clues)
  }
})

test('shared notes are cleaned across row, column and box and restored with the entry', () => {
  const g = game()
  g.players[0].i = 2
  for (const j of [3, 11, 56, 78]) {
    g.players[1].i = j
    edit(g, 1, 'note', 4)
  }
  edit(g, 0, 'place', 4)
  assert.deepEqual(
    [3, 11, 56, 78].map((j) => g.notes[j]),
    [0, 0, 0, mask(4)],
  )
  history(g, 'undo')
  assert.equal(g.grid[2], 0)
  assert.equal(g.notes[11], mask(4))
  history(g, 'redo')
  assert.equal(g.grid[2], 4)
  assert.equal(g.notes[11], 0)
  g.players[1].i = 2
  assert.ok(edit(g, 1, 'place', 1))
  assert.equal(g.grid[2], 4)
  g.players[1].i = 0
  edit(g, 1, 'erase')
  assert.equal(g.grid[0], 5)
})

test('a last-cell fill is atomic with the correct move and never cascades', () => {
  const clues = solution.slice()
  for (const j of [0, 8, 44, 43, 10, 27, 33]) clues[j] = 0
  const g = game(clues)
  g.players[0].i = 0
  edit(g, 0, 'place', 9)
  assert.equal(g.grid[8], 0)
  assert.equal(suggest(g, 8).i, 0)
  edit(g, 0, 'place', 5)
  assert.equal(g.grid[8], 2)
  assert.equal(g.grid[44], 0)
  history(g, 'undo')
  assert.equal(g.grid[8], 0)
  assert.equal(g.grid[0], 9)
  g.config.auto = 'Off'
  edit(g, 0, 'place', 5)
  assert.equal(g.grid[8], 0)
  assert.equal(history(g, 'redo'), false)
})

test('candidates and logical hints agree on the center single', () => {
  const g = game()
  edit(g, 1, 'candidates')
  assert.equal(g.notes[40], mask(5))
  assert.equal(g.notes[2], mask(1) | mask(2) | mask(4))
  assert.equal(suggest(g, 40).i, 40)
  assert.equal(g.grid[40], 0)
})

test('two pads share a frame, independent hold repeats, and reconnect without role changes', () => {
  const pads = new Pads(),
    make = (index) => ({
      index,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ value: 0 })),
    })
  const a = make(0),
    b = make(1),
    events = []
  function poll(time, devices = [a, b]) {
    pads.poll(devices, time, 130, (...action) => events.push(action))
    return events.splice(0)
  }
  a.buttons[0].value = 1
  assert.deepEqual(poll(0), [
    [0, 'connect'],
    [1, 'connect'],
  ])
  a.buttons[0].value = 0
  poll(1)
  a.axes = [0, 0, 1, -1]
  b.axes = [0, 0, -1, 1]
  a.buttons[0].value = b.buttons[0].value = 1
  assert.deepEqual(poll(20), [
    [0, 'select', 3],
    [0, 'place'],
    [1, 'select', 7],
    [1, 'place'],
  ])
  b.buttons[14].value = 1
  assert.deepEqual(poll(40), [[1, 'left']])
  assert.deepEqual(poll(354), [])
  assert.deepEqual(poll(355), [[1, 'left']])
  assert.deepEqual(poll(356, [null, b]), [[0, 'disconnect']])
  assert.deepEqual(poll(357, [null, b, make(2)]), [[0, 'connect']])
  assert.deepEqual(
    pads.slots.map((s) => s.index),
    [2, 1],
  )
})
