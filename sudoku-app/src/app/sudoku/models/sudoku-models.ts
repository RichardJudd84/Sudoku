export type CellValue = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type InputMode = 'VALUE' | 'POSSIBLE_VALUES' | 'PUZZLE';

/**
 * One candidate slot of a cell's pencil-mark grid, on the paper model:
 *
 * - `null` — untouched: the player hasn't written anything there (the fresh-
 *   board default; paper starts blank).
 * - `true` — the player wrote the digit as a candidate.
 * - `false` — the player struck the digit through (by hand, or by auto-
 *   elimination when a digit is placed — which strikes written slots only,
 *   never writes into blank ones).
 *
 * The tap cycle in notes mode walks `null → true → false → null`: write,
 * strike, erase. `null` serialises to JSON fine, so the persisted shape needs
 * no envelope change; saves from the boolean eras (all-false whitelist,
 * all-alive) migrate on load via `migrateLegacyCandidates`.
 */
export type CandidateMark = true | false | null;

export type IPossibleValues = {
  [key in CellValue]: CandidateMark;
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
  /**
   * Digits the keypad's check mode suggests for a `needsCheck` cell: the
   * scan's weak guess first (the cell's own value), then the runner-up the
   * recognizer recorded as the closest competing digit. Purely suggestive —
   * the check-mode pad offers every digit — and spent (cleared) with the flag
   * when the user gives an explicit answer. Optional, like `needsCheck`.
   */
  checkCandidates?: CellValue[];
  /**
   * The cell's correct value: the puzzle's solution digit, stamped onto every
   * cell when the validated puzzle is saved (the new-puzzle view), or derived
   * lazily in the solve view for saves from before the field existed. The
   * solve view's wrong-entry marking (the settings menu's toggle, and any
   * open hint card) compares placed entries against it. Optional, like
   * `needsCheck`: saves from before the field existed load unchanged.
   */
  solution?: CellValue;
}

export type SudokuPuzzle = ISudokuCell[][];
