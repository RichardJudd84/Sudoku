import { CellValue, ISudokuCell, SudokuPuzzle } from '../models/sudoku-models';

/**
 * Wrong-entry detection: a cell whose placed digit differs from the cell's
 * stored solution (the `solution` field stamped onto the puzzle when it was
 * validated and saved).
 *
 * Pure domain rule — no Angular, no state. A cell is only wrong when it has
 * BOTH a placed value and a stored solution to compare against: a save that
 * carries no solutions (pre-solution saves the solve view could not derive)
 * simply marks nothing. Pencil marks are never checked — placed values only,
 * like conflicts.
 */
export function isWrongEntry(cell: ISudokuCell): boolean {
  return cell.value != null && cell.solution != null && cell.value !== cell.solution;
}

/** A unit of the board — a row, a column, or a 3×3 box — in which a digit is
 *  repeated. */
export type SudokuUnit = 'row' | 'column' | 'box';

/** The units in which one cell conflicts with another. */
export type CellConflicts = ReadonlySet<SudokuUnit>;

/**
 * Conflict detection: finds every cell whose placed digit repeats another
 * cell's digit in the same row, column, or 3×3 box.
 *
 * Pure domain rule — no Angular, no state. Pencil marks are suggestions, not
 * claims, so only placed `value`s are validated. The result is keyed by cell
 * index (`row * 9 + col`, row-major) so callers can map entries back to cells;
 * a cell appears only when it actually conflicts, and every unit it violates
 * is reported (a digit repeated in both its row and its box lists both).
 */
export function findConflicts(puzzle: SudokuPuzzle): Map<number, CellConflicts> {
  const conflicts = new Map<number, Set<SudokuUnit>>();

  const mark = (row: number, col: number, unit: SudokuUnit): void => {
    const index = row * 9 + col;
    const existing = conflicts.get(index);
    if (existing) {
      existing.add(unit);
    } else {
      conflicts.set(index, new Set<SudokuUnit>([unit]));
    }
  };

  /** Collects each digit's positions within one unit (a row, column, or box in
   *  reading order) and marks every cell holding a repeated digit as
   *  conflicting in `unit`. `locate` maps a position back to its board
   *  coordinates. */
  const scan = (
    cells: readonly (ISudokuCell | undefined)[],
    unit: SudokuUnit,
    locate: (position: number) => [number, number],
  ): void => {
    const positionsByValue = new Map<CellValue, number[]>();
    for (let position = 0; position < cells.length; position++) {
      const value = cells[position]?.value;
      if (!value) {
        continue;
      }
      const positions = positionsByValue.get(value);
      if (positions) {
        positions.push(position);
      } else {
        positionsByValue.set(value, [position]);
      }
    }
    for (const positions of positionsByValue.values()) {
      if (positions.length > 1) {
        for (const position of positions) {
          const [row, col] = locate(position);
          mark(row, col, unit);
        }
      }
    }
  };

  for (let row = 0; row < puzzle.length; row++) {
    scan(puzzle[row], 'row', (col) => [row, col]);
  }
  const width = puzzle[0]?.length ?? 0;
  for (let col = 0; col < width; col++) {
    scan(
      puzzle.map((row) => row[col]),
      'column',
      (row) => [row, col],
    );
  }
  for (let boxRow = 0; boxRow < 3; boxRow++) {
    for (let boxCol = 0; boxCol < 3; boxCol++) {
      const cells: (ISudokuCell | undefined)[] = [];
      for (let r = boxRow * 3; r < boxRow * 3 + 3; r++) {
        for (let c = boxCol * 3; c < boxCol * 3 + 3; c++) {
          cells.push(puzzle[r]?.[c]);
        }
      }
      scan(cells, 'box', (position) => [
        boxRow * 3 + Math.floor(position / 3),
        boxCol * 3 + (position % 3),
      ]);
    }
  }

  return conflicts;
}
