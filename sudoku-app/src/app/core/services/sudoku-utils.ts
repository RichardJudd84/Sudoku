import { Injectable } from '@angular/core';
import { CellValue, IPossibleValues, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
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

  /** Stamps a solved grid's digits onto the puzzle's cells as each cell's
   *  `solution` — the correct value the solve view's wrong-entry marking
   *  (the settings toggle, and any open hint card) compares placed entries
   *  against. In place, like `resetGame`: the solve view's next autosave
   *  persists it. Every cell gets a digit — a solution fills the whole
   *  board, givens and blanks alike. */
  stampSolution(sudokuPuzzle: SudokuPuzzle, solution: number[][]) {
    sudokuPuzzle.forEach((row, r) => {
      row.forEach((cell, c) => {
        cell.solution = String(solution[r][c]) as CellValue;
      });
    });
  }
}
