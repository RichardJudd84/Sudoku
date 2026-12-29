import strategiesJson from '../../sudoku/data/strategies.json';
import {
  BoardTier,
  StrategyTier,
  StrategiesData,
  StrategyDifficulty,
} from '../../sudoku/models/strategy';
import { SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { solve } from '../../sudoku/domain/solver/solve';

/**
 * The app's access point to puzzle difficulty: the qualitative tier (Beginner →
 * Expert, or `'Beyond Expert'` when the technique set cannot finish the puzzle)
 * a puzzle's solve trace needs. This is the bridge between the pure
 * technique-set solver (`sudoku/domain/solver`) and the UI — it reads the tier
 * labels out of `strategies.json` (the same file the strategy guide renders) and
 * hands back the tier the views display above the board.
 *
 * Pure functions only (no injectable): rating is derived state, recomputed from
 * the puzzle whenever it changes and never cached here. The new-puzzle view
 * computes the tier live and stores it on the saved puzzle; the solve view reads
 * the stored tier and never runs the solver itself.
 */

// The JSON module import widens literal types (`tier` becomes `string`), so the
// data is cast to its declared shape once — the same pattern the strategy guide
// uses, and the shape is pinned at runtime by strategy-guide.spec.ts.
const data = strategiesJson as unknown as StrategiesData;

/** Strategy id → the technique's difficulty (rating + tier). */
const difficultyById = new Map<string, StrategyDifficulty>(
  data.techniques.map((technique) => [technique.id, technique.difficulty]),
);

/**
 * The difficulty rating of `puzzle` — the tier of the hardest technique its
 * solve trace needed, or `'Beyond Expert'` when the technique set cannot
 * finish it, or `null` when there is nothing to rate:
 *
 * - the technique set cannot finish it (`stuck` or the iteration cap): the
 *   puzzle is rated **above** Expert — it is harder than anything the
 *   strategies guide teaches, which is a fact about the rating, not a defect
 *   (the caller gates validity separately: a stuck board may still have
 *   exactly one solution); or
 * - its trace is empty (an already-solved board has no work to rate).
 *
 * Conflicting boards are the caller's concern to gate — the new-puzzle view
 * rates only conflict-free boards (the same gate Play uses). This function
 * rates whatever consistent puzzle it is given.
 */
export function rateTier(puzzle: SudokuPuzzle): BoardTier | null {
  const result = solve(puzzle);
  if (!result.solved) {
    return 'Beyond Expert';
  }

  let tier: StrategyTier | null = null;
  let hardestRating = 0;
  for (const entry of result.trace) {
    const difficulty = difficultyById.get(entry.strategyId);
    if (difficulty === undefined) continue; // unknown id — contributes nothing
    // Ratings are unique, so the highest-rated technique in the trace is
    // unambiguous and its tier is the puzzle's tier.
    if (difficulty.rating > hardestRating) {
      hardestRating = difficulty.rating;
      tier = difficulty.tier;
    }
  }
  return tier;
}
