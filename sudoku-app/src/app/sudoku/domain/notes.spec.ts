import { CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../models/sudoku-models';
import {
  eliminateDigitInUnits,
  hasNoCandidates,
  markAllCandidates,
  migrateLegacyCandidates,
} from './notes';

const allDead = (): IPossibleValues => ({
  1: false,
  2: false,
  3: false,
  4: false,
  5: false,
  6: false,
  7: false,
  8: false,
  9: false,
});

const allAlive = (): IPossibleValues => ({
  1: true,
  2: true,
  3: true,
  4: true,
  5: true,
  6: true,
  7: true,
  8: true,
  9: true,
});

function emptyPuzzle(): SudokuPuzzle {
  const puzzle: SudokuPuzzle = [];
  for (let row = 0; row < 9; row++) {
    const cells: ISudokuCell[] = [];
    for (let col = 0; col < 9; col++) {
      cells.push({ value: null, possibleValues: allAlive(), readonly: false });
    }
    puzzle.push(cells);
  }
  return puzzle;
}

describe('markAllCandidates', () => {
  it('marks every candidate alive', () => {
    const values = allDead();
    markAllCandidates(values);
    expect(values).toEqual(allAlive());
  });
});

describe('hasNoCandidates', () => {
  it('is true only when every slot is eliminated', () => {
    expect(hasNoCandidates(allDead())).toBe(true);

    const alive = allAlive();
    expect(hasNoCandidates(alive)).toBe(false);

    // one alive slot is enough
    alive['5'] = false;
    alive['1'] = false;
    expect(hasNoCandidates(alive)).toBe(false);
  });
});

describe('eliminateDigitInUnits', () => {
  it('removes the digit from the row, column, and box — and the cell itself', () => {
    const puzzle = emptyPuzzle();

    eliminateDigitInUnits(puzzle, 4, 4, '7');

    // the source cell: its own set is meaningless while it holds a value
    expect(puzzle[4][4].possibleValues['7']).toBe(false);
    // the row (r4c0) and the column (r0c4)
    expect(puzzle[4][0].possibleValues['7']).toBe(false);
    expect(puzzle[0][4].possibleValues['7']).toBe(false);
    // the box (r3c3 … r5c5), including its corners
    for (const [r, c] of [
      [3, 3],
      [3, 5],
      [5, 3],
      [5, 5],
      [4, 3],
    ] as Array<[number, number]>) {
      expect(puzzle[r][c].possibleValues['7']).toBe(false);
    }
    // everything outside the three units keeps the digit
    expect(puzzle[0][0].possibleValues['7']).toBe(true);
    expect(puzzle[8][8].possibleValues['7']).toBe(true);
    expect(puzzle[2][2].possibleValues['7']).toBe(true);
    // other digits are untouched everywhere
    expect(puzzle[4][0].possibleValues['3']).toBe(true);
  });

  it('covers the whole box for an edge cell', () => {
    const puzzle = emptyPuzzle();

    eliminateDigitInUnits(puzzle, 0, 0, '9');

    // r0c0 sits in box 0: all nine of its cells lose the 9
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        expect(puzzle[r][c].possibleValues['9']).toBe(false);
      }
    }
    // the far box keeps it
    expect(puzzle[8][8].possibleValues['9']).toBe(true);
  });

  it('survives a malformed board without throwing', () => {
    const puzzle = [] as unknown as SudokuPuzzle; // no rows at all
    expect(() => eliminateDigitInUnits(puzzle, 0, 0, '1')).not.toThrow();

    const holey = emptyPuzzle();
    holey[4] = [];
    expect(() => eliminateDigitInUnits(holey, 4, 4, '1')).not.toThrow();
  });
});

describe('migrateLegacyCandidates', () => {
  it('restores the fresh candidate set on untouched all-dead cells', () => {
    // a save from before candidates defaulted on: every empty cell carries an
    // all-false set — under the new semantics that reads as "every candidate
    // eliminated", an impossible state for a cell the player never touched
    const puzzle = emptyPuzzle();
    for (const row of puzzle) {
      for (const cell of row) {
        cell.possibleValues = allDead();
      }
    }

    migrateLegacyCandidates(puzzle);

    for (const row of puzzle) {
      for (const cell of row) {
        expect(cell.possibleValues).toEqual(allAlive());
      }
    }
  });

  it('leaves partially marked cells alone — the old shortlist survives', () => {
    // under the old semantics a marked digit was `true`, under the new one an
    // alive candidate is `true`: a deliberate old-style shortlist (only some
    // digits alive) is not all-dead, so it must survive untouched
    const puzzle = emptyPuzzle();
    puzzle[0][0].possibleValues = allDead();
    puzzle[0][0].possibleValues['3'] = true;

    migrateLegacyCandidates(puzzle);

    expect(puzzle[0][0].possibleValues).toEqual({
      1: false,
      2: false,
      3: true,
      4: false,
      5: false,
      6: false,
      7: false,
      8: false,
      9: false,
    });
  });

  it('leaves cells with a placed value alone', () => {
    // a cell holding a digit has a meaningless candidate set — the migration
    // must not touch it (the given was not "untouched")
    const puzzle = emptyPuzzle();
    puzzle[2][2].value = '5' as CellValue;
    puzzle[2][2].possibleValues = allDead();

    migrateLegacyCandidates(puzzle);

    expect(puzzle[2][2].possibleValues).toEqual(allDead());
    // its neighbours still migrate
    expect(puzzle[2][3].possibleValues).toEqual(allAlive());
  });

  it('survives a malformed board without throwing', () => {
    expect(() => migrateLegacyCandidates([] as unknown as SudokuPuzzle)).not.toThrow();
    expect(() => migrateLegacyCandidates([undefined] as unknown as SudokuPuzzle)).not.toThrow();
    expect(() => migrateLegacyCandidates([[undefined] as unknown as ISudokuCell[]])).not.toThrow();
  });
});
