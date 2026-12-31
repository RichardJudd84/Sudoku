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
      // A fresh page: every candidate slot starts blank (`null`) — the player
      // writes candidates and strikes them through with the pencil. (Saves
      // from the boolean eras migrate in SudokuDataProvider.)
      possibleValues: freshCandidates(),
    };
  }
}

function freshCandidates(): IPossibleValues {
  const values = {} as IPossibleValues;
  for (const value of cellValues) {
    values[value] = null;
  }
  return values;
}
