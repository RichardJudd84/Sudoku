import { Injectable } from '@angular/core';
import { IPossibleValues, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { markAllCandidates } from '../../sudoku/domain/notes';

@Injectable({
  providedIn: 'root',
})
export class SudokuUtils {
  resetGame(sudokuPuzzle: SudokuPuzzle) {
    sudokuPuzzle.forEach((row) => {
      row.forEach((cell) => {
        if (!cell.readonly) {
          cell.value = undefined;
          this.resetPossibleValues(cell.possibleValues);
        }
      });
    });
  }

  /** Restores every candidate to alive — the fresh-board default. A reset
   *  clears the player's work, including the eliminations they made by hand
   *  or that auto-elimination made for them. */
  resetPossibleValues(possibleValues: IPossibleValues) {
    markAllCandidates(possibleValues);
  }
}
