export type CellValue = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type InputMode = 'VALUE' | 'POSSIBLE_VALUES' | 'PUZZLE';

export type IPossibleValues = {
  [key in CellValue]: boolean;
};

export interface ISudokuCell {
  value?: CellValue | null;
  possibleValues: IPossibleValues;
  readonly: boolean;
  /**
   * Set by a scan when the recognized clue could not be read with confidence:
   * the cell shows a marker prompting the user to check it. Optional, so saved
   * games from before the field existed load unchanged. Cleared when the user
   * edits the cell (their entry supersedes the guess).
   */
  needsCheck?: boolean;
}

export type SudokuPuzzle = ISudokuCell[][];
