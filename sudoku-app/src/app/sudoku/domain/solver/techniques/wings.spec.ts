import { describe, expect, it } from 'vitest';
import { findWWing, findXYWing, findXYZWing } from './wings';
import { makeState } from '../spec-helpers';

describe('xy-wing', () => {
  it('eliminates the shared tail digit from cells seeing both pincers (positive)', () => {
    // Pivot r0c0 {1,9}; pincers r0c4 {1,2} and r4c0 {9,2} share tail 2.
    // The only cell besides the pivot that sees both pincers is r4c4 — it
    // holds 2 (as every empty cell does by default) and loses it.
    const state = makeState(
      [],
      [
        [0, [1, 9]],
        [4, [1, 2]],
        [36, [9, 2]],
      ],
    );
    const step = findXYWing(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('xy-wing');
    expect(step!.eliminations).toEqual([{ index: 40, digits: [2] }]);
  });

  it('returns null when the pincers have different tail digits (negative)', () => {
    // Pincers r0c4 {1,2} and r4c0 {9,3}: no shared tail, no xy-wing.
    const state = makeState(
      [],
      [
        [0, [1, 9]],
        [4, [1, 2]],
        [36, [9, 3]],
      ],
    );
    expect(findXYWing(state)).toBeNull();
  });
});

describe('xyz-wing', () => {
  it('eliminates the shared tail from cells seeing pivot and both pincers (positive)', () => {
    // Pivot r1c1 {1,2,9}; pincer r1c2 {1,9} and pincer r2c1 {2,9} both share
    // the pivot's 9. The only cell besides the wing cells that still holds 9
    // is r2c2 — every other box-0 cell was cleared of 9.
    const state = makeState(
      [],
      [
        [0, [5, 6]],
        [1, [5, 6]],
        [2, [5, 6]],
        [9, [5, 6]],
        [10, [1, 2, 9]],
        [11, [1, 9]],
        [18, [5, 6]],
        [19, [2, 9]],
        [20, [5, 9]],
      ],
    );
    const step = findXYZWing(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('xyz-wing');
    expect(step!.eliminations).toEqual([{ index: 20, digits: [9] }]);
  });

  it('returns null when no cell sees all three wing cells (negative)', () => {
    // Same wing shape, but every other box-0 cell is cleared of 9 — an
    // elimination-free wing proves nothing, so the finder reports nothing.
    const state = makeState(
      [],
      [
        [0, [1, 2, 3, 4, 5, 6, 7, 8]],
        [1, [1, 2, 3, 4, 5, 6, 7, 8]],
        [2, [1, 2, 3, 4, 5, 6, 7, 8]],
        [9, [1, 2, 3, 4, 5, 6, 7, 8]],
        [10, [1, 2, 9]],
        [11, [1, 9]],
        [18, [1, 2, 3, 4, 5, 6, 7, 8]],
        [19, [2, 9]],
        [20, [1, 2, 3, 4, 5, 6, 7, 8]],
      ],
    );
    expect(findXYZWing(state)).toBeNull();
  });
});

describe('w-wing', () => {
  // Digits without 3, for every cell that is not part of the pattern — keeps
  // the strong links on 3 exactly two cells wide in their units.
  const noThree = [1, 2, 4, 5, 6, 8, 9];

  function wWingState(linkB: number): ReturnType<typeof makeState> {
    const overrides: Array<[number, number[]]> = [
      [1, [3, 7]], // wing 1, r0c1
      [4, [3, 5]], // target, r0c4 — sees both wings (row 0, box 1)
      [12, [3, 7]], // wing 2, r1c3
      [28, [3, 1]], // strong-link cell for wing 1 (column 1)
      [linkB, [3, 2]], // strong-link cell for wing 2 (column 3)
    ];
    for (let i = 0; i < 81; i++) {
      if (![1, 4, 12, 28, linkB].includes(i)) overrides.push([i, noThree]);
    }
    return makeState([], overrides);
  }

  it('eliminates across a strong-link connection (positive)', () => {
    // Link cells r3c1 and r3c3 see each other along row 3 — connected, so 3
    // leaves r0c4, the only cell that sees both wings and still holds 3.
    const step = findWWing(wWingState(30));
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('w-wing');
    expect(step!.eliminations).toEqual([{ index: 4, digits: [3] }]);
  });

  it('returns null when the strong links do not connect (negative)', () => {
    // Moving wing 2's link cell to r7c3 breaks the connection: r7c3 sees
    // neither r3c1 nor any cell that bridges the wings.
    expect(findWWing(wWingState(66))).toBeNull();
  });
});
