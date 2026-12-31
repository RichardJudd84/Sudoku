import strategiesJson from '../../sudoku/data/strategies.json';
import { BoardTier, StrategiesData } from '../../sudoku/models/strategy';
import {
  CellValue,
  IPossibleValues,
  ISudokuCell,
  SudokuPuzzle,
} from '../../sudoku/models/sudoku-models';
import { cellValues } from '../../sudoku/models/sudoku-constants';
import { countSolutions } from '../../sudoku/domain/solver/solutions';
import { rateTier } from './sudoku-difficulty';
import { BEYOND_EXPERT_PATTERNS } from './beyond-expert-patterns';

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
 * explains. Measured dig distribution (120 seeds, before the Novice split):
 * the old Beginner band 65% — re-measured after the split as Novice ~40% and
 * Beginner ~20% (40 seeds) — Expert 23%, Intermediate and Advanced ~6% each;
 * so the default budget misses a rare tier with probability ≈ 0.94^120 ≈
 * 0.06%, at ~8 ms per attempt (worst case around a second — which is why the
 * view paints its busy overlay first).
 *
 * `'Novice'` digs, but **capped and verified** — not to minimality. A
 * minimal-dig Novice puzzle (21–27 clues) rates Novice yet demands cycling:
 * measured, hidden singles alone finish only 12 of 24 such puzzles, so a
 * beginner must switch methods mid-solve and can get stuck. The Novice path
 * therefore stops digging at a clue floor ({@link NOVICE_CLUE_FLOOR}, a denser,
 * kinder board) and serves the result only when `rateTier` still says Novice.
 * Under the pure ladder that rating *is* the promise: the Novice band holds
 * exactly one technique (hidden single), and the driver tries it first, so a
 * Novice rating means the trace never left hidden-single scanning — a child
 * who knows that one method finishes the puzzle with no method-switching.
 * (The old both-methods gate this replaced asked more than the tier promises.)
 *
 * `'Beyond Expert'` never digs: measured, zero of 120 random digs rated
 * Beyond Expert — a random minimal puzzle is too kind to the technique set.
 * The tier is served instead from a library of published hard grids
 * (`beyond-expert-patterns.ts`), each shuffled into a fresh variant by
 * Sudoku isomorphisms — a random orientation, a digit relabel, band/stack
 * permutations — which preserve uniqueness exactly. The technique-set
 * solver's trace is order-dependent, though, so a rare orientation of a
 * pattern can fall to a technique path its canonical one misses: each
 * variant is verified (`rateTier` still says Beyond Expert) before it is
 * served, and reshuffled on a miss — see {@link PATTERN_ATTEMPTS}.
 */

// The JSON module import widens literal types, so the data is cast to its
// declared shape once (same pattern as sudoku-difficulty.ts); the shape is
// pinned at runtime by strategy-guide.spec.ts.
const data = strategiesJson as unknown as StrategiesData;

/** The tiers the picker offers, easiest first — the guide's own scale order,
 *  with `'Beyond Expert'` last. The guide's five tiers are dug — Novice
 *  capped at a clue floor and verified to still rate Novice (see
 *  {@link NOVICE_CLUE_FLOOR}), the other four to minimality — and the sixth
 *  is served from the curated pattern library, because a dig cannot reach it
 *  (measured: zero Beyond Expert ratings across 120 random digs — a random
 *  minimal puzzle is too kind to the technique set). */
export const GENERATABLE_TIERS: BoardTier[] = [
  ...data.difficultyScale.tiers.map((band) => band.tier),
  'Beyond Expert',
];

/** Tier → its rank on the scale; the distance between two tiers is the
 *  difference of their ranks, which is how the closest puzzle is picked when
 *  the exact tier cannot be reached within the attempt budget. */
const TIER_RANK = new Map<BoardTier, number>(
  GENERATABLE_TIERS.map((tier, rank) => [tier, rank] as [BoardTier, number]),
);

/** The default attempt budget — see the module doc for the measurement
 *  behind it (rare tiers hit ~6% of digs; 120 attempts miss with probability
 *  ~0.06%, at ~8 ms per attempt). */
const DEFAULT_ATTEMPTS = 120;

/** How many reshuffles to spend before serving an unverified Beyond Expert
 *  variant. The pattern's rating is pinned for its canonical orientation, but
 *  the technique-set solver's trace is order-dependent — a rare orientation of
 *  a pattern can fall to a technique path the canonical one misses (measured:
 *  32/500 raw variants rate below Beyond Expert, every one an AI Escargot
 *  orientation; 0/400 for the other four patterns). The loop absorbs those
 *  misses: at AI Escargot's measured ~32% miss rate, exhausting 16 attempts
 *  is ≈ 1e-8 likely — and if it ever happened, the last variant would be
 *  served with its true rating and `exact: false`, the view's closest-tier
 *  toast explaining, exactly as for a dig miss. */
const PATTERN_ATTEMPTS = 16;

/** The clue floor for the Novice dig: digging stops removing clues once the
 *  board is this dense, so a Novice puzzle carries ~36 clues instead of the
 *  21–27 a minimal dig leaves. Motivation (measured over 24 seeds): a
 *  minimal-dig Novice puzzle rates Novice yet makes a beginner cycle between
 *  methods — hidden singles alone finish only 12 of them — while at this floor
 *  every sampled board is finished by hidden-single scanning alone (24/24),
 *  which is what the tier promises. The floor is a clue-*density* guarantee,
 *  not a solvability one: the branch still verifies `rateTier === 'Novice'`
 *  before serving, and under the pure ladder that check *is* the solvability
 *  promise (the Novice band holds only hidden single, and the driver tries it
 *  first, so a Novice rating means the trace never left hidden-single
 *  scanning). */
const NOVICE_CLUE_FLOOR = 36;

export interface GenerateOptions {
  /** The tier to aim for — any board tier, the picker's own list. */
  tier: BoardTier;
  /** The randomness source (default `Math.random`); seed it for
   *  reproducible puzzles — see {@link mulberry32}. */
  random?: () => number;
  /** How many dig-and-rate attempts to spend before settling for the closest
   *  tier (default: {@link DEFAULT_ATTEMPTS}). Ignored for `'Beyond Expert'`,
   *  which is served from the pattern library behind its own verify-and-
   *  reshuffle loop (see {@link PATTERN_ATTEMPTS}). */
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
 * Generates a unique puzzle aimed at `options.tier`.
 *
 * `'Beyond Expert'` is served from the curated pattern library: a random
 * pattern shuffled into a fresh variant by Sudoku isomorphisms (uniqueness
 * preserved exactly), then verified — the technique-set solver's trace is
 * order-dependent, so a rare orientation can fall to a technique path the
 * canonical one misses, and the variant is reshuffled until `rateTier` still
 * says Beyond Expert (the odds of exhausting the reshuffle budget are ≈ 1e-8;
 * see {@link PATTERN_ATTEMPTS}). No digging, no attempt budget: the loop
 * either serves an exact variant or, at those odds, the last one with its
 * true rating and `exact: false`.
 *
 * `'Novice'` digs capped and verified: the dig stops at {@link NOVICE_CLUE_FLOOR}
 * clues, and the board is served only when `rateTier` still says Novice. Under
 * the pure ladder that rating is the tier's actual promise — the Novice band
 * holds exactly one technique (hidden single), and the driver tries it first,
 * so a Novice rating means the solve trace never left hidden-single scanning:
 * a child who knows that one method finishes the puzzle, no method-switching.
 * Reshuffles until the check passes (measured: nearly every capped dig does —
 * at this floor every sampled board was hidden-single-finishable); exhausting
 * the budget is effectively unreachable and returns `null`, which the caller
 * toasts.
 *
 * Every other tier digs: dig-and-rate attempts until one rates exactly the
 * tier (returned with `exact: true`), otherwise the closest-rated one seen
 * within the attempt budget (`exact: false`).
 *
 * Every returned puzzle is uniquely solvable by construction — a clue is only
 * ever removed while `countSolutions` still says one, and a pattern variant
 * is an isomorphism of a pattern the library spec pins as unique — so it
 * passes the new-puzzle view's validity gate and Play saves it with its
 * rating.
 *
 * Returns `null` when no candidate passed within the budget: only reachable
 * with a non-positive `attempts` on a dug tier (every dug puzzle rates), by a
 * Novice whose every capped dig missed the Novice-rating check (effectively
 * unreachable at this floor), or — at ≈ 1e-8 odds — by a Beyond Expert whose
 * every reshuffle missed its verification. The contract is total, so the
 * caller toasts and the user can try again.
 */
export function generatePuzzle(options: GenerateOptions): GeneratedPuzzle | null {
  const random = options.random ?? Math.random;

  if (options.tier === 'Beyond Expert') {
    // The pattern's rating is pinned for its canonical orientation, but the
    // technique-set solver's trace is order-dependent: a rare orientation of
    // a pattern can fall to a technique path the canonical one misses
    // (measured: every raw miss is an AI Escargot orientation). Each variant
    // is therefore verified before it is served — reshuffle until `rateTier`
    // still says Beyond Expert. The odds of exhausting the budget are ≈ 1e-8
    // (see {@link PATTERN_ATTEMPTS}); should they ever happen, the last
    // variant is served with its true rating and `exact: false` — the view's
    // closest-tier toast explains, exactly as for a dig miss.
    let last: GeneratedPuzzle | null = null;
    for (let attempt = 0; attempt < PATTERN_ATTEMPTS; attempt++) {
      const grid = patternVariant(random);
      const tier = rateTier(toPuzzle(grid));
      if (tier === 'Beyond Expert') {
        return { grid, tier, exact: true };
      }
      // a variant the technique set can finish still rates honestly — keep
      // it as the fallback (a null rating is impossible for a 21–23-clue
      // pattern, but the contract is total: skip rather than guess)
      if (tier !== null) {
        last = { grid, tier, exact: false };
      }
    }
    return last;
  }

  const attempts = options.attempts ?? DEFAULT_ATTEMPTS;

  if (options.tier === 'Novice') {
    // Capped dig + Novice-rating check: the floor keeps the board dense, and
    // the rating is the tier's actual promise. Under the pure ladder the
    // Novice band holds exactly one technique (hidden single) and the driver
    // tries it first, so `rateTier === 'Novice'` means the solve trace never
    // left hidden-single scanning — a child who knows that one method finishes
    // the puzzle, no method-switching. (No separate solvability gate: the
    // rating *is* the gate, and it is checked per served puzzle because the
    // technique-set trace is order-dependent — gotcha 21.) Nearly every capped
    // dig passes at this floor (measured: every sampled board was
    // hidden-single-finishable), so the budget is never close to exhausted;
    // exhausting it is effectively unreachable and returns null, which the
    // caller toasts.
    for (let attempt = 0; attempt < attempts; attempt++) {
      const grid = dig(randomSolvedGrid(random), random, NOVICE_CLUE_FLOOR);
      const tier = rateTier(toPuzzle(grid));
      if (tier === 'Novice') {
        return { grid, tier, exact: true };
      }
    }
    return null;
  }

  const targetRank = TIER_RANK.get(options.tier)!;

  let best: GeneratedPuzzle | null = null;
  let bestDistance = Infinity;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const grid = dig(randomSolvedGrid(random), random, 0);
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
 * A fresh variant of a random pattern from the Beyond Expert library: the
 * pattern is picked at random, then shuffled by Sudoku isomorphisms — a random
 * orientation (the dihedral group's eight rotations and reflections), a digit
 * relabel, and band/stack permutations. Each step maps solutions to solutions,
 * so the variant keeps the pattern's uniqueness exactly — which is why the
 * library spec pins the base grids, not the variants. The technique-set
 * solver's trace is order-dependent, though (a rare orientation can fall to a
 * technique path its canonical one misses), so the caller verifies each
 * variant's rating before serving it — see {@link PATTERN_ATTEMPTS}.
 */
function patternVariant(random: () => number): number[][] {
  const pattern = BEYOND_EXPERT_PATTERNS[Math.floor(random() * BEYOND_EXPERT_PATTERNS.length)];

  // orientation: 0–3 quarter turns, then a coin-flip mirror — the 8 D4 elements
  let grid = pattern.grid.map((row) => [...row]);
  const turns = Math.floor(random() * 4);
  for (let t = 0; t < turns; t++) {
    grid = rotate90(grid);
  }
  if (random() < 0.5) {
    grid = grid.map((row) => [...row].reverse());
  }

  // digit relabel: a shuffled 1–9
  const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], random);
  grid = grid.map((row) => row.map((digit) => (digit === 0 ? 0 : digits[digit - 1])));

  // band permutations: rows and columns keep their 3-row/3-column bands
  const rowOrder = bandOrder(random);
  const colOrder = bandOrder(random);
  const out = emptyGrid();
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      out[r][c] = grid[rowOrder[r]][colOrder[c]];
    }
  }
  return out;
}

/** Rotates a grid 90° clockwise: the cell at (r, c) lands at (c, 8 − r). */
function rotate90(grid: number[][]): number[][] {
  const out = emptyGrid();
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      out[c][8 - r] = grid[r][c];
    }
  }
  return out;
}

/**
 * Digs clues out of a solved grid: visits the 81 cells in random order and
 * removes each while the puzzle stays uniquely solvable (`countSolutions ===
 * 1` — the same bounded search the validity gate uses, stopping at two). One
 * shuffled pass. A `floor` of 0 runs the pass to exhaustion — the standard
 * minimal-ish dig (measured: 21–27 clues); a positive floor stops removing
 * once the board is dense enough (the Novice path — see
 * {@link NOVICE_CLUE_FLOOR}). The result always keeps at least the first
 * removal (a lone missing digit has exactly one candidate), so a dug grid is
 * never already solved.
 */
function dig(solved: number[][], random: () => number, floor: number): number[][] {
  const grid = solved.map((row) => [...row]);
  const order = shuffle(
    Array.from({ length: 81 }, (_, index) => index),
    random,
  );
  let clues = 81;
  for (const index of order) {
    if (clues <= floor) break;
    const r = Math.floor(index / 9);
    const c = index % 9;
    const saved = grid[r][c];
    grid[r][c] = 0;
    if (countSolutions(toPuzzle(grid)) !== 1) {
      grid[r][c] = saved;
    } else {
      clues--;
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
    values[value] = null; // untouched — a blank mark grid, the paper default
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
