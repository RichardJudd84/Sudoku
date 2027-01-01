import { SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { findConflicts, isWrongEntry } from '../../sudoku/domain/validation';

/**
 * The completion gate behind the solve view's automatic celebration: when the
 * player fills the last cell, the finished board is validated before anything
 * is celebrated — solved, or so close.
 *
 * - **Solved** — the board is full and valid: on a stamped board every entry
 *   matches the stored solution (saved puzzles have exactly one, so a full
 *   valid grid *is* the solution); on a save with no derivable solution the
 *   conflict check is the whole validity gate.
 * - **Invalid** — the board is full but carries wrong entries: a stamp compares
 *   against the stored solution (conflicts are wrong entries — the solution is
 *   conflict-free, so a conflicting board always carries at least one), and an
 *   unstamped save falls back to the conflict check alone.
 *
 * Pure functions only (no injectable) — like `assessHints` and `rateTier`,
 * completion is derived state, computed from the board on every placed-value
 * edit and never cached.
 */

export type CompletionStatus = 'solved' | 'invalid';

export interface CompletionAssessment {
  status: CompletionStatus;
  /** The card's message: the celebration on a solved board, the note naming
   *  how many entries are wrong otherwise. */
  message: string;
}

/**
 * Assesses the player's board for completion: `null` while the board is
 * unfinished (nothing to celebrate yet), the assessment once every cell holds
 * a value.
 */
export function assessCompletion(puzzle: SudokuPuzzle): CompletionAssessment | null {
  if (puzzle.length === 0) {
    return null;
  }

  // Completion first: a board with a hole is a work in progress, not a verdict.
  const filled = puzzle.every((row) => row.every((cell) => cell.value));
  if (!filled) {
    return null;
  }

  // Validity — the same single check the hint engine gates on: an entry that
  // differs from the cell's stored solution is wrong, and the solution is
  // conflict-free, so a conflicting board always carries at least one wrong
  // entry. A save with no derivable solution (a legacy board the solve view
  // could not derive) marks nothing against a solution that does not exist —
  // there the conflict check is the whole validity gate.
  const stamped = puzzle.some((row) => row.some((cell) => cell.solution != null));
  if (stamped) {
    const wrong = puzzle.reduce(
      (count, row) => count + row.filter((cell) => isWrongEntry(cell)).length,
      0,
    );
    if (wrong > 0) {
      return { status: 'invalid', message: invalidMessage(wrong) };
    }
    // Full and matching the solution everywhere: the unique solution itself.
    return { status: 'solved', message: SOLVED_MESSAGE };
  }

  const conflicts = findConflicts(puzzle).size;
  if (conflicts > 0) {
    return { status: 'invalid', message: invalidMessage(conflicts) };
  }
  return { status: 'solved', message: SOLVED_MESSAGE };
}

const SOLVED_MESSAGE = 'Well done!';

function invalidMessage(count: number): string {
  return count === 1 ? '1 mistake.' : `${count} mistakes.`;
}
