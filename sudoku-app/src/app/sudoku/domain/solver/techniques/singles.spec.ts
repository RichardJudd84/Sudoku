import { describe, expect, it } from 'vitest';
import { findHiddenSingle, findNakedSingle } from './singles';
import { candidatesOf, makeState } from '../spec-helpers';

describe('naked-single', () => {
  it('places the only candidate of a cell (positive)', () => {
    // r0c1 is the sole cell reduced to a single candidate.
    const state = makeState([], [[1, [3]]]);
    const step = findNakedSingle(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('naked-single');
    expect(step!.placements).toEqual([{ index: 1, digit: 3 }]);
  });

  it('returns null when every empty cell keeps several candidates (negative)', () => {
    // An empty grid: every cell holds all nine digits.
    expect(findNakedSingle(makeState([]))).toBeNull();
    // Cells reduced to two candidates each: still no naked single.
    const state = makeState(
      [],
      [
        [1, [3, 4]],
        [2, [5, 6]],
      ],
    );
    expect(findNakedSingle(state)).toBeNull();
  });
});

describe('hidden-single', () => {
  it('places a digit with one candidate cell in a unit (positive)', () => {
    // Row 0: only r0c1 can hold 7 (every other empty cell of the row loses 7),
    // and r0c1 keeps another candidate too — hidden, not naked.
    const overrides: Array<[number, number[]]> = [
      [1, [2, 7]],
      ...[0, 2, 3, 4, 5, 6, 7, 8].map((c): [number, number[]] => [c, [1, 2, 3, 4, 6, 8, 9]]),
    ];
    const state = makeState([], overrides);
    const step = findHiddenSingle(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('hidden-single');
    expect(step!.placements).toEqual([{ index: 1, digit: 7 }]);
    // The cell was not a naked single — the digit is genuinely hidden.
    expect(candidatesOf(state, 1)).toEqual([2, 7]);
    expect(findNakedSingle(state)).toBeNull();
  });

  it('returns null when no digit is confined to one cell in any unit (negative)', () => {
    // An empty grid: every digit has nine candidate cells in every unit.
    expect(findHiddenSingle(makeState([]))).toBeNull();
    // A row where 7 sits in two cells: no hidden single anywhere.
    const state = makeState(
      [],
      [
        [1, [2, 7]],
        [2, [3, 7]],
      ],
    );
    expect(findHiddenSingle(state)).toBeNull();
  });
});
