import { describe, expect, it } from 'vitest';
import { makeState } from '../spec-helpers';
import { findBugPlus1, findUniqueRectangle, findUniqueRectangleVariants } from './uniqueness';

describe('unique rectangle (Type 1)', () => {
  it('removes the pair from the rectangle cell with extra candidates (positive)', () => {
    // The classic vertical UR: r0c0 (0), r0c1 (1), r3c0 (27), r3c1 (28) —
    // two rows, two columns, two boxes — all holding {1, 2}. r3c1 also holds
    // a 3, so it must be one of its extras and loses both 1 and 2.
    const state = makeState(
      [],
      [
        [0, [1, 2]],
        [1, [1, 2]],
        [27, [1, 2]],
        [28, [1, 2, 3]],
      ],
    );
    const step = findUniqueRectangle(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('unique-rectangle');
    expect(step!.eliminations).toEqual([
      { index: 28, digits: [1] },
      { index: 28, digits: [2] },
    ]);
  });

  it('returns null when all four rectangle cells hold only the pair (negative)', () => {
    // Four exact {1, 2} cells are the deadly pattern itself, not a Type 1 —
    // there is no extra-candidate cell to eliminate from.
    const state = makeState(
      [],
      [
        [0, [1, 2]],
        [1, [1, 2]],
        [27, [1, 2]],
        [28, [1, 2]],
      ],
    );
    expect(findUniqueRectangle(state)).toBeNull();
  });
});

describe('unique rectangle (Types 2-3)', () => {
  it('eliminates the shared roof extra from cells seeing both roofs (Type 2)', () => {
    // Type 2: roofs r0c0 (0) and r0c1 (1) — the box-0 half of the UR — each
    // hold {1, 2, 3}; the box-3 half r3c0 (27) and r3c1 (28) are exact {1, 2}.
    // One roof must hold the shared extra 3, so every cell seeing both roofs
    // cannot. Of those, only r1c1 (10) holds a 3 (it has {3, 6}), so only it
    // is eliminated. Everything else on the board is pinned to {4, 5} so the
    // elimination set is exactly this one cell.
    const overrides: Array<[number, number[]]> = [];
    for (let i = 0; i < 81; i++) overrides.push([i, [4, 5]]);
    overrides.push([0, [1, 2, 3]], [1, [1, 2, 3]]);
    overrides.push([27, [1, 2]], [28, [1, 2]]);
    overrides.push([10, [3, 6]]);

    const step = findUniqueRectangleVariants(makeState([], overrides));
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('unique-rectangle-variants');
    expect(step!.eliminations).toEqual([{ index: 10, digits: [3] }]);
  });

  it('returns null when the roofs have different, unconfined extras (negative)', () => {
    // Roofs r0c0 {1, 2, 3} and r0c1 {1, 2, 4}: the extras differ, so Type 2
    // does not apply, and neither extra is confined to the roofs within box 0
    // (r1c0 holds a 3, and the rest of the board is unpinned), so Type 3 does
    // not either.
    const state = makeState(
      [],
      [
        [0, [1, 2, 3]],
        [1, [1, 2, 4]],
        [9, [3]],
        [27, [1, 2]],
        [28, [1, 2]],
      ],
    );
    expect(findUniqueRectangleVariants(state)).toBeNull();
  });

  it('eliminates a roof extra confined to the roofs within their box (Type 3)', () => {
    // Same rectangle, but the roofs' extras differ (3 and 4) and the only
    // non-roof cells of box 0 (2, 9, 10, 11, 18, 19, 20) are pinned to {5, 6}.
    // Roof r0c0's extra 3 is therefore confined to the two roofs: if a cell
    // seeing both roofs held 3, neither roof could and 3 would have nowhere
    // to go in box 0. r0c5 (5) sees both roofs along row 0 and holds {3, 7},
    // so it loses the 3.
    const overrides: Array<[number, number[]]> = [];
    for (let i = 0; i < 81; i++) overrides.push([i, [4, 5]]);
    overrides.push([0, [1, 2, 3]], [1, [1, 2, 4]]);
    overrides.push([27, [1, 2]], [28, [1, 2]]);
    overrides.push([2, [5, 6]], [9, [5, 6]], [10, [5, 6]], [11, [5, 6]]);
    overrides.push([18, [5, 6]], [19, [5, 6]], [20, [5, 6]]);
    overrides.push([5, [3, 7]]);

    const step = findUniqueRectangleVariants(makeState([], overrides));
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('unique-rectangle-variants');
    expect(step!.eliminations).toEqual([{ index: 5, digits: [3] }]);
  });
});

describe('bug-plus-1', () => {
  it('places the candidate that appears three times (positive)', () => {
    // Every empty cell is bivalue except r0c8 (8) = {1, 2, 3}. Across its
    // row (cells 0-7), column (17, 26, 35, ...), and box 2 (6, 7, 8, 15-17,
    // 24-26) — each cell counted once per unit — the 1 appears three times
    // (r1c8 double-counts through column 8 and box 2, plus r2c6 in box 2),
    // while the 2 (r0c0 in the row, r1c6 in the box) and the 3 (r2c8, again
    // double-counted) appear twice each, so the 1 is the cell's digit.
    const overrides: Array<[number, number[]]> = [];
    for (let i = 0; i < 81; i++) overrides.push([i, [4, 5]]);
    overrides.push([8, [1, 2, 3]]);
    overrides.push([0, [2, 4]], [15, [2, 5]]);
    overrides.push([17, [1, 4]], [24, [1, 5]]);
    overrides.push([26, [3, 5]]);

    const step = findBugPlus1(makeState([], overrides));
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('bug-plus-1');
    expect(step!.placements).toEqual([{ index: 8, digit: 1 }]);
  });

  it('returns null when the trivalued counts do not split 3/2/2 (negative)', () => {
    // Same board, but r2c6 (24) loses its 1 — then the 1 appears only twice
    // (like the 2 and the 3) and no candidate stands out, so nothing is
    // placed.
    const overrides: Array<[number, number[]]> = [];
    for (let i = 0; i < 81; i++) overrides.push([i, [4, 5]]);
    overrides.push([8, [1, 2, 3]]);
    overrides.push([0, [2, 4]], [15, [2, 5]]);
    overrides.push([17, [1, 4]], [24, [4, 6]]);
    overrides.push([26, [3, 5]]);

    expect(findBugPlus1(makeState([], overrides))).toBeNull();
  });

  it('returns null when two cells are trivalued (negative)', () => {
    // A second trivalued cell (r1c1) breaks the BUG+1 shape entirely.
    const overrides: Array<[number, number[]]> = [];
    for (let i = 0; i < 81; i++) overrides.push([i, [4, 5]]);
    overrides.push([8, [1, 2, 3]], [10, [1, 2, 3]]);

    expect(findBugPlus1(makeState([], overrides))).toBeNull();
  });
});
