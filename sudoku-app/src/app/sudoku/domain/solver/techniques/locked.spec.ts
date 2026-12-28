import { describe, expect, it } from 'vitest';
import { findClaiming, findPointing } from './locked';
import { candidatesOf, makeState } from '../spec-helpers';

describe('pointing', () => {
  it('eliminates a digit along a line confined to one box (positive)', () => {
    // Box 0: digit 9 candidates only at r1c0 and r2c0 (both column 0). Column 0
    // runs outside the box, so 9 must be removed from its cells below box 0.
    const state = makeState(
      [],
      [
        [9, [1, 9]],
        [18, [2, 9]],
        ...[
          0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 24, 25, 26,
        ].map((i): [number, number[]] => [i, [1, 2, 3, 4, 5, 6, 7, 8]]),
      ],
    );
    const step = findPointing(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('pointing');
    const indices = step!.eliminations!.map((e) => e.index);
    // Column 0 cells outside box 0: r3c0..r8c0.
    expect(indices).toEqual([27, 36, 45, 54, 63, 72]);
    expect(step!.eliminations!.every((e) => e.digits.length === 1 && e.digits[0] === 9)).toBe(true);
    // The anchors keep their 9.
    expect(candidatesOf(state, 9)).toContain(9);
  });

  it('returns null when the digit spans two rows and two columns (negative)', () => {
    // Box 0: 9 at r0c1 and r1c2 — neither a single row nor a single column.
    // No other digit is confined either (the rest of box 0 keeps all digits).
    const state = makeState(
      [],
      [
        [1, [1, 9]],
        [11, [2, 9]],
      ],
    );
    expect(findPointing(state)).toBeNull();
  });
});

describe('claiming', () => {
  it('eliminates a digit in a box confined to one line (positive)', () => {
    // Row 0: digit 4 candidates only at r0c1 and r0c2 (both box 0); the rest of
    // row 0 loses 4, and 4 must be removed from box 0 outside row 0.
    const state = makeState(
      [],
      [
        [1, [1, 4]],
        [2, [2, 4]],
        ...[3, 4, 5, 6, 7, 8].map((c): [number, number[]] => [c, [1, 2, 3, 5, 6, 7, 8, 9]]),
      ],
    );
    const step = findClaiming(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('claiming');
    const indices = step!.eliminations!.map((e) => e.index);
    // Box 0 cells outside row 0: r1c0..r2c2.
    expect(indices).toEqual([9, 10, 11, 18, 19, 20]);
    expect(step!.eliminations!.every((e) => e.digits.length === 1 && e.digits[0] === 4)).toBe(true);
  });

  it('returns null when the digit spans two boxes in a line (negative)', () => {
    // Row 0: 4 at r0c1 (box 0) and r0c4 (box 1) — two boxes, no claiming.
    const state = makeState(
      [],
      [
        [1, [1, 4]],
        [4, [2, 4]],
        ...[0, 2, 3, 5, 6, 7, 8].map((c): [number, number[]] => [c, [1, 2, 3, 5, 6, 7, 8, 9]]),
      ],
    );
    expect(findClaiming(state)).toBeNull();
  });
});
