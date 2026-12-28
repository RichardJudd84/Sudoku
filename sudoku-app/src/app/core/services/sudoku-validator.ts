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
 * column, or box). Solvability/uniqueness is deliberately out of scope — the
 * app has no solver.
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
