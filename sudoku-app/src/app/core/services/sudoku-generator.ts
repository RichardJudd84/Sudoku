import strategiesJson from '../../sudoku/data/strategies.json';
import { BoardTier, StrategiesData, StrategyTier } from '../../sudoku/models/strategy';
import {
  CellValue,
  IPossibleValues,
  ISudokuCell,
  SudokuPuzzle,
} from '../../sudoku/models/sudoku-models';
import { cellValues } from '../../sudoku/models/sudoku-constants';
import { countSolutions } from '../../sudoku/domain/solver/solutions';
import { rateTier } from './sudoku-difficulty';

/**
 * The puzzle generator: builds a fresh unique puzzle aimed at a chosen
 * difficulty tier. Pure functions only (no injectable) — the same pattern as
 * `sudoku-validity.ts` and `sudoku-difficulty.ts`: it composes the pieces
 * that already exist (the solution counter proves uniqueness while digging,
 * the technique-set solver plus `strategies.json` rate the result), and takes
 * its randomness as an argument so specs can seed it.
 *
 * One attempt:
 *
 * 1. build a random **solved** grid — the classic box-structured Latin square
 *    under a digit relabel, whole row-band and column-band permutations (the
 *    bands keep their rows/columns together, so every 3×3 box stays a
 *    digit-perfect block), and an optional transpose;
 * 2. **dig**: walk the 81 cells in random order and remove each clue while
 *    `countSolutions` still says exactly one. A single pass leaves a
 *    minimal-ish puzzle (measured: 21–27 clues, average ~25);
 * 3. **rate**: `rateTier` — the tier of the hardest technique in the trace.
 *
 * A rating equal to the requested tier returns at once (`exact: true`).
 * Otherwise the closest-rated puzzle seen is kept — rank distance on the
 * guide's own scale, with `'Beyond Expert'` one step above Expert — and after
 * the attempt budget the closest is returned with `exact: false`; the caller
 * explains. Measured dig distribution (120 seeds): Beginner 65%, Expert 23%,
 * Intermediate and Advanced ~6% each — so the default budget misses a rare
 * tier with probability ≈ 0.94^120 ≈ 0.06%, at ~8 ms per attempt (worst case
 * around a second — which is why the view paints its busy overlay first).
 */

// The JSON module import widens literal types, so the data is cast to its
// declared shape once (same pattern as sudoku-difficulty.ts); the shape is
// pinned at runtime by strategy-guide.spec.ts.
const data = strategiesJson as unknown as StrategiesData;

/** The tiers a puzzle can be generated for, easiest first — the guide's own
 *  scale order. `'Beyond Expert'` is not generatable: it is the verdict for a
 *  puzzle harder than anything the scale names. */
export const GENERATABLE_TIERS: StrategyTier[] = data.difficultyScale.tiers.map(
  (band) => band.tier,
);

/** Tier → its rank on the scale; the distance between two tiers is the
 *  difference of their ranks, which is how the closest puzzle is picked when
 *  the exact tier cannot be reached within the attempt budget. */
const TIER_RANK = new Map<BoardTier, number>([
  ...GENERATABLE_TIERS.map((tier, rank) => [tier, rank] as [BoardTier, number]),
  ['Beyond Expert', GENERATABLE_TIERS.length],
]);

/** The default attempt budget — see the module doc for the measurement
 *  behind it (rare tiers hit ~6% of digs; 120 attempts miss with probability
 *  ~0.06%, at ~8 ms per attempt). */
const DEFAULT_ATTEMPTS = 120;

export interface GenerateOptions {
  /** The tier to aim for. */
  tier: StrategyTier;
  /** The randomness source (default `Math.random`); seed it for
   *  reproducible puzzles — see {@link mulberry32}. */
  random?: () => number;
  /** How many dig-and-rate attempts to spend before settling for the closest
   *  tier (default: {@link DEFAULT_ATTEMPTS}). */
  attempts?: number;
}

export interface GeneratedPuzzle {
  /** The 9×9 puzzle: digits 1–9 as clues, 0 as empty. */
  grid: number[][];
  /** The tier the puzzle actually rated — equal to the requested tier when
   *  `exact`, otherwise the closest one found within the budget. */
  tier: BoardTier;
  /** True when the puzzle rated exactly the requested tier. */
  exact: boolean;
}

/** A small fast seeded PRNG (mulberry32): the same seed always produces the
 *  same stream, which is what makes generated puzzles reproducible in specs. */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a unique puzzle aimed at `options.tier`: dig-and-rate attempts
 * until one rates exactly the tier (returned with `exact: true`), otherwise
 * the closest-rated one seen within the attempt budget (`exact: false`).
 *
 * Every returned puzzle is uniquely solvable by construction — a clue is only
 * ever removed while `countSolutions` still says one — so it passes the
 * new-puzzle view's validity gate and Play saves it with its rating.
 *
 * Returns `null` when no candidate was rated within the budget: only
 * reachable with a non-positive `attempts` (every dug puzzle rates), but the
 * contract is total, so the caller toasts and the user can try again.
 */
export function generatePuzzle(options: GenerateOptions): GeneratedPuzzle | null {
  const random = options.random ?? Math.random;
  const attempts = options.attempts ?? DEFAULT_ATTEMPTS;
  const targetRank = TIER_RANK.get(options.tier)!;

  let best: GeneratedPuzzle | null = null;
  let bestDistance = Infinity;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const grid = digMinimal(randomSolvedGrid(random), random);
    const tier = rateTier(toPuzzle(grid));
    // A dug puzzle always has work to rate (the first removal always keeps
    // uniqueness, so the board is never already solved), but the rating is
    // optional by contract — skip rather than guess.
    if (tier === null) continue;
    if (tier === options.tier) {
      return { grid, tier, exact: true };
    }
    const distance = Math.abs(TIER_RANK.get(tier)! - targetRank);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { grid, tier, exact: false };
    }
  }

  return best;
}

/**
 * A random solved grid: the box-structured Latin square `(3·(r%3) + ⌊r/3⌋ + c)
 * mod 9` under a digit relabel (1–9), then row and column permutations built
 * from two shuffled band triples each — output position i takes source band
 * `bands[⌊i/3⌋]`'s rows/columns in the shuffled within-band order, which keeps
 * every 3×3 box a digit-perfect block. Transposing with probability ½ adds
 * the last symmetry.
 */
function randomSolvedGrid(random: () => number): number[][] {
  const grid = emptyGrid();
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      grid[r][c] = (3 * (r % 3) + Math.floor(r / 3) + c) % 9;
    }
  }

  const digits = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8], random);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      grid[r][c] = digits[grid[r][c]] + 1;
    }
  }

  const rowOrder = bandOrder(random);
  const colOrder = bandOrder(random);
  const out = emptyGrid();
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      out[r][c] = grid[rowOrder[r]][colOrder[c]];
    }
  }

  if (random() < 0.5) {
    const transposed = emptyGrid();
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        transposed[c][r] = out[r][c];
      }
    }
    return transposed;
  }
  return out;
}

/** A row (or column) order from two shuffled triples: the bands keep their
 *  members together — output slots 0–2 take one source band's rows (in the
 *  shuffled within-band order), slots 3–5 the next, and so on. */
function bandOrder(random: () => number): number[] {
  const bands = shuffle([0, 1, 2], random);
  const within = shuffle([0, 1, 2], random);
  const order: number[] = [];
  for (const band of bands) {
    for (let w = 0; w < 3; w++) {
      order.push(band * 3 + within[w]);
    }
  }
  return order;
}

/**
 * Digs clues out of a solved grid: visits the 81 cells in random order and
 * removes each while the puzzle stays uniquely solvable (`countSolutions ===
 * 1` — the same bounded search the validity gate uses, stopping at two). One
 * shuffled pass, the standard minimal-ish dig; the result always keeps at
 * least the first removal (a lone missing digit has exactly one candidate),
 * so a dug grid is never already solved.
 */
function digMinimal(solved: number[][], random: () => number): number[][] {
  const grid = solved.map((row) => [...row]);
  const order = shuffle(
    Array.from({ length: 81 }, (_, index) => index),
    random,
  );
  for (const index of order) {
    const r = Math.floor(index / 9);
    const c = index % 9;
    const saved = grid[r][c];
    grid[r][c] = 0;
    if (countSolutions(toPuzzle(grid)) !== 1) {
      grid[r][c] = saved;
    }
  }
  return grid;
}

/** The raw digit grid as the solver/counter's `SudokuPuzzle`: clues are
 *  readonly cells, empties plain ones (the generator's output shape is the
 *  plain grid; the view turns it into cells). */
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

function emptyGrid(): number[][] {
  return Array.from({ length: 9 }, (): number[] => new Array(9).fill(0));
}

/** Fisher–Yates shuffle — returns the shuffled copy, leaving the input alone. */
function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
