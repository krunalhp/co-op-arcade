// Blocks are indexed from their north-west intersection, including negative tiles.
export const hasAlley = (column, row) => ((column + row) & 3) === 2
