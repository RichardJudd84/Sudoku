import { describe, expect, it } from 'vitest';
import { SolveState } from '../board';
import { makeState } from '../spec-helpers';
import { findMultiColoring, findSkyscraper, findSimpleColoring } from './coloring';

/**
 * A state where only `cells` may hold `digit` (each overridden to exactly
 * `{digit}`), and every other cell has it removed. Keeps the candidate graphs
 * of the other digits empty, so each finder sees only the pattern under test.
 */
function stateWithDigitOnly(digit: number, cells: number[]): SolveState {
  const others = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => d !== digit);
  const keep = new Set(cells);
  const overrides: Array<[number, number[]]> = [];
  for (let i = 0; i < 81; i++) {
    overrides.push([i, keep.has(i) ? [digit] : others]);
  }
  return makeState([], overrides);
}

describe('simple coloring', () => {
  it('removes a colour whose two cells share a unit (positive)', () => {
    // Digit 5 lives in three cells. Row 0's pair r0c0 (0) / r0c1 (1) and
    // column 0's pair r0c0 (0) / r1c0 (9) are the only strong links (box 0
    // holds three 5s), forming the chain 1-0-9 coloured A = [0], B = [1, 9].
    // Cells 1 and 9 share box 0, so colour B is false everywhere and both
    // lose the 5.
    const state = stateWithDigitOnly(5, [0, 1, 9]);
    const step = findSimpleColoring(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('simple-coloring');
    expect(step!.eliminations).toEqual([
      { index: 1, digits: [5] },
      { index: 9, digits: [5] },
    ]);
  });

  it('returns null when no chain exists (negative)', () => {
    // Column 0 holds three 5s and box 0 four, so no unit has exactly two
    // candidates — no strong link, nothing to colour.
    const state = stateWithDigitOnly(5, [0, 9, 18]);
    expect(findSimpleColoring(state)).toBeNull();
  });
});

describe('skyscraper', () => {
  it('eliminates the digit from cells seeing both roofs (positive)', () => {
    // Rows 0 and 2 each hold exactly two 6s sharing column 0 (the base):
    // roofs r0c4 (4) and r2c5 (23). The row-1 cells r1c3 / r1c4 / r1c5
    // (12, 13, 14) each see both roofs through box 1, so those three lose
    // the 6. The base cells r0c0 (0) and r2c0 (18) each see only one roof
    // and are left alone.
    const state = stateWithDigitOnly(6, [0, 4, 18, 23, 12, 13, 14]);
    const step = findSkyscraper(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('skyscraper');
    expect(step!.eliminations).toEqual([
      { index: 12, digits: [6] },
      { index: 13, digits: [6] },
      { index: 14, digits: [6] },
    ]);
  });

  it('returns null when the two rows share no base column (negative)', () => {
    // Rows 0 and 1 each hold two 6s, but in disjoint columns — that shape is
    // an X-Wing, not a skyscraper, and this finder reports nothing.
    const state = stateWithDigitOnly(6, [1, 4, 12, 15]);
    expect(findSkyscraper(state)).toBeNull();
  });
});

describe('multi-coloring', () => {
  it('eliminates a cell seeing the opposite cells of two seeing chains (positive)', () => {
    // The seven 7s form exactly two strong-link chains: row 4 (r4c0=36 /
    // r4c7=43) and row 8 (r8c0=72 / r8c7=79). Columns 0 (0/36/72) and 7
    // (7/43/79) each hold three 7s and row 0 (0/4/7) three too, so no
    // column or row-0 link merges or extends the chains — cells 0, 4 and 7
    // all sit outside them. BFS colours each chain: c1 = 36(A)/43(B),
    // c2 = 72(A)/79(B). Two alignments fire, each eliminating one cell:
    //
    //  * 36 sees 72 down column 0 (same colour A), so a cell seeing 43 AND
    //    79 loses the 7 — r0c7 (7), down column 7 from both.
    //  * 43 sees 79 down column 7 (same colour B), so a cell seeing 36 AND
    //    72 loses the 7 — r0c0 (0), down column 0 from both.
    //
    // r0c4 (4) sees neither opposite pair and is left alone.
    const state = stateWithDigitOnly(7, [0, 4, 7, 36, 43, 72, 79]);
    const step = findMultiColoring(state);
    expect(step).not.toBeNull();
    expect(step!.strategyId).toBe('multi-coloring');
    expect(step!.eliminations).toEqual([
      { index: 7, digits: [7] },
      { index: 0, digits: [7] },
    ]);
  });

  it('returns null when the chains merge into one component (negative)', () => {
    // Without the column-0 blocker r4c0 (36), column 0 holds exactly two 7s
    // (0/72) — a strong link merging chains A and B into a single chain. One
    // component, nothing for multi-coloring to align.
    const state = stateWithDigitOnly(7, [0, 4, 72, 79]);
    expect(findMultiColoring(state)).toBeNull();
  });
});
