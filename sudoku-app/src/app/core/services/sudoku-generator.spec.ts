import { describe, expect, it } from 'vitest';
import { GENERATABLE_TIERS, generatePuzzle, mulberry32 } from './sudoku-generator';
import { rateTier } from './sudoku-difficulty';
import { MIN_CLUES } from './sudoku-validity';
import { countSolutions } from '../../sudoku/domain/solver/solutions';
import { findConflicts } from '../../sudoku/domain/validation';
import {
  applyStep,
  createSolveState,
  isSolved,
  SolveState,
  TechniqueStep,
} from '../../sudoku/domain/solver/board';
import { findHiddenSingle } from '../../sudoku/domain/solver/techniques/singles';
import {
  CellValue,
  IPossibleValues,
  ISudokuCell,
  SudokuPuzzle,
} from '../../sudoku/models/sudoku-models';
import { cellValues } from '../../sudoku/models/sudoku-constants';
import { BoardTier } from '../../sudoku/models/strategy';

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

/** A beginner's solver: applies one technique from start to finish and
 *  nothing else — stuck means the wall a child who only knows that method
 *  would hit. Written independently of the generator's own gate, so the
 *  Novice promise is verified from outside. */
function solvableByAlone(
  find: (state: SolveState) => TechniqueStep | null,
  grid: number[][],
): boolean {
  let state = createSolveState(toPuzzle(grid));
  for (let placed = 0; !isSolved(state); placed++) {
    if (placed >= 81) return false;
    const step = find(state);
    if (step === null) return false;
    const next = applyStep(state, step);
    if (next === null) return false;
    state = next;
  }
  return true;
}

/** One fixed seed per target tier — distinct streams, and every seed is
 *  pinned so the specs are deterministic. */
const SEEDS: Record<BoardTier, number> = {
  Novice: 100,
  Beginner: 101,
  Intermediate: 202,
  Advanced: 303,
  Expert: 404,
  'Beyond Expert': 505,
};

/** The five guide tiers are dug; 'Beyond Expert' is served from the curated
 *  pattern library (a dig cannot reach it) and gets its own block below. */
const DUG_TIERS = GENERATABLE_TIERS.filter((tier) => tier !== 'Beyond Expert');

describe('sudoku-generator', () => {
  it("offers the picker's tiers, easiest first, Beyond Expert last", () => {
    expect(GENERATABLE_TIERS).toEqual([
      'Novice',
      'Beginner',
      'Intermediate',
      'Advanced',
      'Expert',
      'Beyond Expert',
    ]);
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

  describe.each(DUG_TIERS)('the %s target', (tier) => {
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

  describe('the Novice target', () => {
    // The Novice path is a capped dig (the generator's NOVICE_CLUE_FLOOR)
    // whose rating is the gate: under the pure ladder the Novice band holds
    // exactly one technique (hidden single) and the driver tries it first, so
    // `rateTier === 'Novice'` means the trace never left hidden-single scanning
    // — a beginner who knows that one method finishes the puzzle, no switching.

    it('digs to the clue floor, keeping the board dense', () => {
      for (let seed = 1; seed <= 8; seed++) {
        const result = generatePuzzle({
          tier: 'Novice',
          random: mulberry32(seed * 31),
          attempts: 1000,
        });
        expect(result).not.toBeNull();
        expect(result!.exact).toBe(true);

        // the floor is 36 (NOVICE_CLUE_FLOOR, pinned here as the contract);
        // measured, every capped dig reached it exactly — the assertion is
        // the promise: never sparser than the floor
        const clues = result!.grid.flat().filter((digit) => digit > 0);
        expect(clues.length).toBeGreaterThanOrEqual(36);
      }
    }, 60_000);

    it('guarantees one-technique completion — no method cycling', () => {
      for (let seed = 1; seed <= 8; seed++) {
        const result = generatePuzzle({
          tier: 'Novice',
          random: mulberry32(seed * 31),
          attempts: 1000,
        });
        expect(result).not.toBeNull();

        // the tier's whole promise: scanning digit by digit for the only cell
        // a digit can go in (hidden singles) sees the puzzle through without a
        // switch — the one elementary method a child just beginning knows
        expect(solvableByAlone(findHiddenSingle, result!.grid)).toBe(true);
      }
    }, 60_000);

    it('returns null when the budget is empty — the gate loop has no fallback', () => {
      expect(generatePuzzle({ tier: 'Novice', random: mulberry32(1), attempts: 0 })).toBeNull();
    });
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

      // the contract, re-checked from outside: the 17-clue minimum and
      // exactly one solution — the validity gate's verdicts (for the dug
      // tiers, the digging proves it; for a pattern variant, the library
      // spec pins the base grid and the isomorphisms preserve it)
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

  describe('the Beyond Expert target', () => {
    it('is served from the pattern library — exact, with the rating standing on its own', () => {
      const result = generatePuzzle({
        tier: 'Beyond Expert',
        random: mulberry32(SEEDS['Beyond Expert']),
      });

      expect(result).not.toBeNull();
      expect(result!.exact).toBe(true);
      expect(result!.tier).toBe('Beyond Expert');
      // and the rating stands on its own: re-rating the variant gives the
      // tier back — an isomorphism maps the technique trace one-to-one, so
      // the variant inherits the pattern's verdict exactly
      expect(rateTier(toPuzzle(result!.grid))).toBe('Beyond Expert');
    });

    it('ignores the attempt budget — the reshuffle loop has its own', () => {
      // the contract: `attempts` is a digging concept; the pattern path runs
      // its own verify-and-reshuffle budget, so even an empty budget still
      // serves one
      expect(
        generatePuzzle({ tier: 'Beyond Expert', random: mulberry32(1), attempts: 0 }),
      ).not.toBeNull();
    });

    it('is deterministic under a seed, and different across seeds', () => {
      const a = generatePuzzle({ tier: 'Beyond Expert', random: mulberry32(11) });
      const b = generatePuzzle({ tier: 'Beyond Expert', random: mulberry32(11) });
      const c = generatePuzzle({ tier: 'Beyond Expert', random: mulberry32(12) });

      expect(a).not.toBeNull();
      expect(a!.grid).toEqual(b!.grid);
      expect(a!.exact).toBe(true);
      expect(a!.grid).not.toEqual(c!.grid);
    });

    it('shuffles every variant while keeping uniqueness and the rating', () => {
      // the transformation is the whole risk here: an isomorphism gone wrong
      // would serve a broken grid. Across many seeds — every library pattern
      // drawn repeatedly, the pick being the first random draw — each served
      // variant must stay well-formed, above the clue minimum, conflict-free,
      // unique, and still Beyond Expert: the generator's verify-and-reshuffle
      // loop absorbs the rare order-dependent miss (a raw orientation of AI
      // Escargot can fall to a technique path its canonical one misses), so
      // what reaches the board always rates Beyond Expert.
      for (let seed = 1; seed <= 60; seed++) {
        const result = generatePuzzle({ tier: 'Beyond Expert', random: mulberry32(seed) });
        expect(result).not.toBeNull();
        expect(result!.exact).toBe(true);

        const grid = result!.grid;
        expect(grid).toHaveLength(9);
        expect(grid.flat()).toHaveLength(81);
        for (const digit of grid.flat()) {
          expect(digit).toBeGreaterThanOrEqual(0);
          expect(digit).toBeLessThanOrEqual(9);
        }

        const clues = grid.flat().filter((digit) => digit > 0);
        expect(clues.length).toBeGreaterThanOrEqual(MIN_CLUES);

        const puzzle = toPuzzle(grid);
        expect(findConflicts(puzzle).size).toBe(0);
        expect(countSolutions(puzzle)).toBe(1);
        expect(rateTier(puzzle)).toBe('Beyond Expert');
      }
    }, 120_000);

    it('reshuffles past a raw miss — a known missing seed still serves Beyond Expert', () => {
      // seed 23's first variant rates below Beyond Expert (measured); the
      // verify-and-reshuffle loop must absorb it, so the served puzzle still
      // rates Beyond Expert and claims exact
      const result = generatePuzzle({ tier: 'Beyond Expert', random: mulberry32(23) });

      expect(result).not.toBeNull();
      expect(result!.exact).toBe(true);
      expect(result!.tier).toBe('Beyond Expert');
      expect(rateTier(toPuzzle(result!.grid))).toBe('Beyond Expert');
    });
  });
});
