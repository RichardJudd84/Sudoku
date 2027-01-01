import { CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../models/sudoku-models';
import { findConflicts, isWrongEntry } from './validation';

const noMarks = (): IPossibleValues => ({
  1: null,
  2: null,
  3: null,
  4: null,
  5: null,
  6: null,
  7: null,
  8: null,
  9: null,
});

/** A 9×9 board with digits placed at the given "row,col" positions. */
function puzzleWith(digits: Record<string, CellValue>): SudokuPuzzle {
  const puzzle: SudokuPuzzle = [];
  for (let row = 0; row < 9; row++) {
    const cells: ISudokuCell[] = [];
    for (let col = 0; col < 9; col++) {
      const value = digits[`${row},${col}`] ?? null;
      cells.push({ value, readonly: value !== null, possibleValues: noMarks() });
    }
    puzzle.push(cells);
  }
  return puzzle;
}

describe('findConflicts', () => {
  it('finds nothing on an empty board', () => {
    expect(findConflicts(puzzleWith({})).size).toBe(0);
    expect(findConflicts([]).size).toBe(0);
  });

  it('finds nothing when no digit repeats within a unit', () => {
    // six distinct digits across the top-left box: no row, column, or box
    // holds a repeat
    const puzzle = puzzleWith({
      '0,0': '1',
      '0,1': '2',
      '0,2': '3',
      '1,0': '4',
      '1,1': '5',
      '1,2': '6',
    });
    expect(findConflicts(puzzle).size).toBe(0);
  });

  it('marks every cell of a repeated digit in a row', () => {
    // (0,0) and (0,4): same row, different columns and boxes — row only
    const conflicts = findConflicts(puzzleWith({ '0,0': '5', '0,4': '5' }));
    expect([...conflicts.keys()]).toEqual([0, 4]);
    expect(conflicts.get(0)).toEqual(new Set(['row']));
    expect(conflicts.get(4)).toEqual(new Set(['row']));
  });

  it('marks a repeated digit in a column', () => {
    // (0,2) and (5,2): same column, different rows and boxes
    const conflicts = findConflicts(puzzleWith({ '0,2': '7', '5,2': '7' }));
    expect([...conflicts.keys()].sort((a, b) => a - b)).toEqual([2, 47]);
    expect(conflicts.get(2)).toEqual(new Set(['column']));
    expect(conflicts.get(47)).toEqual(new Set(['column']));
  });

  it('marks a repeated digit in a 3×3 box', () => {
    // (0,0) and (1,1): same box, different rows and columns
    const conflicts = findConflicts(puzzleWith({ '0,0': '9', '1,1': '9' }));
    expect([...conflicts.keys()]).toEqual([0, 10]);
    expect(conflicts.get(0)).toEqual(new Set(['box']));
    expect(conflicts.get(10)).toEqual(new Set(['box']));
  });

  it('lists both units when box neighbours repeat a digit', () => {
    // (0,0) and (0,1) share the row AND the top-left box
    const conflicts = findConflicts(puzzleWith({ '0,0': '5', '0,1': '5' }));
    expect(conflicts.get(0)).toEqual(new Set(['row', 'box']));
    expect(conflicts.get(1)).toEqual(new Set(['row', 'box']));
  });

  it('marks all three cells of a triple in a row', () => {
    const conflicts = findConflicts(puzzleWith({ '2,0': '3', '2,3': '3', '2,6': '3' }));
    expect([...conflicts.keys()]).toEqual([18, 21, 24]);
    for (const index of [18, 21, 24]) {
      expect(conflicts.get(index)).toEqual(new Set(['row']));
    }
  });

  it('keys conflicts by row-major board index', () => {
    // (3,4) → 3 * 9 + 4 = 31 and (7,4) → 7 * 9 + 4 = 67
    const conflicts = findConflicts(puzzleWith({ '3,4': '8', '7,4': '8' }));
    expect([...conflicts.keys()].sort((a, b) => a - b)).toEqual([31, 67]);
    expect(conflicts.get(31)).toEqual(new Set(['column']));
  });

  it('ignores pencil marks', () => {
    // candidates are suggestions, not claims: the same candidate marked in two
    // cells of one row — and a candidate beside the same placed digit — is not
    // a conflict
    const puzzle = puzzleWith({ '0,0': '4' });
    puzzle[0][1].possibleValues['4'] = true;
    puzzle[1][1].possibleValues['4'] = true;
    expect(findConflicts(puzzle).size).toBe(0);
  });
});

describe('isWrongEntry', () => {
  it('marks a placed digit that differs from the stored solution', () => {
    const puzzle = puzzleWith({ '0,0': '4' });
    puzzle[0][0].solution = '7';
    expect(isWrongEntry(puzzle[0][0])).toBe(true);
  });

  it('leaves a placed digit that matches the stored solution alone', () => {
    const puzzle = puzzleWith({ '0,0': '4' });
    puzzle[0][0].solution = '4';
    expect(isWrongEntry(puzzle[0][0])).toBe(false);
  });

  it('marks nothing on an empty cell, whatever its solution', () => {
    // an empty cell is not an entry — wrongness needs a placed value
    const puzzle = puzzleWith({});
    puzzle[0][0].solution = '7';
    expect(isWrongEntry(puzzle[0][0])).toBe(false);
  });

  it('marks nothing on a cell with no stored solution', () => {
    // a save the solve view could not derive a solution for: nothing to
    // compare against, so nothing is ever wrong
    const puzzle = puzzleWith({ '0,0': '4' });
    expect(isWrongEntry(puzzle[0][0])).toBe(false);
  });

  it('ignores pencil marks', () => {
    // placed values only, like conflicts: a candidate beside the stored
    // solution is never wrong
    const puzzle = puzzleWith({});
    puzzle[0][0].solution = '4';
    puzzle[0][0].possibleValues['4'] = false;
    expect(isWrongEntry(puzzle[0][0])).toBe(false);
  });
});
