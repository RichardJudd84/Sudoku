import { describe, expect, it } from 'vitest';
import {
  ALL_DIGITS,
  applyStep,
  bitOf,
  candidatesFromGrid,
  combinations,
  createSolveState,
  createStateFromGrid,
  digitsOf,
  idxOf,
  isEmptyState,
  isSolved,
  maskOf,
  PEERS,
  popcount,
  sees,
  SolveState,
  UNITS,
} from './board';
import { ISudokuCell, SudokuPuzzle } from '../../models/sudoku-models';
import { cellValues } from '../../models/sudoku-constants';

/** A puzzle cell with the given placed value (pencil marks always empty). */
function cell(value: number | null): ISudokuCell {
  const possibleValues = {} as Record<string, boolean>;
  for (const v of cellValues) possibleValues[v] = false;
  return {
    value: value === null ? null : (String(value) as ISudokuCell['value']),
    possibleValues: possibleValues as ISudokuCell['possibleValues'],
    readonly: value !== null,
  };
}

/** A 9×9 puzzle from a raw grid (0 = empty). */
function puzzle(grid: number[][]): SudokuPuzzle {
  return grid.map((row) => row.map((d) => cell(d === 0 ? null : d)));
}

describe('board: bitmask helpers', () => {
  it('maps digits to bits and back', () => {
    expect(bitOf(1)).toBe(0b1);
    expect(bitOf(9)).toBe(0b100000000);
    expect(popcount(0)).toBe(0);
    expect(popcount(ALL_DIGITS)).toBe(9);
    expect(popcount(0b101)).toBe(2);
    expect(digitsOf(maskOf([3, 1, 9]))).toEqual([1, 3, 9]);
    expect(maskOf(digitsOf(0b101))).toBe(0b101);
    expect(maskOf([])).toBe(0);
  });
});

describe('board: index helpers and peers', () => {
  it('computes row, column, and box of an index', () => {
    expect(idxOf(4, 7)).toBe(43);
    expect((43 / 9) | 0).toBe(4); // row of index 43
    expect(43 % 9).toBe(7); // column of index 43
    // Box of r4c7 is box 5 (middle-right).
    expect(((4 / 3) | 0) * 3 + ((7 / 3) | 0)).toBe(5);
  });

  it('gives every cell exactly 20 peers', () => {
    for (let i = 0; i < 81; i++) {
      expect(PEERS[i].length, `peers of ${i}`).toBe(20);
      expect(new Set(PEERS[i]).size, `unique peers of ${i}`).toBe(20);
      expect(PEERS[i]).not.toContain(i);
    }
  });

  it('sees() agrees with shared units and excludes non-sharing pairs', () => {
    expect(sees(0, 8)).toBe(true); // same row
    expect(sees(0, 27)).toBe(true); // same column
    expect(sees(0, 10)).toBe(true); // same box
    expect(sees(0, 40)).toBe(false); // r0c0 vs r4c4 — shares nothing
    expect(sees(0, 4)).toBe(true); // same row
    expect(sees(0, 36)).toBe(true); // same column (r0c0 vs r4c0)
    expect(sees(10, 20)).toBe(true); // same box (r1c1 vs r2c2)
  });

  it('has 27 units, each cell in exactly three of them', () => {
    expect(UNITS.length).toBe(27);
    for (let i = 0; i < 81; i++) {
      const count = UNITS.filter((unit) => unit.includes(i)).length;
      expect(count, `units containing ${i}`).toBe(3);
    }
  });
});

describe('board: candidatesFromGrid', () => {
  it('fills an empty grid with every digit as a candidate', () => {
    const candidates = candidatesFromGrid(new Array(81).fill(0));
    expect(candidates.every((mask) => mask === ALL_DIGITS)).toBe(true);
  });

  it('removes placed digits from peers and zeroes filled cells', () => {
    const grid = new Array(81).fill(0);
    grid[idxOf(0, 0)] = 5;
    grid[idxOf(0, 4)] = 7;
    const candidates = candidatesFromGrid(grid);
    expect(candidates[idxOf(0, 0)]).toBe(0);
    // Same row as the 5 and the 7: both digits gone.
    expect(candidates[idxOf(0, 1)] & bitOf(5)).toBe(0);
    expect(candidates[idxOf(0, 1)] & bitOf(7)).toBe(0);
    // Same box as the 5: digit 5 gone.
    expect(candidates[idxOf(2, 2)] & bitOf(5)).toBe(0);
    // Neither a peer of the 5 (row 0, col 0, box 0) nor of the 7 (row 0,
    // col 4, box 1) — r4c7 is row 4, col 7, box 5: every digit remains.
    expect(candidates[idxOf(4, 7)]).toBe(ALL_DIGITS);
  });
});

describe('board: createSolveState', () => {
  it('reads placed values from the app puzzle model and ignores marks', () => {
    const grid: number[][] = Array.from({ length: 9 }, () => new Array(9).fill(0));
    grid[0][0] = 5;
    grid[8][8] = 2;
    const state = createSolveState(puzzle(grid));
    expect(state.grid[idxOf(0, 0)]).toBe(5);
    expect(state.grid[idxOf(8, 8)]).toBe(2);
    expect(state.candidates[idxOf(0, 0)]).toBe(0);
    // A peer of the 5 has no 5; a cell that peers neither clue keeps every digit.
    expect(state.candidates[idxOf(0, 1)] & bitOf(5)).toBe(0);
    expect(state.candidates[idxOf(4, 4)]).toBe(ALL_DIGITS);
  });
});

describe('board: applyStep', () => {
  const state: SolveState = (() => {
    const grid = new Array(81).fill(0);
    grid[idxOf(0, 0)] = 5;
    return createStateFromGrid(grid);
  })();

  it('places a digit, clears its mask, and strips it from peers', () => {
    const next = applyStep(state, {
      strategyId: 't',
      placements: [{ index: idxOf(0, 1), digit: 3 }],
    });
    expect(next).not.toBeNull();
    expect(next!.grid[idxOf(0, 1)]).toBe(3);
    expect(next!.candidates[idxOf(0, 1)]).toBe(0);
    expect(next!.candidates[idxOf(2, 2)] & bitOf(3)).toBe(0); // box peer
    expect(next!.candidates[idxOf(0, 4)] & bitOf(3)).toBe(0); // row peer
    expect(next!.candidates[idxOf(8, 1)] & bitOf(3)).toBe(0); // column peer
    expect(next!.candidates[idxOf(4, 5)] & bitOf(3)).toBe(bitOf(3)); // no peer: untouched
    // The input state is not mutated.
    expect(state.grid[idxOf(0, 1)]).toBe(0);
    expect(state.candidates[idxOf(4, 4)]).toBe(ALL_DIGITS);
  });

  it('rejects illegal steps with null', () => {
    // Placement on a filled cell.
    expect(
      applyStep(state, { strategyId: 't', placements: [{ index: idxOf(0, 0), digit: 3 }] }),
    ).toBeNull();
    // Placement of a digit that is not a candidate (5 is placed at r0c0).
    expect(
      applyStep(state, {
        strategyId: 't',
        placements: [{ index: idxOf(0, 1), digit: 5 }],
      }),
    ).toBeNull();
    // Elimination on a filled cell.
    expect(
      applyStep(state, {
        strategyId: 't',
        eliminations: [{ index: idxOf(0, 0), digits: [3] }],
      }),
    ).toBeNull();
    // Eliminating the last candidate of an empty cell.
    expect(
      applyStep(state, {
        strategyId: 't',
        eliminations: [{ index: idxOf(0, 1), digits: [1, 2, 3, 4, 5, 6, 7, 8, 9] }],
      }),
    ).toBeNull();
  });

  it('treats eliminating a non-candidate as a no-op, not an error', () => {
    // 5 is not a candidate of r0c1 (5 is placed at r0c0); nothing changes, but
    // the step is legal.
    const next = applyStep(state, {
      strategyId: 't',
      eliminations: [{ index: idxOf(0, 1), digits: [5] }],
    });
    expect(next).not.toBeNull();
    expect(next!.candidates[idxOf(0, 1)]).toBe(state.candidates[idxOf(0, 1)]);
  });
});

describe('board: solved / empty predicates', () => {
  it('detects solved and empty boards', () => {
    const empty = createStateFromGrid(new Array(81).fill(0));
    expect(isEmptyState(empty)).toBe(true);
    expect(isSolved(empty)).toBe(false);

    // A valid completed grid: each row cycles the previous by 3.
    const solvedGrid: number[] = [];
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        solvedGrid.push(((3 * r + ((r / 3) | 0) + c) % 9) + 1);
      }
    }
    const solved = createStateFromGrid(solvedGrid);
    expect(isSolved(solved)).toBe(true);
    expect(isEmptyState(solved)).toBe(false);
  });
});

describe('board: combinations', () => {
  it('lists size-k subsets in ascending lexicographic order', () => {
    expect(combinations(4, 2)).toEqual([
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3],
    ]);
    expect(combinations(3, 3)).toEqual([[0, 1, 2]]);
    expect(combinations(2, 3)).toEqual([]);
  });

  it('covers all n items, not just the low bits (n >= 31 regression)', () => {
    // A bitmask scan (`1 << n`) would silently truncate at 31 bits: JS shifts
    // are modulo 32, so `1 << 81` is `1 << 17` and cells 17..80 never appear.
    expect(combinations(81, 2)).toHaveLength((81 * 80) / 2);
    expect(combinations(81, 2)[0]).toEqual([0, 1]);
    expect(combinations(81, 2).at(-1)).toEqual([79, 80]);
    expect(combinations(81, 3)).toHaveLength((81 * 80 * 79) / 6);
    expect(combinations(81, 3).at(-1)).toEqual([78, 79, 80]);
  });
});
