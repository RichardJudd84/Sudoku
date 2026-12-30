import { Injectable } from '@angular/core';
import {
  SudokuPuzzle,
  ISudokuCell,
  CellValue,
  IPossibleValues,
} from '../../sudoku/models/sudoku-models';
import { cellValues } from '../../sudoku/models/sudoku-constants';

@Injectable({
  providedIn: 'root',
})
export class SudokuBuilder {
  getNewPuzzle() {
    const sudokuPuzzle: SudokuPuzzle = [];
    for (let x = 0; x < 9; x++) {
      const row: ISudokuCell[] = [];
      for (let y = 0; y < 9; y++) {
        row.push(this.getNewCell());
      }
      sudokuPuzzle.push(row);
    }

    return sudokuPuzzle;
  }

  getNewCell(cellValue?: CellValue): ISudokuCell {
    return {
      value: cellValue ?? null,
      readonly: !!cellValue,
      needsCheck: false,
      // Every candidate starts alive: an unmarked digit is a candidate, and
      // ruling one out — marking it off, or auto-elimination when a digit is
      // placed — is the explicit act. (Saves from before this flip carry
      // all-false sets and migrate in SudokuDataProvider.)
      possibleValues: freshCandidates(),
    };
  }
}

function freshCandidates(): IPossibleValues {
  const values = {} as IPossibleValues;
  for (const value of cellValues) {
    values[value] = true;
  }
  return values;
}
