import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pet } from '../sudoku/pets.js'

const games = {
  sudoku: readFileSync('sudoku/dist/index.html', 'utf8'),
  rush: readFileSync('dist/index.html', 'utf8'),
  hockey: readFileSync('hockey/dist/index.html', 'utf8'),
}
const base64 = (path) => readFileSync(path).toString('base64')
const html = readFileSync('arcade/index.html', 'utf8')
  .replace(
    'FONT_DATA',
    base64('node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2'),
  )
  .replace('PETS', pet(false) + pet(true))
  .replace('COVER_DATA', base64('src/cover.webp'))
  .replace('GAME_DATA', () => JSON.stringify(games).replaceAll('<', '\\u003c'))

mkdirSync('docs', { recursive: true })
writeFileSync('docs/index.html', html)
