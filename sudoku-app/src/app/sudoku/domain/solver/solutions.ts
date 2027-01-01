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
  return searchSolutions(puzzle, limit);
}

/**
 * The puzzle's solution — the unique completion its clues pin down — as a
 * 9×9 grid of digits 1..9, or `null` when the board does not have exactly
 * one: no solution, more than one (ambiguous), or a repeated given. The
 * search runs with the counter's limit of two, so it stops the moment a
 * second completion shows up — an ambiguous board pays for one extra branch,
 * not the whole tree.
 *
 * The solve view stamps the solution onto the puzzle's cells (`solution`
 * field) to check the player's entries against it; the same grid the
 * validity gate proves unique is the one worth storing.
 *
 * Pure: the input puzzle is only read, never mutated.
 */
export function findUniqueSolution(puzzle: SudokuPuzzle): number[][] | null {
  const collected: Uint8Array[] = [];
  const count = searchSolutions(puzzle, 2, (grid) => collected.push(grid));
  if (count !== 1 || collected.length === 0) {
    return null;
  }
  const first = collected[0];
  const solution: number[][] = [];
  for (let row = 0; row < 9; row++) {
    const line: number[] = [];
    for (let col = 0; col < 9; col++) {
      line.push(first[row * 9 + col]);
    }
    solution.push(line);
  }
  return solution;
}

/** The shared search: counts the completions up to `limit`, handing every
 *  solution found to `collect` (a copy of the grid — the search's working
 *  grid keeps mutating as it backtracks) when given. */
function searchSolutions(
  puzzle: SudokuPuzzle,
  limit: number,
  collect?: (grid: Uint8Array) => void,
): number {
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
      // A copy, not the working grid: it keeps mutating as the search
      // backtracks, and every solution found is worth keeping when the
      // caller collects them (findUniqueSolution).
      if (collect) collect(grid.slice());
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
