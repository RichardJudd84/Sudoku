import { describe, expect, it } from 'vitest';
import { assessPuzzle, MIN_CLUES } from './sudoku-validity';
import {
  SudokuPuzzle,
  ISudokuCell,
  CellValue,
  IPossibleValues,
} from '../../sudoku/models/sudoku-models';
import { cellValues } from '../../sudoku/models/sudoku-constants';

function emptyPossibleValues(): IPossibleValues {
  const values = {} as IPossibleValues;
  for (const v of cellValues) values[v] = false;
  return values;
}

function toPuzzle(grid: number[][]): SudokuPuzzle {
  return grid.map((row) =>
    row.map((d): ISudokuCell => ({
      value: d === 0 ? null : (String(d) as CellValue),
      possibleValues: emptyPossibleValues(),
      readonly: d !== 0,
    })),
  );
}

function blankGrid(): number[][] {
  return Array.from({ length: 9 }, () => Array(9).fill(0));
}

/** A valid completed grid (the cyclic pattern), for the valid-but-unrated
 *  case — the same fixture the solver specs use. */
function fullGrid(): number[][] {
  const grid: number[][] = [];
  for (let r = 0; r < 9; r++) {
    const row: number[] = [];
    for (let c = 0; c < 9; c++) {
      row.push(((3 * (r % 3) + Math.floor(r / 3) + c) % 9) + 1);
    }
    grid.push(row);
  }
  return grid;
}

/** Sample-1's ground-truth grid (the acceptance photo the other specs pin
 *  too): a real published puzzle — unique, and rated 1.2, the Beginner band. */
const SAMPLE_1: number[][] = [
  [1, 8, 0, 0, 6, 2, 0, 0, 7],
  [0, 0, 2, 0, 0, 0, 0, 0, 3],
  [4, 5, 6, 0, 9, 0, 8, 0, 0],
  [0, 7, 0, 6, 0, 0, 1, 0, 8],
  [5, 0, 1, 0, 4, 0, 0, 0, 0],
  [0, 0, 0, 3, 0, 0, 5, 0, 0],
  [8, 0, 0, 0, 3, 0, 0, 0, 4],
  [2, 0, 0, 0, 0, 4, 0, 0, 5],
  [0, 3, 0, 0, 0, 7, 6, 0, 0],
];

/** The first `count` clues of `grid`, the rest emptied — a subset of a valid
 *  puzzle is always consistent. */
function firstClues(grid: number[][], count: number): number[][] {
  let kept = 0;
  return grid.map((row) =>
    row.map((d) => {
      if (d > 0 && kept < count) {
        kept++;
        return d;
      }
      return 0;
    }),
  );
}

/** 18 clues with more than one solution: row 0 and a three-step cyclic shift
 *  of it in row 3 are fully filled (consistent), and in any completion rows 1
 *  and 2 differ somewhere — exchanging them keeps every unit valid, so there
 *  are always at least two solutions. (Same fixture the counter spec pins.) */
const AMBIGUOUS: number[][] = [
  [1, 2, 3, 4, 5, 6, 7, 8, 9],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [4, 5, 6, 7, 8, 9, 1, 2, 3],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
];

/** 17 clues with no solution: row 0 holds 1–8 but leaves (0,3) empty, while
 *  (1,4) and (3,3) each hold a 9 — (0,3)'s row and column together speak for
 *  all nine digits, so nothing can ever fill it. The seven extra clues in the
 *  bottom-right box only bring the count to the 17-clue minimum. (Same
 *  fixture the counter spec pins.) */
const NO_SOLUTION: number[][] = [
  [1, 2, 3, 0, 4, 5, 6, 7, 8],
  [0, 0, 0, 0, 9, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 9, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 1, 2, 3],
  [0, 0, 0, 0, 0, 0, 4, 5, 6],
  [0, 0, 0, 0, 0, 0, 7, 0, 0],
];

/** 23 clues with exactly one solution that the 26-technique set cannot
 *  finish: Arto Inkala's 2006 "world's hardest sudoku" — the counter proves
 *  it unique, and the technique set applies 85 techniques before exhausting
 *  without solving. A valid puzzle that rates `'Beyond Expert'`: harder than
 *  anything the strategies guide teaches. */
const BEYOND: number[][] = [
  [1, 0, 0, 0, 0, 7, 0, 9, 0],
  [0, 3, 0, 0, 2, 0, 0, 0, 8],
  [0, 0, 9, 6, 0, 0, 5, 0, 0],
  [0, 0, 5, 3, 0, 0, 9, 0, 0],
  [0, 1, 0, 0, 8, 0, 0, 0, 2],
  [6, 0, 0, 0, 0, 4, 0, 0, 0],
  [3, 0, 0, 0, 0, 0, 0, 1, 0],
  [0, 4, 0, 0, 0, 0, 0, 0, 7],
  [0, 0, 7, 0, 0, 0, 3, 0, 0],
];

describe('assessPuzzle', () => {
  it('reports the blank board as too few clues', () => {
    expect(assessPuzzle(toPuzzle(blankGrid()))).toEqual({
      status: 'too-few',
      clues: 0,
      conflicts: 0,
      tier: null,
    });
  });

  it('reports a 16-clue board as too few — the theorem needs no search', () => {
    // 16 is one below the proven minimum (MIN_CLUES): whatever the clues are,
    // the board cannot be unique, so the verdict is certain without counting
    expect(MIN_CLUES).toBe(17);
    const assessment = assessPuzzle(toPuzzle(firstClues(SAMPLE_1, 16)));
    expect(assessment.status).toBe('too-few');
    expect(assessment.clues).toBe(16);
  });

  it('rates a unique puzzle and carries its tier', () => {
    expect(assessPuzzle(toPuzzle(SAMPLE_1))).toEqual({
      status: 'unique',
      clues: 30,
      conflicts: 0,
      tier: 'Beginner',
    });
  });

  it('reports a completed grid as unique but unrated', () => {
    // a solved board has exactly one completion — itself — but its trace is
    // empty, so there is no difficulty to rate
    const assessment = assessPuzzle(toPuzzle(fullGrid()));
    expect(assessment.status).toBe('unique');
    expect(assessment.clues).toBe(81);
    expect(assessment.tier).toBeNull();
  });

  it("rates a unique puzzle the technique set cannot finish 'Beyond Expert'", () => {
    // valid — the counter proves exactly one solution — but stuck for the
    // technique set, which rates above Expert rather than going silent
    const assessment = assessPuzzle(toPuzzle(BEYOND));
    expect(assessment.status).toBe('unique');
    expect(assessment.clues).toBe(23);
    expect(assessment.tier).toBe('Beyond Expert');
  });

  it('reports repeated digits as conflicting, with the marked cell count', () => {
    const grid = blankGrid();
    grid[0][0] = 5;
    grid[0][1] = 5;
    const assessment = assessPuzzle(toPuzzle(grid));
    expect(assessment.status).toBe('conflicting');
    expect(assessment.conflicts).toBe(2);
    expect(assessment.tier).toBeNull();
  });

  it('conflicts outrank everything: a 17+-clue board with a repeat is conflicting', () => {
    // the ambiguous fixture plus two 7s in row 6 (20 clues — row 6, columns
    // 4/5, and box 7 are all clear of the fixture's clues, so the only marks
    // are the pair itself): the conflict gate — and the board's live marks —
    // come first, so the verdict is `conflicting` and the count never runs
    const grid = AMBIGUOUS.map((row) => [...row]);
    grid[6][4] = 7;
    grid[6][5] = 7;
    const assessment = assessPuzzle(toPuzzle(grid));
    expect(assessment.status).toBe('conflicting');
    expect(assessment.conflicts).toBe(2);
  });

  it('reports a multi-solution board as ambiguous', () => {
    const assessment = assessPuzzle(toPuzzle(AMBIGUOUS));
    expect(assessment.status).toBe('ambiguous');
    expect(assessment.clues).toBe(18);
    expect(assessment.tier).toBeNull();
  });

  it('reports a consistent-but-unsolvable board as no-solution', () => {
    const assessment = assessPuzzle(toPuzzle(NO_SOLUTION));
    expect(assessment.status).toBe('no-solution');
    expect(assessment.clues).toBe(17);
    expect(assessment.tier).toBeNull();
  });
});
