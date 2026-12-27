export type CellValue = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type InputMode = 'VALUE' | 'POSSIBLE_VALUES' | 'PUZZLE';

export type IPossibleValues = {
  [key in CellValue]: boolean;
};

export interface ISudokuCell {
  value?: CellValue | null;
  possibleValues: IPossibleValues;
  readonly: boolean;
}

export type SudokuPuzzle = ISudokuCell[][];
