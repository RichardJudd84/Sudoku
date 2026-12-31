import { describe, expect, it } from 'vitest';
import { rateTier } from './sudoku-difficulty';
import { solve } from '../../sudoku/domain/solver/solve';
import {
  SudokuPuzzle,
  ISudokuCell,
  CellValue,
  IPossibleValues,
} from '../../sudoku/models/sudoku-models';
import { cellValues } from '../../sudoku/models/sudoku-constants';

/**
 * `rateTier` is the bridge the views use: the technique-set driver's trace →
 * the qualitative tier from `strategies.json`. The pinned acceptance ratings
 * (solve.spec.ts) land in three different bands, so the mapping is exercised
 * across the scale; the edge cases are the honesty contract — a puzzle the
 * technique set cannot finish rates `'Beyond Expert'` (harder than anything
 * the guide teaches, which is a fact about the rating, not a defect), while a
 * board with no work to do shows nothing.
 */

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

// Rated 4.0 by the acceptance contract (solve.spec.ts): the Advanced band.
const SAMPLE_5: number[][] = [
  [0, 0, 9, 0, 2, 0, 0, 6, 0],
  [4, 0, 0, 0, 7, 0, 8, 0, 0],
  [0, 6, 0, 0, 0, 0, 7, 0, 5],
  [3, 0, 0, 0, 0, 8, 0, 0, 0],
  [0, 0, 0, 2, 0, 1, 0, 0, 0],
  [0, 0, 0, 5, 0, 0, 0, 0, 1],
  [7, 0, 3, 0, 0, 0, 0, 8, 0],
  [0, 0, 4, 0, 5, 0, 0, 0, 9],
  [0, 8, 0, 0, 9, 0, 2, 0, 0],
];

// Rated 7.4: the Expert band (the hardest acceptance photo — nishio, uniqueness, ALS-XZ).
const SAMPLE_4: number[][] = [
  [7, 1, 0, 4, 0, 0, 0, 0, 0],
  [0, 4, 0, 6, 0, 0, 0, 1, 5],
  [0, 0, 3, 0, 5, 0, 8, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 8, 0],
  [0, 0, 7, 0, 0, 0, 0, 0, 0],
  [0, 6, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 9, 0, 3, 0, 7, 0, 0],
  [1, 7, 0, 0, 0, 8, 0, 2, 0],
  [0, 0, 0, 0, 0, 2, 0, 6, 4],
];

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

describe('rateTier', () => {
  it("maps the solve trace's hardest technique to its tier", () => {
    // the pinned acceptance ratings (1.5 / 4.0 / 7.4) land in three bands
    expect(rateTier(toPuzzle(SAMPLE_1))).toBe('Novice');
    expect(rateTier(toPuzzle(SAMPLE_5))).toBe('Advanced');
    expect(rateTier(toPuzzle(SAMPLE_4))).toBe('Expert');
  });

  it("rates a board the technique set cannot finish 'Beyond Expert'", () => {
    // the technique set exhausted without solving: the puzzle is harder than
    // anything the strategies guide teaches, so it rates above Expert — the
    // blank board is the simplest stuck board (validity gating, with its
    // 17-clue minimum and solution count, is assessPuzzle's job, not this)
    const blank = toPuzzle(Array.from({ length: 9 }, () => Array(9).fill(0)));
    expect(rateTier(blank)).toBe('Beyond Expert');
  });

  it('returns null for an already-solved board (no work to rate)', () => {
    // the driver solves it with an empty trace; rating 0 falls in no band
    const solution = solve(toPuzzle(SAMPLE_1)).grid;
    const solvedGrid: number[][] = [];
    for (let r = 0; r < 9; r++) {
      solvedGrid.push(Array.from({ length: 9 }, (_, c) => solution[r * 9 + c]));
    }
    expect(rateTier(toPuzzle(solvedGrid))).toBeNull();
  });
});
