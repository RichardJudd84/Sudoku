import { Injectable } from '@angular/core';
import { SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { CellConflicts, findConflicts } from '../../sudoku/domain/validation';

/**
 * The app's access point to puzzle validation, delegating to the pure rules in
 * `sudoku/domain/validation`. Stateless by design: validation is derived
 * state — recomputed from the puzzle whenever it changes and never persisted,
 * so saved games need no migration.
 *
 * Only conflict detection lives here (a placed digit repeated in a row,
 * column, or box). Solvability/uniqueness is out of scope: the technique-set
 * solver in `sudoku/domain/solver` rates a puzzle's difficulty (via
 * `core/services/sudoku-difficulty`), but it makes no solvability claim —
 * "stuck" means the technique set is exhausted, not that the puzzle has no
 * solution.
 */
@Injectable({
  providedIn: 'root',
})
export class SudokuValidator {
  /**
   * The conflicting cells — each mapped to the units it violates — keyed by
   * cell index (`row * 9 + col`, row-major). Empty when the puzzle is
   * consistent.
   */
  findConflicts(puzzle: SudokuPuzzle): Map<number, CellConflicts> {
    return findConflicts(puzzle);
  }
}
