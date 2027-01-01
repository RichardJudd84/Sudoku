import { CandidateMark, CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../models/sudoku-models';
import { clearAllMarks, migrateLegacyCandidates } from './notes';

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