import { describe, expect, it } from 'vitest';
import { BEYOND_EXPERT_PATTERNS } from './beyond-expert-patterns';
import { countSolutions } from '../../sudoku/domain/solver/solutions';
import { rateTier } from './sudoku-difficulty';
import { MIN_CLUES } from './sudoku-validity';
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

/** The pattern library is data with consequences: the generator serves
 *  shuffled variants of whatever lives here, so every grid is pinned — a valid
 *  9×9 above the proven clue minimum, exactly one solution, and stuck for the
 *  technique set (the two properties that make it a Beyond Expert pattern).
 *  A pattern that fails any of these must leave the library, not the gate. */
describe('Beyond Expert patterns', () => {
  it('ships a library', () => {
    expect(BEYOND_EXPERT_PATTERNS.length).toBeGreaterThan(0);
    const names = BEYOND_EXPERT_PATTERNS.map((pattern) => pattern.name);
    expect(new Set(names).size).toBe(names.length);
  });

  for (const { name, provenance, grid } of BEYOND_EXPERT_PATTERNS) {
    it(`${name}: a valid grid above the clue minimum`, () => {
      expect(grid).toHaveLength(9);
      for (const row of grid) {
        expect(row).toHaveLength(9);
        for (const digit of row) {
          expect(digit).toBeGreaterThanOrEqual(0);
          expect(digit).toBeLessThanOrEqual(9);
          expect(Number.isInteger(digit)).toBe(true);
        }
      }
      const clues = grid.flat().filter((digit) => digit > 0).length;
      expect(clues).toBeGreaterThanOrEqual(MIN_CLUES);
      expect(provenance.length).toBeGreaterThan(0);
    });

    it(`${name}: exactly one solution`, () => {
      expect(countSolutions(toPuzzle(grid))).toBe(1);
    });

    it(`${name}: stuck for the technique set`, () => {
      // the rating the whole library exists for: valid above, but the 26
      // techniques exhaust without finishing — 'Beyond Expert', not a tier
      expect(rateTier(toPuzzle(grid))).toBe('Beyond Expert');
    });
  }
});
