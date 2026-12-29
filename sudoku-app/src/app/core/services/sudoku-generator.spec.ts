import { describe, expect, it } from 'vitest';
import { GENERATABLE_TIERS, generatePuzzle, mulberry32 } from './sudoku-generator';
import { rateTier } from './sudoku-difficulty';
import { MIN_CLUES } from './sudoku-validity';
import { countSolutions } from '../../sudoku/domain/solver/solutions';
import { findConflicts } from '../../sudoku/domain/validation';
import {
  CellValue,
  IPossibleValues,
  ISudokuCell,
  SudokuPuzzle,
} from '../../sudoku/models/sudoku-models';
import { cellValues } from '../../sudoku/models/sudoku-constants';
import { StrategyTier } from '../../sudoku/models/strategy';

/** The raw digit grid as the solver/counter's puzzle shape — the same shape
 *  the generator digs in, so the specs can re-check its output with the very
 *  functions it was built from. */
function toPuzzle(grid: number[][]): SudokuPuzzle {
  return grid.map((row) =>
    row.map((digit): ISudokuCell => ({
      value: digit === 0 ? null : (String(digit) as CellValue),
      possibleValues: emptyPossibleValues(),
      readonly: digit !== 0,
    })),
  );
}

function emptyPossibleValues(): IPossibleValues {
  const values = {} as IPossibleValues;
  for (const value of cellValues) {
    values[value] = false;
  }
  return values;
}

/** One fixed seed per target tier — distinct streams, and every seed is
 *  pinned so the specs are deterministic. */
const SEEDS: Record<StrategyTier, number> = {
  Beginner: 101,
  Intermediate: 202,
  Advanced: 303,
  Expert: 404,
};

describe('sudoku-generator', () => {
  it("offers the guide's tiers, easiest first", () => {
    expect(GENERATABLE_TIERS).toEqual(['Beginner', 'Intermediate', 'Advanced', 'Expert']);
  });

  it('is deterministic under a seed, and different across seeds', () => {
    const a = generatePuzzle({ tier: 'Expert', random: mulberry32(42) });
    const b = generatePuzzle({ tier: 'Expert', random: mulberry32(42) });
    const c = generatePuzzle({ tier: 'Expert', random: mulberry32(43) });

    expect(a).not.toBeNull();
    expect(a!.grid).toEqual(b!.grid);
    expect(a!.tier).toBe(b!.tier);
    expect(a!.exact).toBe(b!.exact);
    expect(a!.grid).not.toEqual(c!.grid);
  });

  describe.each(GENERATABLE_TIERS)('the %s target', (tier) => {
    it('reaches the exact tier within the budget', () => {
      // The rare tiers hit ~6% of digs (measured over 120 seeds), so the
      // 1000-attempt budget is overwhelmingly safe; the early return makes a
      // hit cheap — a typical run spends a couple of dozen attempts.
      const result = generatePuzzle({ tier, random: mulberry32(SEEDS[tier]), attempts: 1000 });

      expect(result).not.toBeNull();
      expect(result!.exact).toBe(true);
      expect(result!.tier).toBe(tier);
      // and the rating stands on its own: re-rating the returned grid gives
      // the requested tier back
      expect(rateTier(toPuzzle(result!.grid))).toBe(tier);
    }, 30_000);
  });

  it('returns a unique, well-formed puzzle for every target', () => {
    for (const tier of GENERATABLE_TIERS) {
      const result = generatePuzzle({ tier, random: mulberry32(SEEDS[tier]), attempts: 1000 });
      expect(result).not.toBeNull();

      const grid = result!.grid;
      expect(grid).toHaveLength(9);
      expect(grid.flat()).toHaveLength(81);
      for (const digit of grid.flat()) {
        expect(digit).toBeGreaterThanOrEqual(0);
        expect(digit).toBeLessThanOrEqual(9);
      }

      // the digging contract, re-checked from outside: the 17-clue minimum
      // and exactly one solution — the validity gate's verdicts
      const clues = grid.flat().filter((digit) => digit > 0);
      expect(clues.length).toBeGreaterThanOrEqual(MIN_CLUES);
      const puzzle = toPuzzle(grid);
      expect(countSolutions(puzzle)).toBe(1);
      expect(findConflicts(puzzle).size).toBe(0);
    }
  }, 60_000);

  it('never claims exact when the rating missed the target', () => {
    // a one-attempt budget: whatever the single dig rated, the flag must
    // agree with it (a miss returns the closest — here, the only — candidate)
    const result = generatePuzzle({ tier: 'Advanced', random: mulberry32(7), attempts: 1 });

    expect(result).not.toBeNull();
    expect(result!.exact).toBe(result!.tier === 'Advanced');
  });

  it('returns null when the budget is empty', () => {
    expect(generatePuzzle({ tier: 'Expert', random: mulberry32(1), attempts: 0 })).toBeNull();
  });
});
