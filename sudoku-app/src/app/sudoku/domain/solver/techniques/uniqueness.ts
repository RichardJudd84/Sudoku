import {
  SolveState,
  TechniqueStep,
  bitOf,
  BOXES,
  boxOf,
  COLS,
  colOf,
  digitsOf,
  idxOf,
  maskOf,
  popcount,
  ROWS,
  rowOf,
  runsOf,
  sees,
  UNITS,
} from '../board';

/**
 * Unique Rectangle (Type 1).
 *
 * Four cells forming a rectangle across two rows, two columns, and two boxes
 * that all hold the same two candidates {a, b} would allow those digits to be
 * swapped, giving the puzzle a second solution. Since a proper puzzle has
 * exactly one solution, that deadly pattern cannot stand: in Type 1, one
 * rectangle cell also holds extra candidates, and it must be one of them — so
 * {a, b} can be removed from it.
 *
 * The rectangle must span exactly two boxes (two cells each): that is the
 * configuration in which the a/b swap stays valid in every unit. (Four cells
 * in one box cannot occur in a solvable puzzle at all — the box would need two
 * of a digit; four boxes break the swap.)
 *
 * Types 2–3 live in `findUniqueRectangleVariants`; Types 4–6 are not covered
 * there (flagged — see that function's note).
 */
export function findUniqueRectangle(state: SolveState): TechniqueStep | null {
  for (const rect of rectangles(state)) {
    // Type 1: exactly three cells hold only {a, b}; one holds extras.
    if (rect.exact.length !== 3 || rect.extra === null) continue;
    const eliminations: Array<{ index: number; digits: number[] }> = [];
    for (const digit of digitsOf(rect.digitMask)) {
      if (state.candidates[rect.extra] & bitOf(digit)) {
        eliminations.push({ index: rect.extra, digits: [digit] });
      }
    }
    if (eliminations.length > 0) {
      return {
        strategyId: 'unique-rectangle',
        eliminations,
        context: {
          cells: rect.cells,
          lines: runsOf(eliminations.map((e) => e.index)),
        },
      };
    }
  }
  return null;
}

/**
 * Unique Rectangle (Types 2–3).
 *
 * Type 2: two rectangle cells in one box (the "roofs") share a single extra
 * candidate c. If neither roof held c, the rectangle would be the deadly
 * {a, b} pattern and the puzzle would have a second solution — so one roof
 * must hold c, and any cell that sees both roofs cannot.
 *
 * Type 3: an extra candidate e of a roof is confined to the roofs within
 * their box (no other cell of the box can hold e). A cell T that sees both
 * roofs cannot hold e: if T held e, neither roof could (both are T's peers),
 * and e would have nowhere to go inside the box. So e is removed from every
 * cell seeing both roofs.
 *
 * NOTE: Types 4–6 (which constrain the rectangle's own digits through cells
 * outside it) are NOT covered — flagged for review. Types 2–3 carry the
 * eliminations that matter in practice.
 */
export function findUniqueRectangleVariants(state: SolveState): TechniqueStep | null {
  for (const rect of rectangles(state)) {
    const digits = digitsOf(rect.digitMask);
    const [a, b] = digits;
    const abMask = maskOf([a, b]);

    // Split the rectangle into the two cells of each box (exactly two boxes).
    const byBox = new Map<number, number[]>();
    for (const cell of rect.cells) {
      const box = boxOf(cell);
      if (!byBox.has(box)) byBox.set(box, []);
      byBox.get(box)!.push(cell);
    }
    const boxes = [...byBox.values()];

    // Try each box's pair as the roofs; the other box's pair must be exact.
    for (const [roofs, others] of [
      [boxes[0], boxes[1]],
      [boxes[1], boxes[0]],
    ] as Array<[number[], number[]]>) {
      if (!others.every((cell) => state.candidates[cell] === abMask)) continue;

      // Type 2: both roofs are {a, b, c} for one shared extra c.
      const roofMasks = roofs.map((cell) => state.candidates[cell]);
      if (roofMasks.every((m) => popcount(m) === 3)) {
        const extras = roofMasks.map((m) => digitsOf(m).filter((d) => d !== a && d !== b));
        if (extras[0].length === 1 && extras[0][0] === extras[1][0]) {
          const found = eliminateFromCellsSeeingBoth(state, extras[0][0], roofs[0], roofs[1]);
          if (found)
            return {
              strategyId: 'unique-rectangle-variants',
              eliminations: found,
              context: {
                cells: rect.cells,
                lines: runsOf(found.map((e) => e.index)),
              },
            };
        }
      }

      // Type 3: each roof's extras, confined to the two roofs within the box,
      // can be removed from cells that see both roofs.
      const box = boxOf(roofs[0]);
      for (const roof of roofs) {
        for (const e of digitsOf(state.candidates[roof]).filter((d) => d !== a && d !== b)) {
          if (cellsInBoxConfined(state, box, e, roofs)) {
            const found = eliminateFromCellsSeeingBoth(state, e, roofs[0], roofs[1]);
            if (found)
              return {
                strategyId: 'unique-rectangle-variants',
                eliminations: found,
                context: {
                  cells: rect.cells,
                  lines: runsOf(found.map((e) => e.index)),
                },
              };
          }
        }
      }
    }
  }
  return null;
}

/**
 * BUG+1.
 *
 * Every unsolved cell holds exactly two candidates except one cell, which
 * holds three. A board where every unsolved cell is bivariant can never have
 * exactly one solution, so the extra candidate is what makes the unique
 * solution possible — and it must be the candidate that appears three times,
 * rather than twice, across the trivalued cell's row, column, and box
 * (each cell counted once per unit of the three it lies in).
 */
export function findBugPlus1(state: SolveState): TechniqueStep | null {
  // Find the trivalued cell: every empty cell has 2 candidates except one with 3.
  let trivalued = -1;
  let allBivalue = true;
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] !== 0) continue;
    const count = popcount(state.candidates[i]);
    if (count === 3) {
      if (trivalued !== -1) {
        allBivalue = false; // two trivalued cells — not a BUG+1
        break;
      }
      trivalued = i;
    } else if (count !== 2) {
      allBivalue = false; // a cell with 1, 4+ candidates — not a BUG+1
      break;
    }
  }
  if (!allBivalue || trivalued === -1) return null;

  // Count each candidate of the trivalued cell across its row, column, and box.
  const units = [ROWS[rowOf(trivalued)], COLS[colOf(trivalued)], BOXES[boxOf(trivalued)]];

  const candidates = digitsOf(state.candidates[trivalued]);
  const counts = new Map<number, number>();
  for (const digit of candidates) counts.set(digit, 0);
  for (const unit of units) {
    for (const cell of unit) {
      if (cell === trivalued || state.grid[cell] !== 0) continue;
      for (const digit of candidates) {
        if (state.candidates[cell] & bitOf(digit)) {
          counts.set(digit, (counts.get(digit) ?? 0) + 1);
        }
      }
    }
  }

  // The answer is the candidate that appears three times; the others twice.
  const sorted = candidates
    .map((d) => ({ digit: d, count: counts.get(d) ?? 0 }))
    .sort((p, q) => q.count - p.count);
  if (sorted.length !== 3) return null;
  if (sorted[0].count === 3 && sorted[1].count === 2 && sorted[2].count === 2) {
    return {
      strategyId: 'bug-plus-1',
      placements: [{ index: trivalued, digit: sorted[0].digit }],
      context: { cells: [trivalued], units },
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Rectangle scanning
// ---------------------------------------------------------------------------

interface Rectangle {
  /** The four rectangle cells, row-major. */
  cells: number[];
  /** Mask of the two candidate digits shared by all four cells. */
  digitMask: number;
  /** Cells whose mask is exactly the shared pair. */
  exact: number[];
  /** The one cell with extra candidates, or null. */
  extra: number | null;
}

/**
 * Every two-row/two-column rectangle whose four cells share a candidate pair
 * {a, b} and span exactly two boxes. Deterministic order: rows, then columns,
 * then the digit pair.
 */
function rectangles(state: SolveState): Rectangle[] {
  const out: Rectangle[] = [];
  for (let r1 = 0; r1 < 9; r1++) {
    for (let r2 = r1 + 1; r2 < 9; r2++) {
      for (let c1 = 0; c1 < 9; c1++) {
        for (let c2 = c1 + 1; c2 < 9; c2++) {
          const cells = [idxOf(r1, c1), idxOf(r1, c2), idxOf(r2, c1), idxOf(r2, c2)];

          // Digits common to all four masks (a filled cell's mask is 0, so
          // any filled rectangle cell is excluded here).
          let common = state.candidates[cells[0]];
          for (const cell of cells.slice(1)) common &= state.candidates[cell];
          if (popcount(common) < 2) continue;

          // Exactly two boxes, two cells each.
          const boxSet = new Set(cells.map(boxOf));
          if (boxSet.size !== 2) continue;

          // For each shared pair, check the exact/extra split.
          for (const pair of pairsOf(digitsOf(common))) {
            const pairMask = maskOf(pair);
            if (!cells.every((cell) => (state.candidates[cell] & pairMask) === pairMask)) {
              continue;
            }

            const exact: number[] = [];
            let extra: number | null = null;
            let extras = 0;
            let ok = true;
            for (const cell of cells) {
              const mask = state.candidates[cell];
              if (mask === pairMask) exact.push(cell);
              else if (popcount(mask) > 2) {
                extras++;
                extra = cell;
              } else {
                ok = false;
                break;
              }
            }
            if (!ok) continue;
            // UR shapes have at most two extra-candidate cells (the "roofs");
            // three or four would not be a unique rectangle at all. The exact
            // count is deliberately NOT fixed here — Type 1 has one extra,
            // Types 2-3 have two — `findUniqueRectangle` and
            // `findUniqueRectangleVariants` gate on their own shapes.
            if (extras > 2) continue;

            out.push({ cells, digitMask: pairMask, exact, extra });
          }
        }
      }
    }
  }
  return out;
}

/** True when, within `box`, the only cells holding `digit` as a candidate are `roofs`. */
function cellsInBoxConfined(
  state: SolveState,
  box: number,
  digit: number,
  roofs: number[],
): boolean {
  const roofSet = new Set(roofs);
  for (const cell of UNITS[18 + box]) {
    if (state.grid[cell] !== 0 && state.grid[cell] !== digit) continue;
    if (state.candidates[cell] & bitOf(digit) && !roofSet.has(cell)) return false;
  }
  return true;
}

/** Eliminates `digit` from every empty cell that sees both `a` and `b`. */
function eliminateFromCellsSeeingBoth(
  state: SolveState,
  digit: number,
  a: number,
  b: number,
): Array<{ index: number; digits: number[] }> | null {
  const found: Array<{ index: number; digits: number[] }> = [];
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] !== 0 || i === a || i === b) continue;
    if (state.candidates[i] & bitOf(digit) && sees(i, a) && sees(i, b)) {
      found.push({ index: i, digits: [digit] });
    }
  }
  return found.length > 0 ? found : null;
}

/** Unordered pairs of digits. */
function pairsOf(digits: number[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < digits.length; i++) {
    for (let j = i + 1; j < digits.length; j++) {
      out.push([digits[i], digits[j]]);
    }
  }
  return out;
}
