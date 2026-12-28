import { describe, expect, it } from 'vitest';
import { findHiddenSubset, findNakedSubset } from './subsets';
import { candidatesOf, makeState } from '../spec-helpers';

describe('naked subsets (pair / triple / quad)', () => {
  it('finds a naked pair and strips its digits from the unit (positive, k=2)', () => {
    // Row 0: r0c0 and r0c1 are {3,7}; r0c2 holds 3 plus others.
    const state = makeState(
      [],
      [
        [0, [3, 7]],
        [1, [3, 7]],
        [2, [3, 1, 2]],
      ],
    );
    const step = findNakedSubset(state, 2, 'naked-pair');
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('naked-pair');
    // 3 and 7 leave every other cell of row 0.
    const at2 = step!.eliminations!.find((e) => e.index === 2);
    expect(at2).toEqual({ index: 2, digits: [3] });
    for (const index of [3, 4, 5, 6, 7, 8]) {
      const e = step!.eliminations!.find((x) => x.index === index);
      expect(e, `elimination at ${index}`).toEqual({ index, digits: [3, 7] });
    }
    // The subset cells keep their digits.
    expect(candidatesOf(state, 0)).toEqual([3, 7]);
  });

  it('finds a naked triple (positive, k=3)', () => {
    // Row 0: three cells union to exactly {2,5,8}; r0c3 holds 2 plus others.
    const state = makeState(
      [],
      [
        [0, [2, 5]],
        [1, [5, 8]],
        [2, [2, 8]],
        [3, [2, 1]],
      ],
    );
    const step = findNakedSubset(state, 3, 'naked-triple');
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('naked-triple');
    expect(step!.eliminations).toContainEqual({ index: 3, digits: [2] });
    // Cells 4..8 lose 2, 5, and 8.
    expect(step!.eliminations!.find((e) => e.index === 4)).toEqual({
      index: 4,
      digits: [2, 5, 8],
    });
  });

  it('finds a naked quad (positive, k=4)', () => {
    // Row 0: four cells union to exactly {2,5,8,9}; r0c4 holds 9 plus others.
    const state = makeState(
      [],
      [
        [0, [2, 5]],
        [1, [5, 8]],
        [2, [2, 8]],
        [3, [8, 9]],
        [4, [9, 1]],
      ],
    );
    const step = findNakedSubset(state, 4, 'naked-quad');
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('naked-quad');
    expect(step!.eliminations).toContainEqual({ index: 4, digits: [9] });
    expect(step!.eliminations!.find((e) => e.index === 5)).toEqual({
      index: 5,
      digits: [2, 5, 8, 9],
    });
  });

  it('returns null when no subset of the size exists (negative)', () => {
    // Empty grid: every two cells union to all nine digits.
    const state = makeState([]);
    expect(findNakedSubset(state, 2, 'naked-pair')).toBeNull();
    expect(findNakedSubset(state, 3, 'naked-triple')).toBeNull();
    expect(findNakedSubset(state, 4, 'naked-quad')).toBeNull();
    // A near-miss triple: the three cells union to four digits.
    const nearMiss = makeState(
      [],
      [
        [0, [2, 5]],
        [1, [5, 8]],
        [2, [2, 8, 9]],
      ],
    );
    expect(findNakedSubset(nearMiss, 3, 'naked-triple')).toBeNull();
  });
});

describe('hidden subsets (pair / triple / quad)', () => {
  it('finds a hidden pair and strips extra candidates (positive, k=2)', () => {
    // Row 0: digits 3 and 7 live only in r0c0 and r0c1, which hold extras.
    const state = makeState(
      [],
      [
        [0, [3, 7, 1]],
        [1, [3, 7, 2]],
        ...[2, 3, 4, 5, 6, 7, 8].map((c): [number, number[]] => [c, [1, 2, 4, 5, 6, 8, 9]]),
      ],
    );
    const step = findHiddenSubset(state, 2, 'hidden-pair');
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('hidden-pair');
    expect(step!.eliminations).toContainEqual({ index: 0, digits: [1] });
    expect(step!.eliminations).toContainEqual({ index: 1, digits: [2] });
    expect(step!.eliminations!.length).toBe(2);
  });

  it('finds a hidden triple (positive, k=3)', () => {
    // Row 0: digits 2, 5, 8 live only in r0c0..r0c2, each with one extra.
    const state = makeState(
      [],
      [
        [0, [2, 5, 9]],
        [1, [5, 8, 1]],
        [2, [2, 8, 3]],
        ...[3, 4, 5, 6, 7, 8].map((c): [number, number[]] => [c, [1, 3, 4, 6, 7, 9]]),
      ],
    );
    const step = findHiddenSubset(state, 3, 'hidden-triple');
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('hidden-triple');
    expect(step!.eliminations).toContainEqual({ index: 0, digits: [9] });
    expect(step!.eliminations).toContainEqual({ index: 1, digits: [1] });
    expect(step!.eliminations).toContainEqual({ index: 2, digits: [3] });
    expect(step!.eliminations!.length).toBe(3);
  });

  it('finds a hidden quad (positive, k=4)', () => {
    // Row 0: digits 2, 5, 8, 9 live only in r0c0..r0c3, each with an extra.
    const state = makeState(
      [],
      [
        [0, [2, 5, 1]],
        [1, [5, 8, 3]],
        [2, [2, 8, 4]],
        [3, [8, 9, 6]],
        ...[4, 5, 6, 7, 8].map((c): [number, number[]] => [c, [1, 3, 4, 6, 7]]),
      ],
    );
    const step = findHiddenSubset(state, 4, 'hidden-quad');
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('hidden-quad');
    expect(step!.eliminations).toContainEqual({ index: 0, digits: [1] });
    expect(step!.eliminations).toContainEqual({ index: 1, digits: [3] });
    expect(step!.eliminations).toContainEqual({ index: 2, digits: [4] });
    expect(step!.eliminations).toContainEqual({ index: 3, digits: [6] });
    expect(step!.eliminations!.length).toBe(4);
  });

  it('returns null when no subset of the size exists (negative)', () => {
    // Empty grid: every digit has nine candidate cells in every unit.
    const state = makeState([]);
    expect(findHiddenSubset(state, 2, 'hidden-pair')).toBeNull();
    expect(findHiddenSubset(state, 3, 'hidden-triple')).toBeNull();
    expect(findHiddenSubset(state, 4, 'hidden-quad')).toBeNull();
    // A near-miss pair: digit 3 lives in three cells of row 0.
    const nearMiss = makeState(
      [],
      [
        [0, [1, 3, 7]],
        [1, [2, 3, 7]],
        [2, [1, 3, 4]],
        ...[3, 4, 5, 6, 7, 8].map((c): [number, number[]] => [c, [1, 2, 4, 5, 6, 8, 9]]),
      ],
    );
    expect(findHiddenSubset(nearMiss, 2, 'hidden-pair')).toBeNull();
  });
});
