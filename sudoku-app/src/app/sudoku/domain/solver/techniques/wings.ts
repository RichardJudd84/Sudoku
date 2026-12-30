import {
  SolveState,
  TechniqueStep,
  bitOf,
  digitsOf,
  PEERS,
  popcount,
  runsOf,
  sees,
  UNITS,
} from '../board';

/**
 * XY-Wing.
 *
 * A pivot cell with candidates {x, y} that sees two pincer cells: one with
 * candidates {x, z} and one with {y, z} (shared "tail" digit z). Whichever
 * digit the pivot takes, one of the pincers is forced to z:
 *   - pivot = x ⇒ the {x, z} pincer loses x ⇒ it takes z;
 *   - pivot = y ⇒ the {y, z} pincer loses y ⇒ it takes z.
 * So every cell that sees both pincers cannot hold z.
 *
 * Deterministic: pivot scanned row-major, pincers in peer order, pincer pairs
 * in fixed order.
 */
export function findXYWing(state: SolveState): TechniqueStep | null {
  for (let pivot = 0; pivot < 81; pivot++) {
    if (state.grid[pivot] !== 0) continue;
    const pivotMask = state.candidates[pivot];
    if (popcount(pivotMask) !== 2) continue;
    const [x, y] = digitsOf(pivotMask);

    // Pincers: cells seeing the pivot whose mask is {x, z} or {y, z}.
    const pincers: Array<{ index: number; fixed: number; tail: number }> = [];
    for (const cell of PEERS[pivot]) {
      if (state.grid[cell] !== 0) continue;
      const mask = state.candidates[cell];
      if (popcount(mask) !== 2) continue;
      const [a, b] = digitsOf(mask);
      if (mask & bitOf(x)) {
        const other = a === x ? b : a;
        if (other !== y) pincers.push({ index: cell, fixed: x, tail: other });
      }
      if (mask & bitOf(y)) {
        const other = a === y ? b : a;
        if (other !== x) pincers.push({ index: cell, fixed: y, tail: other });
      }
    }

    // Two pincers with different fixed digits sharing the same tail digit.
    for (let i = 0; i < pincers.length; i++) {
      for (let j = i + 1; j < pincers.length; j++) {
        const p = pincers[i];
        const q = pincers[j];
        if (p.tail !== q.tail || p.fixed === q.fixed) continue;
        const eliminations = eliminateFromCellsSeeingBoth(state, p.tail, p.index, q.index);
        if (eliminations) {
          return {
            strategyId: 'xy-wing',
            eliminations,
            context: { cells: [pivot, p.index, q.index], lines: runsOf(eliminations.map((e) => e.index)) },
          };
        }
      }
    }
  }
  return null;
}

/**
 * XYZ-Wing.
 *
 * A pivot with candidates {x, y, z} that sees a bivalue {x, z} cell (pincer 1)
 * and a bivalue {y, z} cell (pincer 2) — the two pincers share the tail digit z
 * with each other and each shares a different digit with the pivot. Whatever
 * the pivot holds, the pivot or one pincer must hold z:
 *   - pivot = x ⇒ pincer 1 loses x ⇒ it takes z;
 *   - pivot = y ⇒ pincer 2 loses y ⇒ it takes z;
 *   - pivot = z ⇒ the pivot itself holds z.
 * So every cell that sees all three wing cells cannot hold z. Suppose such a
 * cell T held z: pincer 1 would lose z and take x, pincer 2 would lose z and
 * take y, and the pivot (which sees both pincers) could hold neither x, y, nor
 * z — a contradiction. A cell seeing only the pivot and one pincer may still
 * hold z, so the elimination targets exactly the cells seeing all three.
 */
export function findXYZWing(state: SolveState): TechniqueStep | null {
  const bivalue = bivalueCells(state);

  for (let pivot = 0; pivot < 81; pivot++) {
    if (state.grid[pivot] !== 0) continue;
    const pivotMask = state.candidates[pivot];
    if (popcount(pivotMask) !== 3) continue;
    const pivotDigits = digitsOf(pivotMask);

    // For each tail digit z of the pivot, look for a {x, z} and a {y, z}
    // pincer (x ≠ y, both other pivot digits) that both see the pivot.
    for (const z of pivotDigits) {
      const others = pivotDigits.filter((d) => d !== z);
      const pincers1: number[] = []; // {x, z}
      const pincers2: number[] = []; // {y, z}
      for (const cell of PEERS[pivot]) {
        if (state.grid[cell] !== 0) continue;
        const mask = state.candidates[cell];
        if (popcount(mask) !== 2 || !(mask & bitOf(z))) continue;
        const other = digitsOf(mask).find((d) => d !== z);
        if (other === undefined) continue;
        if (others.includes(other)) {
          // Record under the digit it pairs with the pivot on.
          if (others[0] === other) pincers1.push(cell);
          else pincers2.push(cell);
        }
      }
      // Pincers1 pair with others[0], pincers2 with others[1]; the tails must
      // differ (one pincer per non-z pivot digit).
      for (const p1 of pincers1) {
        for (const p2 of pincers2) {
          const eliminations = eliminateFromCellsSeeingTriple(state, z, pivot, p1, p2);
          if (eliminations) {
            return {
              strategyId: 'xyz-wing',
              eliminations,
              context: {
                cells: [pivot, p1, p2],
                lines: runsOf(eliminations.map((e) => e.index)),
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
 * W-Wing.
 *
 * Two bivalue cells with the same candidate pair {x, y} (the "wings"), plus a
 * strong link on x: cells A and B are the only two x-candidates in a shared
 * unit, A sees one wing and B sees the other wing, and A and B see each other.
 * Every cell that sees both wings cannot hold x:
 *   - suppose such a cell T holds x. Then each wing loses x and is forced to y.
 *     A wing losing x forces its conjugate (A or B) to x — the unit holding the
 *     strong link must contain x, and the wing is not it. So A = x and B = x,
 *     but A and B see each other. Contradiction.
 */
export function findWWing(state: SolveState): TechniqueStep | null {
  const bivalue = bivalueCells(state);

  for (let i = 0; i < bivalue.length; i++) {
    for (let j = i + 1; j < bivalue.length; j++) {
      const p1 = bivalue[i];
      const p2 = bivalue[j];
      const m1 = state.candidates[p1];
      const m2 = state.candidates[p2];
      if (m1 !== m2) continue; // same candidate pair
      const [x] = digitsOf(m1);

      // Strong link on x between a cell seeing p1 and a cell seeing p2 that
      // also see each other. Capture the first connected pair (a, b) — the
      // context draws the link's two cells.
      const aCells = strongLinksFor(state, x, p1);
      const bCells = strongLinksFor(state, x, p2);
      let link: [number, number] | null = null;
      for (const a of aCells) {
        for (const b of bCells) {
          if (a !== b && sees(a, b)) {
            link = [a, b];
            break;
          }
        }
        if (link) break;
      }
      if (!link) continue;
      const [a, b] = link;

      const eliminations = eliminateFromCellsSeeingBoth(state, x, p1, p2);
      if (eliminations) {
        return {
          strategyId: 'w-wing',
          eliminations,
          context: {
            cells: [p1, p2, a, b],
            lines: runsOf(eliminations.map((e) => e.index)),
          },
        };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** All empty bivalue cells (exactly two candidates), row-major. */
function bivalueCells(state: SolveState): number[] {
  const out: number[] = [];
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] === 0 && popcount(state.candidates[i]) === 2) out.push(i);
  }
  return out;
}

/**
 * Cells conjugate to `cell` on `digit`: cells sharing a unit with `cell` where
 * `cell` and that other cell are the only two candidates for `digit` in that
 * unit (a strong link on `digit`).
 */
function strongLinksFor(state: SolveState, digit: number, cell: number): number[] {
  const out: number[] = [];
  for (const unit of UNITS) {
    if (!unit.includes(cell)) continue;
    const candidates: number[] = [];
    for (const other of unit) {
      if (state.grid[other] === 0 && state.candidates[other] & bitOf(digit)) {
        candidates.push(other);
      }
    }
    if (candidates.length !== 2) continue;
    if (candidates[0] !== cell && candidates[1] !== cell) continue;
    out.push(candidates[0] === cell ? candidates[1] : candidates[0]);
  }
  return out;
}

/**
 * Eliminates `digit` from every empty cell that sees both `a` and `b`.
 * Returns null when nothing would be removed.
 */
function eliminateFromCellsSeeingBoth(
  state: SolveState,
  digit: number,
  a: number,
  b: number,
): Array<{ index: number; digits: number[] }> | null {
  const eliminations: Array<{ index: number; digits: number[] }> = [];
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] !== 0 || i === a || i === b) continue;
    if (state.candidates[i] & bitOf(digit) && sees(i, a) && sees(i, b)) {
      eliminations.push({ index: i, digits: [digit] });
    }
  }
  return eliminations.length > 0 ? eliminations : null;
}

/**
 * XYZ-Wing elimination: cells that see the pivot AND both pincers cannot hold
 * `z`. (A cell seeing only one pincer may still hold `z`.)
 */
function eliminateFromCellsSeeingTriple(
  state: SolveState,
  z: number,
  pivot: number,
  p1: number,
  p2: number,
): Array<{ index: number; digits: number[] }> | null {
  const eliminations: Array<{ index: number; digits: number[] }> = [];
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] !== 0 || i === pivot || i === p1 || i === p2) continue;
    if (state.candidates[i] & bitOf(z) && sees(i, pivot) && sees(i, p1) && sees(i, p2)) {
      eliminations.push({ index: i, digits: [z] });
    }
  }
  return eliminations.length > 0 ? eliminations : null;
}
