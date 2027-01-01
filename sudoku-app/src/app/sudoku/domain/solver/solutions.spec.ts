import { describe, expect, it } from 'vitest';
import { countSolutions, findUniqueSolution } from './solutions';
import { SudokuPuzzle, ISudokuCell, CellValue, IPossibleValues } from '../../models/sudoku-models';
import { cellValues } from '../../models/sudoku-constants';

function emptyPossibleValues(): IPossibleValues {
  const values = {} as IPossibleValues;
  for (const v of cellValues) values[v] = null;
  return values;
}

function toPuzzle(grid: number[][]): SudokuPuzzle {
  return grid.map((row) =>
    row.map((d): ISudokuCell => ({
      value: d === 0 ? null : (String(d) as CellValue),
      possibleValues: emptyPossibleValues(),
      readonly: d !== 0,
    })),
  );
}

function blankGrid(): number[][] {
  return Array.from({ length: 9 }, () => Array(9).fill(0));
}

/** A valid completed grid (the cyclic pattern), for the "nothing to solve"
 *  case — the same fixture the driver spec uses. */
function fullGrid(): number[][] {
  const grid: number[][] = [];
  for (let r = 0; r < 9; r++) {
    const row: number[] = [];
    for (let c = 0; c < 9; c++) {
      row.push(((3 * (r % 3) + Math.floor(r / 3) + c) % 9) + 1);
    }
    grid.push(row);
  }
  return grid;
}

/** Sample-1's ground-truth grid (the acceptance photo the other specs pin
 *  too): a real published puzzle, so it must have exactly one solution. */
const SAMPLE_1: number[][] = [
  [1, 8, 0, 0, 6, 2, 0, 0, 7],
  [0, 0, 2, 0, 0, 0, 0, 0, 3],
  [4, 5, 6, 0, 9, 0, 8, 0, 0],
  [0, 7, 0, 6, 0, 0, 1, 0, 8],
  [5, 0, 1, 0, 4, 0, 0, 0, 0],
  [0, 0, 0, 3, 0, 0, 5, 0, 0],
  [8, 0, 0, 0, 3, 0, 0, 0, 4],
  [2, 0, 0, 0, 0, 4, 0, 0, 5],
  [0, 3, 0, 0, 0, 7, 6, 0, 0],
];

/** 18 clues with more than one solution: row 0 and a three-step cyclic shift
 *  of it in row 3 are fully filled (consistent — the shift keeps every column
 *  distinct), and the rest is empty. In any completion, rows 1 and 2 differ
 *  somewhere (a column cannot hold the same digit twice), and exchanging them
 *  keeps every row, column, and box valid — so there are always at least two
 *  solutions. */
const AMBIGUOUS: number[][] = [
  [1, 2, 3, 4, 5, 6, 7, 8, 9],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [4, 5, 6, 7, 8, 9, 1, 2, 3],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
];

/** 17 clues with no solution — consistent (no digit repeats in a row, column,
 *  or box) yet unsolvable: row 0 holds 1–8 but leaves (0,3) empty, while
 *  (1,4) and (3,3) each hold a 9. The empty cell's row covers 1–8, its column
 *  covers 9, so all nine digits are spoken for and nothing can ever go in
 *  (0,3). The seven extra clues in the bottom-right box only bring the count
 *  to the 17-clue minimum for a unique puzzle; they cannot rescue (0,3). */
const NO_SOLUTION: number[][] = [
  [1, 2, 3, 0, 4, 5, 6, 7, 8],
  [0, 0, 0, 0, 9, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 9, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 1, 2, 3],
  [0, 0, 0, 0, 0, 0, 4, 5, 6],
  [0, 0, 0, 0, 0, 0, 7, 0, 0],
];

describe('countSolutions', () => {
  it('stops at two for the blank board — every completion is a solution', () => {
    // the early exit at the limit: 9! completions exist, the counter never
    // enumerates past the second
    expect(countSolutions(toPuzzle(blankGrid()))).toBe(2);
  });

  it('caps the count at the limit', () => {
    // the blank board has 9! completions; the counter stops at whatever the
    // caller asked for, and no more
    const puzzle = toPuzzle(blankGrid());
    expect(countSolutions(puzzle)).toBe(2); // default limit
    expect(countSolutions(puzzle, 5)).toBe(5); // a higher limit counts further
  });

  it('counts a completed grid as exactly one solution', () => {
    // the grid is its own only completion — and a correct seeding path: a
    // conflicting given set would have come back 0 instead
    expect(countSolutions(toPuzzle(fullGrid()))).toBe(1);
  });

  it('counts the acceptance puzzle as having exactly one solution', () => {
    // sample-1 is a real published puzzle: unique, like all six acceptance
    // grids the scanner samples spec pins
    expect(countSolutions(toPuzzle(SAMPLE_1))).toBe(1);
  });

  it('counts a genuinely ambiguous board as more than one', () => {
    expect(countSolutions(toPuzzle(AMBIGUOUS))).toBe(2);
  });

  it('counts a consistent-but-unsolvable board as zero', () => {
    // no repeated digit anywhere, yet (0,3) can never be filled — the
    // dead-end scan catches it on the first node
    expect(countSolutions(toPuzzle(NO_SOLUTION))).toBe(0);
  });

  it('counts contradictory givens as zero without searching', () => {
    // two 5s side by side in row 0: the seeding pass spots the repeat
    const grid = blankGrid();
    grid[0][0] = 5;
    grid[0][1] = 5;
    expect(countSolutions(toPuzzle(grid))).toBe(0);
  });

  it('never mutates the puzzle it counts', () => {
    const puzzle = toPuzzle(SAMPLE_1);
    const before = JSON.stringify(puzzle);
    countSolutions(puzzle);
    expect(JSON.stringify(puzzle)).toBe(before);
  });
});

describe('findUniqueSolution', () => {
  it('derives the unique completion of a unique puzzle', () => {
    // sample-1: a real published puzzle, unique like all six acceptance grids
    const solution = findUniqueSolution(toPuzzle(SAMPLE_1));
    expect(solution).not.toBeNull();
    // every row of the derived solution is a valid completion: distinct
    // digits 1..9, and consistent with every given
    for (let row = 0; row < 9; row++) {
      expect([...solution![row]].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      for (let col = 0; col < 9; col++) {
        const given = SAMPLE_1[row][col];
        if (given !== 0) {
          expect(solution![row][col]).toBe(given);
        }
      }
    }
    // and the derived grid completes the puzzle on its own: seeding it back
    // in, the counter says exactly one (it is itself)
    expect(countSolutions(toPuzzle(solution!))).toBe(1);
  });

  it('returns the stored solution grid for a completed puzzle', () => {
    const solution = findUniqueSolution(toPuzzle(fullGrid()));
    expect(solution).toEqual(fullGrid());
  });

  it('returns null for an ambiguous board', () => {
    // more than one completion: there is no single solution worth storing
    expect(findUniqueSolution(toPuzzle(AMBIGUOUS))).toBeNull();
  });

  it('returns null for an unsolvable board', () => {
    expect(findUniqueSolution(toPuzzle(NO_SOLUTION))).toBeNull();
  });

  it('returns null for contradictory givens', () => {
    const grid = blankGrid();
    grid[0][0] = 5;
    grid[0][1] = 5;
    expect(findUniqueSolution(toPuzzle(grid))).toBeNull();
  });

  it('never mutates the puzzle it searches', () => {
    const puzzle = toPuzzle(SAMPLE_1);
    const before = JSON.stringify(puzzle);
    findUniqueSolution(puzzle);
    expect(JSON.stringify(puzzle)).toBe(before);
  });
});
