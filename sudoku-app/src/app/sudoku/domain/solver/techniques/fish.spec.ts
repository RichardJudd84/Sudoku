import { describe, expect, it } from 'vitest';
import { findFinnedXWing, findFish, findSashimiXWing } from './fish';
import { makeState } from '../spec-helpers';

/** Row `r` with every cell's candidates restricted to `digits`. */
function rowRestriction(r: number, digits: number[]): Array<[number, number[]]> {
  return Array.from({ length: 9 }, (_, c): [number, number[]] => [r * 9 + c, digits]);
}

describe('clean fish (x-wing / swordfish / jellyfish)', () => {
  it('finds an x-wing and riddles the cover columns (positive, k=2)', () => {
    // Digit 7: rows 0 and 4 hold it only in columns 1 and 5. The row
    // restrictions run first; the pattern cells override them afterwards.
    const state = makeState(
      [],
      [
        ...rowRestriction(0, [1, 2, 3, 4, 6, 8, 9]),
        ...rowRestriction(4, [1, 2, 3, 4, 6, 8, 9]),
        [0 * 9 + 1, [1, 7]],
        [0 * 9 + 5, [2, 7]],
        [4 * 9 + 1, [3, 7]],
        [4 * 9 + 5, [4, 7]],
      ],
    );
    const step = findFish(state, 2, 'x-wing');
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('x-wing');
    // 7 leaves columns 1 and 5 outside the base rows: 7 rows × 2 columns.
    expect(step!.eliminations!.length).toBe(14);
    const indices = new Set(step!.eliminations!.map((e) => e.index));
    expect(indices.has(1 * 9 + 1)).toBe(true); // r1c1
    expect(indices.has(5 * 9 + 5)).toBe(true); // r5c5
    expect(indices.has(0 * 9 + 1)).toBe(false); // base row: untouched
    expect(step!.eliminations!.every((e) => e.digits.length === 1 && e.digits[0] === 7)).toBe(true);
  });

  it('rejects a near-miss x-wing with a third candidate column (negative, k=2)', () => {
    // Rows 0 and 4 would be an x-wing in columns 1 and 5 — but row 0 also holds
    // 7 at column 3, so the cover is three columns wide.
    const state = makeState(
      [],
      [
        ...rowRestriction(0, [1, 2, 3, 4, 6, 8, 9]),
        ...rowRestriction(4, [1, 2, 3, 4, 6, 8, 9]),
        [0 * 9 + 1, [1, 7]],
        [0 * 9 + 3, [3, 7]],
        [0 * 9 + 5, [2, 7]],
        [4 * 9 + 1, [3, 7]],
        [4 * 9 + 5, [4, 7]],
      ],
    );
    expect(findFish(state, 2, 'x-wing')).toBeNull();
  });

  it('finds a swordfish across three rows (positive, k=3)', () => {
    // Digit 5: rows 0, 3, 6 hold it only in columns 1, 4, 7.
    const overrides: Array<[number, number[]]> = [
      ...rowRestriction(0, [1, 2, 3, 4, 6, 7, 8, 9]),
      ...rowRestriction(3, [1, 2, 3, 4, 6, 7, 8, 9]),
      ...rowRestriction(6, [1, 2, 3, 4, 6, 7, 8, 9]),
    ];
    for (const r of [0, 3, 6]) {
      for (const c of [1, 4, 7]) overrides.push([r * 9 + c, [9, 5]]);
    }
    const step = findFish(makeState([], overrides), 3, 'swordfish');
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('swordfish');
    // 5 leaves columns 1, 4, 7 outside the base rows: 6 rows × 3 columns.
    expect(step!.eliminations!.length).toBe(18);
    const indices = new Set(step!.eliminations!.map((e) => e.index));
    expect(indices.has(1 * 9 + 1)).toBe(true);
    expect(indices.has(8 * 9 + 7)).toBe(true);
  });

  it('finds a jellyfish across four rows (positive, k=4)', () => {
    // Digit 5: rows 0, 2, 4, 6 hold it only in columns 1, 3, 5, 7.
    const overrides: Array<[number, number[]]> = [];
    for (const r of [0, 2, 4, 6]) overrides.push(...rowRestriction(r, [1, 2, 3, 4, 6, 7, 8, 9]));
    for (const r of [0, 2, 4, 6]) {
      for (const c of [1, 3, 5, 7]) overrides.push([r * 9 + c, [9, 5]]);
    }
    const step = findFish(makeState([], overrides), 4, 'jellyfish');
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('jellyfish');
    // 5 leaves columns 1, 3, 5, 7 outside the base rows: 5 rows × 4 columns.
    expect(step!.eliminations!.length).toBe(20);
  });
});

describe('finned x-wing', () => {
  it('eliminates cells covered by both fin branches (positive)', () => {
    // Digit 5. Bottom row 4: clean pair in columns 1 and 5. Top row 0: columns
    // 1 and 5 plus a fin at column 2, sharing box 0 with r0c1. Cells in the
    // cover columns that see the fin (r1c1, r2c1 via box 0) lose 5.
    const state = makeState(
      [],
      [
        ...rowRestriction(0, [1, 2, 3, 4, 6, 7, 8, 9]),
        ...rowRestriction(4, [1, 2, 3, 4, 6, 7, 8, 9]),
        [0 * 9 + 1, [9, 5]],
        [0 * 9 + 2, [9, 5]],
        [0 * 9 + 5, [9, 5]],
        [4 * 9 + 1, [9, 5]],
        [4 * 9 + 5, [9, 5]],
      ],
    );
    const step = findFinnedXWing(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('finned-x-wing');
    expect(step!.eliminations).toEqual([
      { index: 1 * 9 + 1, digits: [5] },
      { index: 2 * 9 + 1, digits: [5] },
    ]);
  });

  it('skips a fin that shares no box with the cover cells (negative)', () => {
    // Same shape, but the fin sits at r0c7 (box 2) while the cover cells are in
    // boxes 0 and 1 — no shared box, no elimination.
    const state = makeState(
      [],
      [
        ...rowRestriction(0, [1, 2, 3, 4, 6, 7, 8, 9]),
        ...rowRestriction(4, [1, 2, 3, 4, 6, 7, 8, 9]),
        [0 * 9 + 1, [9, 5]],
        [0 * 9 + 7, [9, 5]],
        [0 * 9 + 5, [9, 5]],
        [4 * 9 + 1, [9, 5]],
        [4 * 9 + 5, [9, 5]],
      ],
    );
    expect(findFinnedXWing(state)).toBeNull();
  });
});

describe('sashimi x-wing', () => {
  it('eliminates around an eaten corner (positive)', () => {
    // Digit 5. Top row 0: candidates at columns 1 and 5. Bottom row 4: only
    // r4c5 (the r4c1 corner is eaten — filled with 3). Cells of column 1 that
    // see both the eaten corner and r0c1 lose 5.
    const grid: number[][] = Array.from({ length: 9 }, () => new Array(9).fill(0));
    grid[4][1] = 3; // the eaten corner
    const state = makeState(grid, [
      ...rowRestriction(0, [1, 2, 3, 4, 6, 7, 8, 9]),
      ...rowRestriction(4, [1, 2, 3, 4, 6, 7, 8, 9]),
      [0 * 9 + 1, [9, 5]],
      [0 * 9 + 5, [9, 5]],
      [4 * 9 + 5, [9, 5]],
    ]);
    const step = findSashimiXWing(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('sashimi-x-wing');
    // Column 1 below the top row, excluding the eaten corner itself.
    const indices = step!.eliminations!.map((e) => e.index).sort((a, b) => a - b);
    expect(indices).toEqual([10, 19, 28, 46, 55, 64, 73]);
  });

  it('skips the pattern when the corner is merely absent, not eaten (negative)', () => {
    // Same shape, but r4c1 is empty: an absent corner proves nothing.
    const state = makeState(
      [],
      [
        ...rowRestriction(0, [1, 2, 3, 4, 6, 7, 8, 9]),
        ...rowRestriction(4, [1, 2, 3, 4, 6, 7, 8, 9]),
        [0 * 9 + 1, [9, 5]],
        [0 * 9 + 5, [9, 5]],
        [4 * 9 + 5, [9, 5]],
      ],
    );
    expect(findSashimiXWing(state)).toBeNull();
  });
});
