import { describe, expect, it } from 'vitest';
import { BOXES, COLS, ROWS } from '../board';
import { makeState } from '../spec-helpers';
import { findNakedSingle, findHiddenSingle } from './singles';
import { findPointing, findClaiming } from './locked';
import { findNakedSubset, findHiddenSubset } from './subsets';
import { findFish, findFinnedXWing, findSashimiXWing } from './fish';
import { findXYWing, findXYZWing, findWWing } from './wings';
import { findSimpleColoring, findMultiColoring, findSkyscraper } from './coloring';
import { findUniqueRectangle, findUniqueRectangleVariants, findBugPlus1 } from './uniqueness';
import { findAlsXz } from './als';
import { findNishio } from './nishio';
import { TechniqueStep } from '../board';

/**
 * The hint visualization's contract: every technique that fires must report
 * its pattern in `step.context`, because the board's overlay draws exactly
 * what is here and nothing else —
 *
 * - `cells`: the pattern's cells — the overlay rings them (a placement also
 *   draws its digit inside the ring);
 * - `digit` + `digitCells`: the locked-candidates pair — the candidate digit
 *   the technique reasons about, and its footprint: every cell on the board
 *   that currently holds it as a candidate (the overlay spotlights the
 *   footprint *within the technique's units* — the digit drawn on every empty
 *   cell inside them, struck where it is eliminated: not in the footprint, or
 *   an elimination target of this step);
 * - `units`: the units (rows/columns/boxes) the technique reasons about — the
 *   overlay shades each unit, green where the step's change lands (a placement
 *   or an elimination inside), blue elsewhere;
 * - `lines`: the segments the overlay draws — run-based techniques emit
 *   `runsOf(elimination indices)` (a segment per multi-cell run and a dot per
 *   single-cell run; the cells' pencil-mark strike-throughs come from
 *   `eliminations` directly);
 * - `arrows`: hidden-single's reasoning arrows — one per (blocker,
 *   eliminated cell) pair, arrowhead on the eliminated cell;
 * - `candidates`: naked-single's candidate picture — the cell's nine
 *   candidates, the survivor, and each eliminated digit's placed blockers
 *   (the overlay draws the picture inside the cell and links every blocker
 *   to it, with the hidden single's arrow shape).
 *
 * The fixtures are the proven ones from each module's own spec — this file
 * pins the *shape* they emit, not their solving behavior. The 26 registry ids
 * reduce to these code paths (fish and subsets are generic detectors mapped to
 * several ids by size; one assertion per detector covers its family).
 */

/** The step's context, failing loudly when a technique forgot to report one. */
function contextOf(step: TechniqueStep | null): NonNullable<TechniqueStep['context']> {
  expect(step, 'technique fired').not.toBeNull();
  const context = step!.context;
  expect(context, 'step carries a context').toBeDefined();
  return context!;
}

describe('singles context', () => {
  it('naked-single reports the candidate picture with its eliminations and blockers', () => {
    // r0c1 is reduced to {3}; the 5 at r0c0 (a peer) rules 5 out — the one
    // eliminated digit this fixture has a placed blocker for. The rest were
    // ruled out by the override itself (a mid-trace-style elimination): no
    // blockers, and the overlay draws no link for them.
    const grid = Array.from({ length: 9 }, () => new Array<number>(9).fill(0));
    grid[0][0] = 5;
    const state = makeState(grid, [[1, [3]]]);
    const context = contextOf(findNakedSingle(state));
    expect(context.cells).toEqual([1]);
    expect(context.units).toBeUndefined();
    expect(context.candidates).toEqual({
      index: 1,
      kept: 3,
      eliminated: [
        { digit: 1, blockers: [] },
        { digit: 2, blockers: [] },
        { digit: 4, blockers: [] },
        { digit: 5, blockers: [0] },
        { digit: 6, blockers: [] },
        { digit: 7, blockers: [] },
        { digit: 8, blockers: [] },
        { digit: 9, blockers: [] },
      ],
    });
    expect(context.lines).toBeUndefined();
  });

  it('hidden-single rings the target, shades the unit, and lines its blockers', () => {
    // Row 0: 7 lives only at r0c1 (which also holds 2 — hidden, not naked).
    // The 7 at r3c0 rules 7 out of r0c0 along column 0 — the one reasoning
    // line this fixture has a placed blocker for (r0c2..r0c8 see no 7).
    const grid = Array.from({ length: 9 }, () => new Array<number>(9).fill(0));
    grid[3][0] = 7;
    const overrides: Array<[number, number[]]> = [
      [1, [2, 7]],
      ...[0, 2, 3, 4, 5, 6, 7, 8].map((c): [number, number[]] => [c, [1, 2, 3, 4, 5, 6, 8, 9]]),
    ];
    const context = contextOf(findHiddenSingle(makeState(grid, overrides)));
    expect(context.cells).toEqual([1]);
    expect(context.units).toEqual([ROWS[0]]);
    expect(context.lines).toBeUndefined();
    expect(context.arrows).toEqual([[27, 0]]);
  });
});

describe('locked-candidates context', () => {
  it('pointing rings the box pattern, shades the box and the claimed column, reports the digit footprint, and lines the run out of it', () => {
    // Box 0: 9 confined to r1c0/r2c0 (column 0); column 0 outside the box loses
    // 9 — one vertical run r3c0..r8c0.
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
    const context = contextOf(findPointing(state));
    expect(context.cells).toEqual([9, 18]);
    expect(context.digit).toBe(9);
    // The digit's footprint: the pattern cells plus every cell still holding
    // 9 — this fixture overrides only rows 0–2, so rows 3–8 keep their
    // natural candidates and all 54 of them hold 9 (column 0's are the
    // eliminations; r8c8, far away, is one the technique leaves alone)
    expect(context.digitCells).toEqual([9, 18, ...Array.from({ length: 54 }, (_, i) => 27 + i)]);
    // the pair it reasons about: the pattern's box and the column the digit
    // claims
    expect(context.units).toEqual([BOXES[0], COLS[0]]);
    expect(context.lines).toEqual([[27, 72]]);
  });

  it('claiming rings the line pattern, shades the line and the claimed box, reports the digit footprint, and lines the run inside the box', () => {
    // Row 0: 4 confined to r0c1/r0c2 (box 0); box 0 outside row 0 loses 4 —
    // two horizontal runs (row 1 and row 2 of the box). r0c0 must not hold 4
    // either, or the pattern would include it.
    const state = makeState(
      [],
      [
        [0, [1, 2, 3, 5, 6, 7, 8, 9]],
        [1, [1, 4]],
        [2, [2, 4]],
        ...[3, 4, 5, 6, 7, 8].map((c): [number, number[]] => [c, [1, 2, 3, 5, 6, 7, 8, 9]]),
      ],
    );
    const context = contextOf(findClaiming(state));
    expect(context.cells).toEqual([1, 2]);
    expect(context.digit).toBe(4);
    // The digit's footprint: the pattern cells plus every cell still holding
    // 4 — this fixture overrides only row 0, so rows 1–8 keep their natural
    // candidates and all 72 of them hold 4 (the box's six are the
    // eliminations; r8c8, far away, is one the technique leaves alone)
    expect(context.digitCells).toEqual([1, 2, ...Array.from({ length: 72 }, (_, i) => 9 + i)]);
    // the mirror pair: the pattern's line and the box the digit claims
    expect(context.units).toEqual([ROWS[0], BOXES[0]]);
    // The box's two other rows — one horizontal run each (r1c0..r1c2, then
    // r2c0..r2c2; the run breaks where the row changes).
    expect(context.lines).toEqual([[9, 11], [18, 20]]);
  });
});

describe('subset context', () => {
  it('naked pair rings the subset, shades the unit, and lines the stripped cells', () => {
    // Row 0: r0c0/r0c1 are {3,7}; the rest of the row loses 3 and 7 — one
    // horizontal run r0c2..r0c8. (naked-triple/quad ride this same detector.)
    const state = makeState(
      [],
      [
        [0, [3, 7]],
        [1, [3, 7]],
        [2, [3, 1, 2]],
      ],
    );
    const context = contextOf(findNakedSubset(state, 2, 'naked-pair'));
    expect(context.cells).toEqual([0, 1]);
    expect(context.units).toEqual([ROWS[0]]);
    expect(context.lines).toEqual([[2, 8]]);
  });

  it('hidden pair rings the subset, shades the unit, and lines the extra candidates', () => {
    // Row 0: 3 and 7 live only in r0c0/r0c1, which hold extras — the extras
    // leave those two cells, one horizontal run. (hidden-triple/quad likewise.)
    const state = makeState(
      [],
      [
        [0, [3, 7, 1]],
        [1, [3, 7, 2]],
        ...[2, 3, 4, 5, 6, 7, 8].map((c): [number, number[]] => [c, [1, 2, 4, 5, 6, 8, 9]]),
      ],
    );
    const context = contextOf(findHiddenSubset(state, 2, 'hidden-pair'));
    expect(context.cells).toEqual([0, 1]);
    expect(context.units).toEqual([ROWS[0]]);
    expect(context.lines).toEqual([[0, 1]]);
  });
});

describe('fish context', () => {
  /** Row `r` with every cell's candidates restricted to `digits`. */
  function rowRestriction(r: number, digits: number[]): Array<[number, number[]]> {
    return Array.from({ length: 9 }, (_, c): [number, number[]] => [r * 9 + c, digits]);
  }

  it('x-wing rings the pattern, shades base rows and cover columns, and dots the eliminations', () => {
    // Digit 7: rows 0 and 4 hold it only in columns 1 and 5. The 14 eliminated
    // cells interleave the two cover columns row-major, so runsOf yields one
    // dot per cell rather than two vertical lines — the dots still mark every
    // eliminated cell (and the strike-throughs carry the digits).
    // (swordfish/jellyfish ride this same detector.)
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
    const context = contextOf(findFish(state, 2, 'x-wing'));
    expect(context.cells).toEqual([1, 5, 37, 41]);
    expect(context.units).toEqual([ROWS[0], ROWS[4], COLS[1], COLS[5]]);
    const lines = context.lines!;
    expect(lines).toHaveLength(14);
    for (const [a, b] of lines) expect(a).toBe(b); // every run is a dot
    // The dots cover exactly the eliminated cells: cover columns 1 and 5,
    // every row but the base rows 0 and 4.
    const expected = [1, 2, 3, 5, 6, 7, 8].flatMap((r) => [r * 9 + 1, r * 9 + 5]);
    expect(lines.map(([a]) => a).sort((x, y) => x - y)).toEqual(expected);
  });

  it('finned x-wing rings corners and fin, shades both rows and columns, lines the run', () => {
    // Digit 5. Bottom row 4: clean pair in columns 1 and 5. Top row 0: the two
    // corners plus a fin at column 2. r1c1/r2c1 see the fin — one vertical run.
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
    const context = contextOf(findFinnedXWing(state));
    expect(context.cells).toEqual([1, 5, 2, 37, 41]);
    expect(context.units).toEqual([ROWS[0], ROWS[4], COLS[1], COLS[5]]);
    expect(context.lines).toEqual([[10, 19]]);
  });

  it('sashimi x-wing rings the survivors and the eaten corner, shades rows and columns', () => {
    // Digit 5. Top row 0: columns 1 and 5. Bottom row 4: only r4c5 (the r4c1
    // corner is eaten — filled with 3). Column 1 below the top row loses 5 in
    // two vertical runs (rows 1-3 and 5-8; the eaten corner splits them).
    const grid: number[][] = Array.from({ length: 9 }, () => new Array(9).fill(0));
    grid[4][1] = 3; // the eaten corner
    const state = makeState(grid, [
      ...rowRestriction(0, [1, 2, 3, 4, 6, 7, 8, 9]),
      ...rowRestriction(4, [1, 2, 3, 4, 6, 7, 8, 9]),
      [0 * 9 + 1, [9, 5]],
      [0 * 9 + 5, [9, 5]],
      [4 * 9 + 5, [9, 5]],
    ]);
    const context = contextOf(findSashimiXWing(state));
    expect(context.cells).toEqual([1, 5, 41, 37]);
    expect(context.units).toEqual([ROWS[0], ROWS[4], COLS[5], COLS[1]]);
    expect(context.lines).toEqual([[10, 28], [46, 73]]);
  });
});

describe('wings context', () => {
  it('xy-wing rings pivot and pincers and dots the tail elimination', () => {
    // Pivot r0c0 {1,9}; pincers r0c4 {1,2} and r4c0 {9,2}; r4c4 loses 2.
    const state = makeState(
      [],
      [
        [0, [1, 9]],
        [4, [1, 2]],
        [36, [9, 2]],
      ],
    );
    const context = contextOf(findXYWing(state));
    expect(context.cells).toEqual([0, 4, 36]);
    expect(context.lines).toEqual([[40, 40]]);
  });

  it('xyz-wing rings pivot and both pincers and dots the tail elimination', () => {
    // Pivot r1c1 {1,2,9}; pincers r1c2 {1,9} and r2c1 {2,9}; r2c2 loses 9.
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
    const context = contextOf(findXYZWing(state));
    expect(context.cells).toEqual([10, 11, 19]);
    expect(context.lines).toEqual([[20, 20]]);
  });

  it('w-wing rings both wings and the connected strong-link cells', () => {
    // Wings r0c1/r1c3 {3,7}; strong links r3c1 (column 1) and r3c3 (column 3)
    // see each other along row 3 — the link's two cells join the pattern.
    const noThree = [1, 2, 4, 5, 6, 8, 9];
    const overrides: Array<[number, number[]]> = [
      [1, [3, 7]],
      [4, [3, 5]],
      [12, [3, 7]],
      [28, [3, 1]],
      [30, [3, 2]],
    ];
    for (let i = 0; i < 81; i++) {
      if (![1, 4, 12, 28, 30].includes(i)) overrides.push([i, noThree]);
    }
    const context = contextOf(findWWing(makeState([], overrides)));
    expect(context.cells).toEqual([1, 12, 28, 30]);
    expect(context.lines).toEqual([[4, 4]]);
  });
});

describe('coloring context', () => {
  /**
   * A state where only `cells` may hold `digit` (each overridden to exactly
   * `{digit}`), and every other cell has it removed — the same helper the
   * coloring spec uses, so each finder sees only the pattern under test.
   */
  function stateWithDigitOnly(digit: number, cells: number[]) {
    const others = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => d !== digit);
    const keep = new Set(cells);
    const overrides: Array<[number, number[]]> = [];
    for (let i = 0; i < 81; i++) {
      overrides.push([i, keep.has(i) ? [digit] : others]);
    }
    return makeState([], overrides);
  }

  it('simple-coloring rings the chain cells and dots the eliminations', () => {
    // Digit 5 in r0c0/r0c1/r0c9-corner… row 0's pair (0-1) and column 0's pair
    // (0-9) colour the chain A=[0], B=[1,9]; B's cells share box 0, so both
    // lose the 5 — two dots (the cells are not in line with each other).
    const context = contextOf(findSimpleColoring(stateWithDigitOnly(5, [0, 1, 9])));
    expect([...(context.cells ?? [])].sort((a, b) => a - b)).toEqual([0, 1, 9]);
    expect(context.lines).toEqual([[1, 1], [9, 9]]);
  });

  it('multi-coloring rings both chains and dots the eliminations', () => {
    // Two strong-link chains of 7s (row 4: 36-43; row 8: 72-79); aligned
    // colours eliminate r0c7 and r0c0 — two dots.
    const context = contextOf(findMultiColoring(stateWithDigitOnly(7, [0, 4, 7, 36, 43, 72, 79])));
    expect([...(context.cells ?? [])].sort((a, b) => a - b)).toEqual([36, 43, 72, 79]);
    expect(context.lines).toEqual([[0, 0], [7, 7]]);
  });

  it('skyscraper rings the base and roof cells and lines the elimination run', () => {
    // Rows 0 and 2 share column 0 (the base); roofs r0c4/r2c5. The row-1 cells
    // r1c3..r1c5 see both roofs — one horizontal run.
    const context = contextOf(findSkyscraper(stateWithDigitOnly(6, [0, 4, 18, 23, 12, 13, 14])));
    expect(context.cells).toEqual([0, 18, 4, 23]);
    expect(context.lines).toEqual([[12, 14]]);
  });
});

describe('uniqueness context', () => {
  it('unique rectangle rings the four rectangle cells and dots the extra cell', () => {
    // The vertical UR r0c0/r0c1/r3c0/r3c1 on {1,2}; r3c1 holds a 3 and loses
    // both. Two eliminations on the SAME cell (one per digit) — runsOf dedupes
    // them into a single dot.
    const state = makeState(
      [],
      [
        [0, [1, 2]],
        [1, [1, 2]],
        [27, [1, 2]],
        [28, [1, 2, 3]],
      ],
    );
    const context = contextOf(findUniqueRectangle(state));
    expect(context.cells).toEqual([0, 1, 27, 28]);
    expect(context.lines).toEqual([[28, 28]]);
  });

  it('unique rectangle variants ring the four rectangle cells and dot the target', () => {
    // Type 2: roofs r0c0/r0c1 {1,2,3}; the box-3 half exact {1,2}; r1c1 loses
    // the shared 3 — one dot.
    const overrides: Array<[number, number[]]> = [];
    for (let i = 0; i < 81; i++) overrides.push([i, [4, 5]]);
    overrides.push([0, [1, 2, 3]], [1, [1, 2, 3]]);
    overrides.push([27, [1, 2]], [28, [1, 2]]);
    overrides.push([10, [3, 6]]);
    const context = contextOf(findUniqueRectangleVariants(makeState([], overrides)));
    expect(context.cells).toEqual([0, 1, 27, 28]);
    expect(context.lines).toEqual([[10, 10]]);
  });

  it('bug-plus-1 rings the trivalued cell and shades its row, column, and box', () => {
    // Every empty cell bivalue except r0c8 {1,2,3} — the placement's unit
    // context is the trivalued cell's three units.
    const overrides: Array<[number, number[]]> = [];
    for (let i = 0; i < 81; i++) overrides.push([i, [4, 5]]);
    overrides.push([8, [1, 2, 3]]);
    overrides.push([0, [2, 4]], [15, [2, 5]]);
    overrides.push([17, [1, 4]], [24, [1, 5]]);
    overrides.push([26, [3, 5]]);
    const context = contextOf(findBugPlus1(makeState([], overrides)));
    expect(context.cells).toEqual([8]);
    expect(context.units).toEqual([ROWS[0], COLS[8], BOXES[2]]);
    expect(context.lines).toBeUndefined();
  });
});

describe('als and nishio context', () => {
  it('als-xz rings both ALSs and dots the strike target', () => {
    // A = {r0c0 {1,2}, r0c1 {1,3}}, B = {r4c0 {2,3}, r0c4 {2,4}}; r4c1 loses
    // the 3 — one dot. (The base keeps every non-pattern cell at six
    // candidates, as in the als spec.)
    const overrides: Array<[number, number[]]> = [];
    for (let i = 0; i < 81; i++) overrides.push([i, [4, 5, 6, 7, 8, 9]]);
    overrides.push([0, [1, 2]], [1, [1, 3]], [36, [2, 3]], [4, [2, 4]], [37, [3, 5]]);
    const context = contextOf(findAlsXz(makeState([], overrides)));
    expect([...(context.cells ?? [])].sort((a, b) => a - b)).toEqual([0, 1, 4, 36]);
    expect(context.lines).toEqual([[37, 37]]);
  });

  it('nishio rings the trial cell (the contradiction is the message, not a path)', () => {
    // A = r0c0 {1,2}, B = r0c1 {1,3}, C = r0c2 {2,3}, E = r1c2 {2,3}: trialling
    // 1 at A contradicts under singles-only propagation — the ring marks the
    // trial cell; the strike-through on its pencil mark carries the elimination.
    const state = makeState(
      [],
      [
        [0, [1, 2]],
        [1, [1, 3]],
        [2, [2, 3]],
        [11, [2, 3]],
      ],
    );
    const context = contextOf(findNishio(state));
    expect(context.cells).toEqual([0]);
    expect(context.lines).toBeUndefined();
  });
});
