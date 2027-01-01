import { describe, expect, it } from 'vitest';
import { assessCompletion } from './sudoku-completion';
import {
  SudokuPuzzle,
  ISudokuCell,
  CellValue,
  IPossibleValues,
} from '../../sudoku/models/sudoku-models';
import { cellValues } from '../../sudoku/models/sudoku-constants';

function emptyPossibleValues(): IPossibleValues {
  const values = {} as IPossibleValues;
  for (const v of cellValues) values[v] = null;
  return values;
}

/** A puzzle from a grid of digits (0 = empty), with every cell optionally
 *  stamped with `solutions[row][col]` (0/absent = unstamped). */
function toPuzzle(grid: number[][], solutions?: number[][]): SudokuPuzzle {
  return grid.map((row, r) =>
    row.map((d, c): ISudokuCell => ({
      value: d === 0 ? null : (String(d) as CellValue),
      possibleValues: emptyPossibleValues(),
      readonly: d !== 0,
      solution: solutions?.[r]?.[c] ? (String(solutions[r][c]) as CellValue) : undefined,
    })),
  );
}

function blankGrid(): number[][] {
  return Array.from({ length: 9 }, () => Array(9).fill(0));
}

/** A valid completed grid (the cyclic pattern) — the same fixture the validity
 *  and solver specs use. */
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

describe('assessCompletion', () => {
  it('says nothing while the board is unfinished', () => {
    // an empty board is the furthest from complete
    expect(assessCompletion(toPuzzle(blankGrid()))).toBeNull();

    // the completed grid minus one cell: a work in progress, not a verdict
    const grid = fullGrid();
    grid[4][4] = 0;
    expect(assessCompletion(toPuzzle(grid))).toBeNull();
  });

  it('says nothing for an empty puzzle', () => {
    expect(assessCompletion([])).toBeNull();
  });

  it('celebrates a full board that matches the solution everywhere', () => {
    const grid = fullGrid();
    const result = assessCompletion(toPuzzle(grid, grid));

    expect(result).not.toBeNull();
    expect(result?.status).toBe('solved');
    expect(result?.message).toBe('Well done!');
  });

  it('names the mistakes when entries differ from the solution', () => {
    // one wrong entry: r5c5 holds a 4 where the stamp says 9
    const grid = fullGrid();
    const stamped = fullGrid();
    grid[4][4] = 4;
    const result = assessCompletion(toPuzzle(grid, stamped));

    expect(result?.status).toBe('invalid');
    expect(result?.message).toBe('1 mistake.');

    // three wrong entries: the plural counts every mismatched cell
    const grid3 = fullGrid();
    const stamped3 = fullGrid();
    grid3[0][0] = 5;
    grid3[1][1] = 7;
    grid3[2][2] = 2;
    expect(assessCompletion(toPuzzle(grid3, stamped3))?.message).toBe('3 mistakes.');
  });

  it('counts a conflicting board as the mistakes it is', () => {
    // The solution is conflict-free, so a conflicting board always carries at
    // least one wrong entry — and on a stamped board the count is the stamp
    // mismatches: the cyclic grid with r5c5 changed to a 4 (its row already
    // holds one at r5c9) conflicts at four cells, but exactly one entry —
    // r5c5 — differs from the solution, and that is the count.
    const grid = fullGrid();
    const stamped = fullGrid();
    grid[4][4] = 4;
    const result = assessCompletion(toPuzzle(grid, stamped));

    expect(result?.status).toBe('invalid');
    expect(result?.message).toBe('1 mistake.');
  });

  it('celebrates a full unstamped board that conflicts with nothing', () => {
    // A legacy save the solve view could not stamp: the conflict check is the
    // whole validity gate — a full, consistent grid is a solved board.
    const result = assessCompletion(toPuzzle(fullGrid()));

    expect(result?.status).toBe('solved');
    expect(result?.message).toBe('Well done!');
  });

  it('names the mistakes on a full unstamped board with conflicts', () => {
    // No solution to compare against: the conflicting cells are the count —
    // here the cyclic grid with r5c5 changed to a 4, which repeats in its row
    // (r5c9), its column (r9c5), and its box (r6c6): four conflicting cells.
    const grid = fullGrid();
    grid[4][4] = 4;
    const result = assessCompletion(toPuzzle(grid));

    expect(result?.status).toBe('invalid');
    expect(result?.message).toBe('4 mistakes.');
  });

  it('is pure — the board comes back untouched', () => {
    const grid = fullGrid();
    grid[4][4] = 4;
    const puzzle = toPuzzle(grid, fullGrid());
    const before = JSON.stringify(puzzle);

    assessCompletion(puzzle);

    expect(JSON.stringify(puzzle)).toBe(before);
  });
});
