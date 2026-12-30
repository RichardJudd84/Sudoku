export type CellValue = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type InputMode = 'VALUE' | 'POSSIBLE_VALUES' | 'PUZZLE';

export type IPossibleValues = {
  [key in CellValue]: boolean;
};

/**
 * The pencil-mark (candidate) sets. A slot is **alive** (`true`) while the
 * digit is still a candidate for the cell, and **eliminated** (`false`) once
 * ruled out — a fresh board carries every candidate alive, and eliminating
 * (marking off by hand, or auto-elimination when a digit is placed) is the
 * explicit act. Saves from before this flip carry all-false sets on untouched
 * cells; `migrateLegacyCandidates` restores them on load.
 */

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
  /**
   * Digits the check picker suggests for a `needsCheck` cell: the scan's weak
   * guess first (the cell's own value), then the runner-up the recognizer
   * recorded as the closest competing digit. Purely suggestive — the picker
   * offers every digit — and spent (cleared) with the flag when the user makes
   * an explicit choice. Optional, like `needsCheck`.
   */
  checkCandidates?: CellValue[];
}

export type SudokuPuzzle = ISudokuCell[][];
