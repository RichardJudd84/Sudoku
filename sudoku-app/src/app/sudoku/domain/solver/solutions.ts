import { SudokuPuzzle } from '../../models/sudoku-models';
import { ALL_DIGITS, bitOf, boxOf, colOf, idxOf, popcount, rowOf } from './board';

/**
 * The ground-truth solution counter: how many completions a puzzle has,
 * stopping at `limit` (two by default — enough to tell "none", "exactly one"
 * and "more than one" apart, which is all the UI needs).
 *
 * Deliberately **not** built on the technique registry or `SolveState`:
 *
 * - The registry contains uniqueness techniques (unique rectangles,
 *   Bug-plus-one) that *assume* the puzzle is unique in order to eliminate —
 *   a validator of uniqueness has to be independent of that premise.
 * - `SolveState` is immutable (every application copies two 81-element
 *   arrays), which is right for the trace-keeping rating driver but wrong for
 *   a search that may visit thousands of nodes. This counter instead keeps
 *   three 9-entry unit masks (`rows`/`cols`/`boxes` of used digits) and a
 *   flat `Uint8Array` grid, mutating in place and undoing on the way back up:
 *   **zero allocation per node**. A cell's candidates are derived on the fly
 *   (`ALL_DIGITS` minus the three units' masks), so there is no candidate
 *   array to maintain at all.
 *
 * The search branches on the empty cell with the **fewest** candidates (MRV,
 * minimum-remaining-values), which collapses the tree far below a
 * left-to-right scan, and bails out the moment `limit` solutions are found.
 * Recursion depth is bounded at 81; the stack is native and frames are cheap.
 *
 * Pure: the input puzzle is only read, never mutated.
 */
export function countSolutions(puzzle: SudokuPuzzle, limit = 2): number {
  const grid = new Uint8Array(81); // 0 = empty, 1..9 placed
  const rows = new Uint16Array(9); // bit d-1 set = digit d used in the row
  const cols = new Uint16Array(9);
  const boxes = new Uint16Array(9);

  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const value = puzzle[row][col].value;
      if (value == null) continue;
      const digit = Number(value);
      const bit = bitOf(digit);
      const box = boxOf(idxOf(row, col));
      // A given that repeats in its row, column, or box makes the puzzle
      // unsolvable — zero solutions, no search needed.
      if (((rows[row] | cols[col] | boxes[box]) & bit) !== 0) return 0;
      grid[idxOf(row, col)] = digit;
      rows[row] |= bit;
      cols[col] |= bit;
      boxes[box] |= bit;
    }
  }

  let count = 0;

  const search = (): void => {
    // One pass over the empties: find the cell with the fewest candidates
    // (MRV). An empty cell with none means a dead end; no empties means the
    // board is a solution. A single-candidate cell is the best branch there
    // is, so the scan can stop at it.
    let best = -1;
    let bestMask = 0;
    let bestPop = 10;
    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0) continue;
      const mask = ALL_DIGITS & ~(rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)]);
      const pop = popcount(mask);
      if (pop === 0) return; // dead end: an empty cell nothing fits
      if (pop < bestPop) {
        best = i;
        bestMask = mask;
        bestPop = pop;
        if (pop === 1) break;
      }
    }
    if (best === -1) {
      count++;
      return;
    }

    // Try every candidate of the chosen cell, in place: set the digit and the
    // three unit bits, recurse, undo. No per-node allocation.
    const row = rowOf(best);
    const col = colOf(best);
    const box = boxOf(best);
    for (let digit = 1; digit <= 9; digit++) {
      const bit = bitOf(digit);
      if ((bestMask & bit) === 0) continue;
      grid[best] = digit;
      rows[row] |= bit;
      cols[col] |= bit;
      boxes[box] |= bit;

      search();

      rows[row] &= ~bit;
      cols[col] &= ~bit;
      boxes[box] &= ~bit;
      grid[best] = 0;

      if (count >= limit) return; // early exit: two is enough to know "many"
    }
  };

  search();
  return count;
}
