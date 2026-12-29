import { SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { BoardTier } from '../../sudoku/models/strategy';
import { findConflicts } from '../../sudoku/domain/validation';
import { countSolutions } from '../../sudoku/domain/solver/solutions';
import { rateTier } from './sudoku-difficulty';

/**
 * The smallest number of givens a valid puzzle can have: **17**. There is no
 * 16-clue Sudoku — proven by exhaustive computer search (McGuire, Tugemann &
 * Civario, *"There Is No 16-Clue Sudoku"*, 2012, closing a question open
 * since the 1970s); 17-clue puzzles exist (34,361 essentially different
 * ones). So a conflict-free board with fewer than 17 clues **cannot** have a
 * unique solution — the verdict is certain without any search, which is why
 * `assessPuzzle` uses it as a fast path before the (still cheap, but not
 * free) solution count runs.
 */
export const MIN_CLUES = 17;

/** Where a board stands as a puzzle:
 *
 * - `conflicting` — a digit repeats in a row, column, or box (the board
 *   marks the cells live; `conflicts` counts them);
 * - `too-few` — fewer than [`MIN_CLUES`][MIN_CLUES] clues: not necessarily
 *   wrong, but certainly not yet a valid puzzle (the theorem above);
 * - `ambiguous` — more than one solution: the clues don't pin the board down;
 * - `no-solution` — no completion exists (the clues contradict deeper than
 *   any repeated digit shows);
 * - `unique` — exactly one solution: a valid puzzle, rated with `rateTier` —
 *   `'Beyond Expert'` when the technique set cannot finish it (the puzzle is
 *   still valid; the rating only says it is harder than the guide teaches).
 */
export type PuzzleStatus = 'conflicting' | 'too-few' | 'ambiguous' | 'no-solution' | 'unique';

export interface PuzzleAssessment {
  status: PuzzleStatus;
  /** Clues placed (digits on the board, given or typed). */
  clues: number;
  /** Cells marked by `findConflicts` — only meaningful for `conflicting`. */
  conflicts: number;
  /** The difficulty rating — set for every `unique` board the technique set
   *  can finish, and `'Beyond Expert'` for a unique board it cannot; `null`
   *  for an already-solved board (nothing to rate) or a non-unique one. */
  tier: BoardTier | null;
}

/**
 * The live validity assessment behind the new-puzzle view: conflicts first
 * (the cheapest, and the marks already say it), then the 17-clue theorem (a
 * certain verdict with no search), then the ground-truth solution count —
 * and only a uniquely-solvable board gets rated.
 *
 * Pure like `rateTier`: derived state, recomputed from the puzzle on every
 * change and never cached. The cost profile matches the rating's — the
 * search runs only once a board has enough clues to be a candidate puzzle,
 * and counts stop at two solutions (see `countSolutions`), so the whole
 * assessment is cheap enough to run on every placed-value edit.
 */
export function assessPuzzle(puzzle: SudokuPuzzle): PuzzleAssessment {
  const clues = puzzle.flat().filter((cell) => cell.value != null).length;
  const conflicts = findConflicts(puzzle).size;
  if (conflicts > 0) {
    return { status: 'conflicting', clues, conflicts, tier: null };
  }
  if (clues < MIN_CLUES) {
    return { status: 'too-few', clues, conflicts, tier: null };
  }
  const solutions = countSolutions(puzzle);
  if (solutions === 0) {
    return { status: 'no-solution', clues, conflicts, tier: null };
  }
  if (solutions > 1) {
    return { status: 'ambiguous', clues, conflicts, tier: null };
  }
  return { status: 'unique', clues, conflicts, tier: rateTier(puzzle) };
}
