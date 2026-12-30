import {
  SolveState,
  TechniqueStep,
  bitOf,
  boxOf,
  colOf,
  combinations,
  idxOf,
  sees,
  runsOf,
  ROWS,
  COLS,
} from '../board';

/**
 * A clean fish of size `k` (2 = X-Wing, 3 = Swordfish, 4 = Jellyfish): `k` base
 * rows whose candidates for a digit are all confined to exactly `k` cover
 * columns. The digit must occupy one cell per base row inside those columns, so
 * it is removed from every other cell of the cover columns.
 *
 * Soundness: if a cover-column cell outside the base rows held the digit, each
 * base row would be forced into the remaining `k - 1` cover columns — `k` rows
 * into `k - 1` columns, so two rows would collide in one column. Hence the
 * elimination. (Each base row needs at least one candidate for this to hold.)
 */
export function findFish(state: SolveState, k: number, strategyId: string): TechniqueStep | null {
  for (let digit = 1; digit <= 9; digit++) {
    // Candidate columns per row for this digit.
    const colsByRow: number[][] = Array.from({ length: 9 }, () => []);
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const i = idxOf(r, c);
        if (state.grid[i] === 0 && state.candidates[i] & bitOf(digit)) {
          colsByRow[r].push(c);
        }
      }
    }

    for (const rowPick of combinations(9, k)) {
      const baseRows = new Set(rowPick);
      let valid = true;
      const coverCols = new Set<number>();
      for (const r of rowPick) {
        if (colsByRow[r].length === 0) {
          valid = false; // a base row with no candidate cannot hold the digit
          break;
        }
        for (const c of colsByRow[r]) coverCols.add(c);
      }
      if (!valid || coverCols.size !== k) continue;

      const eliminations: Array<{ index: number; digits: number[] }> = [];
      for (const c of coverCols) {
        for (let r = 0; r < 9; r++) {
          if (baseRows.has(r)) continue;
          const i = idxOf(r, c);
          if (state.grid[i] === 0 && state.candidates[i] & bitOf(digit)) {
            eliminations.push({ index: i, digits: [digit] });
          }
        }
      }
      if (eliminations.length > 0) {
        // The pattern: the base rows' candidate cells for the digit (all inside
        // the cover columns), bordered by the base rows and the cover columns.
        const patternCells: number[] = [];
        for (const r of rowPick) {
          for (const c of colsByRow[r]) patternCells.push(idxOf(r, c));
        }
        return {
          strategyId,
          eliminations,
          context: {
            cells: patternCells,
            units: [...rowPick.map((r) => ROWS[r]), ...[...coverCols].map((c) => COLS[c])],
            lines: runsOf(eliminations.map((e) => e.index)),
          },
        };
      }
    }
  }
  return null;
}

/**
 * Finned X-Wing.
 *
 * FLAGGED FOR REVIEW — the fin elimination is the easiest pattern to mis-state.
 * Rule implemented here: two base rows; the top row's candidates for the digit
 * are the two cover columns plus one extra cell (the "fin") that shares a box
 * with one cover-column cell of that row, and the bottom row is a clean pair in
 * the two cover columns. A cell is eliminated when it is covered in *both*
 * branches of the fin: the fin-is-the-digit branch (cells seeing the fin) and
 * the fin-is-not branch (the underlying X-Wing's cover-column eliminations).
 * That is, a cell seeing the fin AND sitting in a cover column outside the base
 * rows. This is sound but conservative; a reference solver may find more.
 */
export function findFinnedXWing(state: SolveState): TechniqueStep | null {
  for (let digit = 1; digit <= 9; digit++) {
    const colsByRow: number[][] = Array.from({ length: 9 }, () => []);
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const i = idxOf(r, c);
        if (state.grid[i] === 0 && state.candidates[i] & bitOf(digit)) {
          colsByRow[r].push(c);
        }
      }
    }

    for (const [top, bottom] of pairs(9)) {
      // Bottom row: a clean pair in two columns.
      if (colsByRow[bottom].length !== 2) continue;
      const [bc1, bc2] = colsByRow[bottom];

      // Top row: exactly the two cover columns plus one fin cell.
      const topCols = colsByRow[top];
      if (topCols.length !== 3) continue;
      if (!(topCols.includes(bc1) && topCols.includes(bc2))) continue;
      const finCol = topCols.find((c) => c !== bc1 && c !== bc2);
      if (finCol === undefined) continue;

      const finIdx = idxOf(top, finCol);
      // The fin must share a box with one of the top row's cover-column cells.
      const finBox = boxOf(finIdx);
      const sharesBox = boxOf(idxOf(top, bc1)) === finBox || boxOf(idxOf(top, bc2)) === finBox;
      if (!sharesBox) continue;

      // Eliminate cells that see the fin AND lie in a cover column outside the base rows.
      const eliminations: Array<{ index: number; digits: number[] }> = [];
      for (const c of [bc1, bc2]) {
        for (let r = 0; r < 9; r++) {
          if (r === top || r === bottom) continue;
          const i = idxOf(r, c);
          if (state.grid[i] === 0 && state.candidates[i] & bitOf(digit) && sees(i, finIdx)) {
            eliminations.push({ index: i, digits: [digit] });
          }
        }
      }
      if (eliminations.length > 0) {
        return {
          strategyId: 'finned-x-wing',
          eliminations,
          context: {
            // The pattern: the top row's three candidates (the two corners plus
            // the fin) and the bottom row's clean pair, bordered by the two base
            // rows and the two cover columns.
            cells: [idxOf(top, bc1), idxOf(top, bc2), finIdx, idxOf(bottom, bc1), idxOf(bottom, bc2)],
            units: [ROWS[top], ROWS[bottom], COLS[bc1], COLS[bc2]],
            lines: runsOf(eliminations.map((e) => e.index)),
          },
        };
      }
    }
  }
  return null;
}

/**
 * Sashimi X-Wing.
 *
 * FLAGGED FOR REVIEW — see the note on `findFinnedXWing`. Rule implemented
 * here: the X-Wing shape with one base cell "eaten" (resolved to another digit,
 * so it is not a candidate). The top row keeps both cover-column candidates;
 * the bottom row keeps only one (its other corner is eaten). Because the bottom
 * row is then forced into its single candidate, the digit is also removed from
 * cells that see both the eaten corner and the top row's candidate above it —
 * the elimination a human reads off the eaten-corner pattern. Sound but
 * conservative; in a solver that runs hidden singles first this is often
 * subsumed, so it rarely fires.
 */
export function findSashimiXWing(state: SolveState): TechniqueStep | null {
  for (let digit = 1; digit <= 9; digit++) {
    const cellsByRow: number[][] = Array.from({ length: 9 }, () => []);
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const i = idxOf(r, c);
        if (state.grid[i] === 0 && state.candidates[i] & bitOf(digit)) {
          cellsByRow[r].push(i);
        }
      }
    }

    for (const [top, bottom] of pairs(9)) {
      const topCells = cellsByRow[top];
      const bottomCells = cellsByRow[bottom];
      // Bottom row: exactly one candidate (the other corner is eaten).
      if (bottomCells.length !== 1) continue;
      // Top row: exactly two candidates.
      if (topCells.length !== 2) continue;

      const topCols = topCells.map(colOf);
      const bottomCol = colOf(bottomCells[0]);
      // The bottom candidate must share a column with one top candidate, and the
      // eaten corner is the top candidate's other column on the bottom row.
      const sharedTop = topCells.find((i) => colOf(i) === bottomCol);
      if (sharedTop === undefined) continue;
      const otherTopCol = topCols.find((c) => c !== bottomCol);
      if (otherTopCol === undefined) continue;
      const eatenIdx = idxOf(bottom, otherTopCol);
      // The eaten corner must actually be resolved (filled) — that is what makes
      // it "eaten" rather than merely absent.
      if (state.grid[eatenIdx] === 0) continue;

      // Eliminate the digit from cells that see both the eaten corner and the
      // top-row cell above it (same cover column as the eaten corner).
      const aboveEaten = idxOf(top, otherTopCol);
      const eliminations: Array<{ index: number; digits: number[] }> = [];
      for (let i = 0; i < 81; i++) {
        if (state.grid[i] !== 0 || i === eatenIdx || i === aboveEaten) continue;
        if (state.candidates[i] & bitOf(digit) && sees(i, eatenIdx) && sees(i, aboveEaten)) {
          eliminations.push({ index: i, digits: [digit] });
        }
      }
      if (eliminations.length > 0) {
        return {
          strategyId: 'sashimi-x-wing',
          eliminations,
          context: {
            // The pattern: the top row's two candidates, the bottom row's one
            // (surviving) candidate, and the filled eaten corner — bordered by
            // the two base rows and the two cover columns.
            cells: [...topCells, ...bottomCells, eatenIdx],
            units: [ROWS[top], ROWS[bottom], COLS[bottomCol], COLS[otherTopCol]],
            lines: runsOf(eliminations.map((e) => e.index)),
          },
        };
      }
    }
  }
  return null;
}

/** Every unordered pair of distinct indices from `0..n-1`. */
function pairs(n: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) out.push([a, b]);
  }
  return out;
}
