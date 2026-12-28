import { describe, expect, it } from 'vitest';
import { makeState } from '../spec-helpers';
import { findNishio } from './nishio';

describe('nishio', () => {
  it('removes a candidate whose trial contradicts under singles-only propagation (positive)', () => {
    // A = r0c0 {1,2}, B = r0c1 {1,3}, C = r0c2 {2,3}, E = r1c2 {2,3} —
    // everything else keeps its natural candidates, so no other cell can
    // become a single during a trial. Trial 1 at A: B loses 1 (row 0) and
    // becomes 3; C loses 3 (row 0) and becomes 2; E then loses 2 (column 2,
    // C) AND 3 (box 0, B) — an empty cell with no candidates is the
    // contradiction, so 1 is false at A and is removed from it.
    const state = makeState(
      [],
      [
        [0, [1, 2]],
        [1, [1, 3]],
        [2, [2, 3]],
        [11, [2, 3]],
      ],
    );
    const step = findNishio(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('nishio');
    expect(step!.eliminations).toEqual([{ index: 0, digits: [1] }]);
  });

  it('returns null when every trial stalemates (negative)', () => {
    // Two bivalue cells {1,2} at opposite corners (r0c0 and r8c8) that see
    // no common unit: a trial of 1 at one corner forces nothing elsewhere
    // (the other corner is untouched, and every natural cell keeps eight
    // candidates), and propagation stalemates without a contradiction — a
    // stalemate proves nothing, so the assumption is abandoned and nothing
    // is eliminated.
    const state = makeState(
      [],
      [
        [0, [1, 2]],
        [80, [1, 2]],
      ],
    );
    expect(findNishio(state)).toBeNull();
  });
});
