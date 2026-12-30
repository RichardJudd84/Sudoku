import { CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../models/sudoku-models';
import { cellValues } from '../models/sudoku-constants';

/**
 * The pencil-mark (notes) rules.
 *
 * Candidate semantics: a candidate slot is **alive** (`true`) while the digit
 * is still a candidate for the cell, and **eliminated** (`false`) once the
 * digit has been ruled out — so a fresh board carries every candidate alive,
 * and eliminating is the explicit act (a manual mark-off, or auto-elimination
 * when a digit is placed). These are pure rules — no Angular, no state.
 */

/** Marks every candidate alive again — the fresh-board default. Mutates in
 *  place. */
export function markAllCandidates(possibleValues: IPossibleValues): void {
  for (const value of cellValues) {
    possibleValues[value] = true;
  }
}

/** True when no candidate in the set is alive. */
export function hasNoCandidates(possibleValues: IPossibleValues): boolean {
  return cellValues.every((value) => !possibleValues[value]);
}

/** Removes `digit` from the candidate set of every cell in the row, column,
 *  and box that `(row, col)` occupies — a placed digit can never again be a
 *  candidate in a unit it occupies. The source cell itself is included: its
 *  own candidate list is meaningless while it holds a value, and dropping the
 *  digit there too keeps the board self-consistent if the value is cleared
 *  again. Mutates in place; malformed rows/cells are skipped, never thrown on. */
export function eliminateDigitInUnits(
  puzzle: SudokuPuzzle,
  row: number,
  col: number,
  digit: CellValue,
): void {
  const eliminate = (r: number, c: number): void => {
    const cell: ISudokuCell | undefined = puzzle[r]?.[c];
    if (cell?.possibleValues) {
      cell.possibleValues[digit] = false;
    }
  };
  for (let i = 0; i < 9; i++) {
    eliminate(row, i);
    eliminate(i, col);
  }
  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;
  for (let r = boxRow; r < boxRow + 3; r++) {
    for (let c = boxCol; c < boxCol + 3; c++) {
      eliminate(r, c);
    }
  }
}

/** Restores the fresh candidate set (every candidate alive) on every empty
 *  cell whose candidates are all eliminated.
 *
 *  Saves from before candidates defaulted on carry all-false sets on their
 *  untouched cells; under the new semantics that reads as "every candidate
 *  eliminated" — an impossible state for a cell the player never touched —
 *  so it is restored to a fresh set on load. Cells with a placed value are
 *  left alone (their candidate set is meaningless), and so are partially
 *  marked cells: under the old semantics a marked digit was `true` and under
 *  the new one an alive candidate is `true`, so a deliberate old-style
 *  shortlist survives the migration exactly as the player left it. */
export function migrateLegacyCandidates(puzzle: SudokuPuzzle): void {
  if (!Array.isArray(puzzle)) {
    return;
  }
  for (const row of puzzle) {
    if (!Array.isArray(row)) {
      continue;
    }
    for (const cell of row) {
      if (!cell || cell.value != null || !cell.possibleValues) {
        continue;
      }
      if (hasNoCandidates(cell.possibleValues)) {
        markAllCandidates(cell.possibleValues);
      }
    }
  }
}