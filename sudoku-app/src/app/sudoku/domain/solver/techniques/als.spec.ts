import { describe, expect, it } from 'vitest';
import { makeState } from '../spec-helpers';
import { findAlsXz } from './als';

/**
 * ALS fixtures share a base: every non-pattern cell gets `{4,5,6,7,8,9}` —
 * no 1, 2, or 3, and more than four candidates, so it stays out of the
 * almost-locked-set pool (which only considers cells with at most four
 * candidates). The pattern cells are then the only sparse cells, and the
 * digits 1–3 appear nowhere but inside the sets and the intended target, so
 * the elimination sets stay exactly what the fixtures intend: a strike digit
 * with only a handful of candidate cells can't leak into unrelated cells.
 */
function alsBase(pattern: Array<[number, number[]]>): ReturnType<typeof makeState> {
  const overrides: Array<[number, number[]]> = [];
  for (let i = 0; i < 81; i++) overrides.push([i, [4, 5, 6, 7, 8, 9]]);
  overrides.push(...pattern);
  return makeState([], overrides);
}

describe('als-xz', () => {
  it('eliminates the strike digit from a cell seeing all its candidates in both sets (positive)', () => {
    // A = {r0c0 (0) = {1,2}, r0c1 (1) = {1,3}} and B = {r4c0 (36) = {2,3},
    // r0c4 (4) = {2,4}} are disjoint ALSs (two cells, three candidates each)
    // sharing X = 2, restricted: A's only 2-cell (r0c0) sees both of B's
    // 2-cells (r4c0 down column 0, r0c4 along row 0). The strike digit is
    // Z = 3, held by r0c1 and r4c0.
    //
    // If r4c1 (37) held 3, it would see both Z cells, so A could not hold 3
    // (r0c1 = 1, forcing r0c0 = 2) and B could not hold 3 either (r4c0 = 2):
    // two 2s in column 0. So 3 leaves r4c1 — the only cell outside the sets
    // that holds 3 and sees both Z cells.
    const state = alsBase([
      [0, [1, 2]],
      [1, [1, 3]],
      [36, [2, 3]],
      [4, [2, 4]],
      [37, [3, 5]],
    ]);
    const step = findAlsXz(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('als-xz');
    expect(step!.eliminations).toEqual([{ index: 37, digits: [3] }]);
  });

  it('returns null when the shared digit is not restricted (negative)', () => {
    // B's second cell moves to r4c4 (40): B = {r4c0 (36) = {2,3}, r4c4 (40) =
    // {2,4}}. A's only 2-cell (r0c0) no longer sees it (row 0 vs row 4,
    // column 0 vs column 4, box 0 vs box 4), so X = 2 is not restricted —
    // and X = 3 fails the same test (r0c1 does not see r4c0). The remaining
    // ALS pairs on this board share 1 or 2, but the base holds neither (nor
    // 3), so every strike digit has no cell left to eliminate it from: no
    // pair fires and nothing is removed.
    const state = alsBase([
      [0, [1, 2]],
      [1, [1, 3]],
      [36, [2, 3]],
      [40, [2, 4]],
    ]);
    expect(findAlsXz(state)).toBeNull();
  });
});
