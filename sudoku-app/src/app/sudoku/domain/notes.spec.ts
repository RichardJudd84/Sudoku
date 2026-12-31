import { CandidateMark, CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../models/sudoku-models';
import {
  clearAllMarks,
  eliminateDigitInUnits,
  migrateLegacyCandidates,
} from './notes';

const allNull = (): IPossibleValues => ({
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

const allWritten = (): IPossibleValues => ({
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

function emptyPuzzle(marks: () => IPossibleValues = allNull): SudokuPuzzle {
  const puzzle: SudokuPuzzle = [];
  for (let row = 0; row < 9; row++) {
    const cells: ISudokuCell[] = [];
    for (let col = 0; col < 9; col++) {
      cells.push({ value: null, possibleValues: marks(), readonly: false });
    }
    puzzle.push(cells);
  }
  return puzzle;
}

describe('clearAllMarks', () => {
  it('blanks every candidate slot — the fresh-page default', () => {
    const values = allWritten();
    values['5'] = false;
    clearAllMarks(values);
    expect(values).toEqual(allNull());
  });

  it('blanks a legacy boolean set too', () => {
    const values = allDead();
    clearAllMarks(values);
    expect(values).toEqual(allNull());
  });
});

describe('eliminateDigitInUnits', () => {
  it('strikes the written digit from the row, column, and box — and the cell itself', () => {
    // the player wrote the 7 all over the board; the placement strikes only
    // what was written
    const puzzle = emptyPuzzle(allWritten);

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
    // everything outside the three units keeps its written 7
    expect(puzzle[0][0].possibleValues['7']).toBe(true);
    expect(puzzle[8][8].possibleValues['7']).toBe(true);
    expect(puzzle[2][2].possibleValues['7']).toBe(true);
    // other digits are untouched everywhere
    expect(puzzle[4][0].possibleValues['3']).toBe(true);
  });

  it('never writes into a blank (null) slot', () => {
    // the paper rule: you do not cross out a candidate you never wrote —
    // untouched slots stay blank through the strike
    const puzzle = emptyPuzzle(allNull);
    puzzle[4][0].possibleValues['7'] = true; // one written candidate in the row
    puzzle[8][8].possibleValues['7'] = true; // outside every unit of r4c4

    eliminateDigitInUnits(puzzle, 4, 4, '7');

    // the written one in the unit is struck
    expect(puzzle[4][0].possibleValues['7']).toBe(false);
    // every blank slot in the units stays blank — no false is scribbled in
    expect(puzzle[4][4].possibleValues['7']).toBe(null);
    expect(puzzle[0][4].possibleValues['7']).toBe(null);
    expect(puzzle[3][3].possibleValues['7']).toBe(null);
    // and the written digit outside the units is untouched
    expect(puzzle[8][8].possibleValues['7']).toBe(true);
  });

  it('leaves already-struck slots struck — the strike is idempotent', () => {
    const puzzle = emptyPuzzle(allDead);

    eliminateDigitInUnits(puzzle, 4, 4, '7');

    expect(puzzle[4][4].possibleValues['7']).toBe(false);
    expect(puzzle[0][0].possibleValues['7']).toBe(false);
  });

  it('covers the whole box for an edge cell', () => {
    const puzzle = emptyPuzzle(allWritten);

    eliminateDigitInUnits(puzzle, 0, 0, '9');

    // r0c0 sits in box 0: all nine written 9s are struck
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        expect(puzzle[r][c].possibleValues['9']).toBe(false);
      }
    }
    // the far box keeps its written 9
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
  it('blanks whitelist-era all-false untouched cells — "nothing written"', () => {
    // a save from the whitelist era: every empty cell carries an all-false
    // set, which always meant "the player hasn't looked" — under the tri-state
    // model that is a blank grid
    const puzzle = emptyPuzzle(allDead);

    migrateLegacyCandidates(puzzle);

    for (const row of puzzle) {
      for (const cell of row) {
        expect(cell.possibleValues).toEqual(allNull());
      }
    }
  });

  it('preserves an all-true cell — the player wrote every candidate', () => {
    // the whitelist era is the only model that ever shipped, and there `true`
    // was only ever set by the player tapping a candidate — so an all-true
    // set means the player wrote all nine (the app allows it). The migration
    // must not erase that work; a current-shape cell with all nine written is
    // indistinguishable and survives by the same path
    const puzzle = emptyPuzzle(allWritten);

    migrateLegacyCandidates(puzzle);

    for (const row of puzzle) {
      for (const cell of row) {
        expect(cell.possibleValues).toEqual(allWritten());
      }
    }
  });

  it('keeps a legacy shortlist\'s written candidates and blanks the absences', () => {
    // a mixed boolean cell is a whitelist-era shortlist: the written
    // candidates (true) survive as written marks; the absences (false) become
    // "no opinion" (null) — computed truth fills them
    const puzzle = emptyPuzzle(allDead);
    puzzle[0][0].possibleValues['3'] = true;
    puzzle[0][0].possibleValues['7'] = true;

    migrateLegacyCandidates(puzzle);

    const migrated: Record<CellValue, CandidateMark> = {
      1: null,
      2: null,
      3: true,
      4: null,
      5: null,
      6: null,
      7: true,
      8: null,
      9: null,
    };
    expect(puzzle[0][0].possibleValues).toEqual(migrated);
  });

  it('leaves current-shape cells (any null slot) alone', () => {
    // a tri-state save loads unchanged — nulls mark the current shape
    const puzzle = emptyPuzzle(allNull);
    puzzle[2][3].possibleValues['4'] = true;
    puzzle[2][3].possibleValues['6'] = false;
    const before: IPossibleValues = { ...puzzle[2][3].possibleValues };

    migrateLegacyCandidates(puzzle);

    expect(puzzle[2][3].possibleValues).toEqual(before);
  });

  it('leaves cells with a placed value alone', () => {
    // a cell holding a digit has a meaningless candidate set — the migration
    // must not touch it (the given was not "untouched")
    const puzzle = emptyPuzzle(allDead);
    puzzle[2][2].value = '5' as CellValue;

    migrateLegacyCandidates(puzzle);

    expect(puzzle[2][2].possibleValues).toEqual(allDead());
    // its neighbours still migrate
    expect(puzzle[2][3].possibleValues).toEqual(allNull());
  });

  it('survives a malformed board without throwing', () => {
    expect(() => migrateLegacyCandidates([] as unknown as SudokuPuzzle)).not.toThrow();
    expect(() => migrateLegacyCandidates([undefined] as unknown as SudokuPuzzle)).not.toThrow();
    expect(() => migrateLegacyCandidates([[undefined] as unknown as ISudokuCell[]])).not.toThrow();
  });
});