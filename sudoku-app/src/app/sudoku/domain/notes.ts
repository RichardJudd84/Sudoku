import { CandidateMark, IPossibleValues, SudokuPuzzle } from '../models/sudoku-models';
import { cellValues } from '../models/sudoku-constants';

/**
 * The pencil-mark (notes) rules — the paper model.
 *
 * A candidate slot is tri-state: `null` (untouched — nothing written),
 * `true` (the player wrote the digit as a candidate), `false` (the player
 * struck it through). A fresh board is 81 blank mark grids, exactly like
 * paper; writing, striking, and erasing are the player's explicit acts — the
 * board never touches the marks on its own. These are pure rules — no
 * Angular, no state.
 */

/** Blanks every candidate slot — the fresh-board and reset default (a fresh
 *  page). Mutates in place. */
export function clearAllMarks(possibleValues: IPossibleValues): void {
  for (const value of cellValues) {
    possibleValues[value] = null;
  }
}

/** True when every slot of the set carries a mark — `true` or `false`, never
 *  `null`. A pure-boolean cell is either from a save written before the
 *  tri-state model existed, or current-shape with every candidate written or
 *  struck (no blank slots left); a cell with at least one `null` needs no
 *  migration and is left alone. */
function isLegacyBooleanSet(possibleValues: IPossibleValues): boolean {
  return cellValues.every((value) => possibleValues[value] !== null);
}

/** Migrates saved candidate sets onto the tri-state paper model, in memory
 *  (the play view's next autosave persists the new shape). Per empty cell:
 *
 *  - A set carrying at least one `null` is current-shape — untouched.
 *  - An all-`false` set is an untouched cell — "nothing written" is what those
 *    cells always meant (the whitelist era's blank grid) → all `null`.
 *  - An all-`true` set is preserved as written: the whitelist era is the only
 *    model that ever shipped, and there `true` was only ever set by the
 *    player tapping a candidate — so an all-`true` cell means the player
 *    wrote all nine candidates (the app allows it, and the migration must not
 *    erase their work). A current-shape cell with all nine written is
 *    indistinguishable from it — and means the same thing, so both survive.
 *  - A mixed boolean set is a shortlist: `true → true` (the written candidates
 *    survive), `false → null` (absence is "no opinion"; computed truth fills
 *    it).
 *
 *  Cells with a placed value are left alone (their candidate set is
 *  meaningless), and malformed boards are skipped, never thrown on. */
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
      if (!isLegacyBooleanSet(cell.possibleValues)) {
        continue;
      }
      const marks: CandidateMark[] = cellValues.map((value) => cell.possibleValues[value]);
      if (!marks.includes(true)) {
        // all-false: an untouched cell — "nothing written", blank the grid
        clearAllMarks(cell.possibleValues);
      } else if (!marks.includes(false)) {
        // all-true: every candidate written — the player's work, preserved
      } else {
        // a shortlist: written candidates survive, absence becomes "no opinion"
        for (const value of cellValues) {
          cell.possibleValues[value] = cell.possibleValues[value] === true ? true : null;
        }
      }
    }
  }
}