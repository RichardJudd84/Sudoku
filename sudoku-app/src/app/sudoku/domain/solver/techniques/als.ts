import {
  SolveState,
  TechniqueStep,
  bitOf,
  combinations,
  digitsOf,
  popcount,
  runsOf,
  sees,
} from '../board';

/**
 * ALS-XZ (Almost Locked Set — XZ).
 *
 * Two disjoint almost locked sets A and B — a set of n cells whose combined
 * candidates are exactly n + 1 digits — that share:
 *   - a restricted common digit X: every X candidate in A sees every X
 *     candidate in B;
 *   - another digit Z (the "strike" digit), present in both sets.
 *
 * Then every cell that sees all Z candidates in A and all Z candidates in B
 * cannot hold Z.
 *
 * Derivation: suppose such a cell T held Z. T sees every Z cell of A, so no
 * cell of A can hold Z; A's n cells then hold n distinct digits drawn from
 * A's n + 1 candidates minus Z — i.e. exactly all of them, X included. So A
 * contains X. By the same argument B contains X. The two X placements are in
 * disjoint sets whose X candidates see each other — two X's in one cell's
 * sight. Contradiction, so T cannot hold Z. ∎
 *
 * Scope: ALS sizes 2 and 3 cells (the pairs and triples that occur in real
 * puzzles); larger sets are rare and the enumeration would blow up. The two
 * sets must be disjoint (an overlap could put both X's on one cell).
 */
export function findAlsXz(state: SolveState): TechniqueStep | null {
  const alsList = almostLockedSets(state);
  if (alsList.length < 2) return null;

  for (let i = 0; i < alsList.length; i++) {
    for (let j = i + 1; j < alsList.length; j++) {
      const a = alsList[i];
      const b = alsList[j];

      // Disjoint sets only.
      const bSet = new Set(b.cells);
      if (a.cells.some((cell) => bSet.has(cell))) continue;

      const common = digitsOf(a.union & b.union);
      for (const x of common) {
        // X must be restricted: every X cell of A sees every X cell of B.
        if (!restrictedBetween(state, a, b, x)) continue;

        for (const z of common) {
          if (z === x) continue;
          const found = eliminateZ(state, a, b, z);
          if (found)
            return {
              strategyId: 'als-xz',
              eliminations: found,
              context: {
                cells: [...a.cells, ...b.cells],
                lines: runsOf(found.map((e) => e.index)),
              },
            };
        }
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Almost locked sets
// ---------------------------------------------------------------------------

interface AlmostLockedSet {
  /** The set's cells, row-major. */
  cells: number[];
  /** Union of the cells' candidate masks. */
  union: number;
}

/**
 * Every set of 2 or 3 empty cells whose combined candidates are exactly one
 * more than the cell count. Deterministic order: cell combinations in
 * ascending index order.
 *
 * Only cells with at most 4 candidates are considered: an ALS of `k` cells
 * holds exactly `k + 1` digits, so every member's mask is a subset of that
 * union and has at most `k` candidates. Without this filter the enumeration
 * (and the pairwise check in `findAlsXz`) would scan all C(81, 3) triples of
 * every state instead of just the sparse, candidate-poor cells that can
 * actually form an ALS.
 */
function almostLockedSets(state: SolveState): AlmostLockedSet[] {
  const out: AlmostLockedSet[] = [];

  const pool: number[] = [];
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] === 0 && popcount(state.candidates[i]) <= 4) pool.push(i);
  }

  for (const k of [2, 3]) {
    for (const pick of combinations(pool.length, k)) {
      const cells = pick.map((position) => pool[position]);
      let union = 0;
      for (const cell of cells) union |= state.candidates[cell];
      if (popcount(union) !== k + 1) continue;

      out.push({ cells, union });
    }
  }
  return out;
}

/** True when every X candidate of `a` sees every X candidate of `b`. */
function restrictedBetween(
  state: SolveState,
  a: AlmostLockedSet,
  b: AlmostLockedSet,
  x: number,
): boolean {
  for (const ca of a.cells) {
    if (!(state.candidates[ca] & bitOf(x))) continue;
    for (const cb of b.cells) {
      if (!(state.candidates[cb] & bitOf(x))) continue;
      if (!sees(ca, cb)) return false;
    }
  }
  return true;
}

/**
 * Eliminates `z` from every empty cell that sees all z cells of `a` and of
 * `b`. Returns null when nothing would be removed.
 */
function eliminateZ(
  state: SolveState,
  a: AlmostLockedSet,
  b: AlmostLockedSet,
  z: number,
): Array<{ index: number; digits: number[] }> | null {
  const zCells: number[] = [];
  for (const set of [a, b]) {
    for (const cell of set.cells) {
      if (state.candidates[cell] & bitOf(z)) zCells.push(cell);
    }
  }
  if (zCells.length === 0) return null;

  const found: Array<{ index: number; digits: number[] }> = [];
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] !== 0) continue;
    if (!(state.candidates[i] & bitOf(z))) continue;
    if (zCells.every((cell) => sees(i, cell))) {
      found.push({ index: i, digits: [z] });
    }
  }
  return found.length > 0 ? found : null;
}
