import { Injectable } from '@angular/core';
import { IPossibleValues, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { clearAllMarks } from '../../sudoku/domain/notes';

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

  /** Blanks every candidate slot — a reset is a fresh page: the player's work
   *  (written candidates and strikes alike) is cleared, exactly like starting
   *  from a blank puzzle sheet. */
  resetPossibleValues(possibleValues: IPossibleValues) {
    clearAllMarks(possibleValues);
  }
}
