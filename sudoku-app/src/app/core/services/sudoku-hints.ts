import strategiesJson from '../../sudoku/data/strategies.json';
import { BoardTier, StrategiesData, Strategy, StrategyTier } from '../../sudoku/models/strategy';
import { SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { findConflicts, isWrongEntry } from '../../sudoku/domain/validation';
import { createSolveState, TechniqueStep } from '../../sudoku/domain/solver/board';
import { ChainEnd, shortestChainToPlacement, stepsToNextPlacement } from '../../sudoku/domain/solver/solve';

/**
 * The hint engine behind the solve view's hint button: a pure gate over the
 * player's board that decides what the hint surface should say, in the order
 * the player asked for — completion first, then validity, then the chain of
 * techniques to the next digit.
 *
 * - **Solved** — every cell filled and nothing conflicting: on a saved puzzle
 *   (gated to exactly one solution by the new-puzzle view) that *is* the
 *   solution, so there is nothing left to hint.
 * - **Wrong** — an entry differs from the puzzle's stored solution: a chain
 *   computed over the current board would teach from a position the player
 *   cannot be in, so hints wait until the wrong entries are resolved (the
 *   solve view stamps solutions when the puzzle is saved — or lazily, for
 *   saves that predate the field). This single check is the whole validity
 *   gate on a stamped board: the solution is conflict-free, so a conflicting
 *   board always carries at least one wrong entry — conflicts are wrong
 *   entries, counted by the same message.
 * - **Stuck** — the board is consistent but no technique in the registry can
 *   fire: the technique set is exhausted on this position (the same verdict
 *   the rating calls "stuck" — a limitation of the technique set, not proof
 *   the puzzle is unsolvable).
 * - **Hint** — the chain of techniques to the next placement: the **shortest**
 *   chain the puzzle's tier allows when a tier is given (a hint never teaches
 *   above the puzzle's band, even when a shorter Expert route exists), falling
 *   back to the driver-faithful chain when the search comes up empty or there
 *   is no tier. The player's pencil marks never enter the computation — the
 *   solver sees placed digits only.
 *
 * Pure functions only (no injectable) — like `rateTier`, hints are derived
 * state, computed from the board when the button is pressed and never cached.
 */

// The JSON module import widens literal types, so the data is cast to its
// declared shape once — the same pattern `sudoku-difficulty.ts` uses.
const data = strategiesJson as unknown as StrategiesData;

/** Strategy id → the technique's guide content (name, description, rating). */
const techniqueById = new Map<string, Strategy>(
  data.techniques.map((technique) => [technique.id, technique]),
);

export type HintStatus = 'solved' | 'wrong' | 'stuck' | 'hint';

/** One technique in the chain: its guide content and the step it applies (the
 *  pattern and the eliminations/placements to visualize). */
export interface HintOption {
  strategyId: string;
  technique: Strategy;
  step: TechniqueStep;
  /** The step's conclusion in one plain-language line (see `conclusionFor`). */
  conclusion: string;
}

export interface HintAssessment {
  status: HintStatus;
  /** The message for a status that has no hint to show (`solved`, `wrong`,
   *  `stuck`) — the hint card renders it in place of the technique content —
   *  or, on a chain whose chain leads to no digit (`chainEnd` not
   *  `'placement'`), the explanatory line under the head. */
  message?: string;
  /** How many entries are wrong (status `wrong` only). */
  wrongCount?: number;
  /** The chain of steps (status `hint`): the shortest chain the tier allows
   *  when a tier is given, the driver-faithful chain otherwise — in the order
   *  they apply. A one-step chain that places renders as a single-line chain
   *  (the same card shape, one line — the next digit is one technique away). */
  chain?: HintOption[];
  /** Why the chain stopped: `'placement'` — it ended at its first placement,
   *  the payoff (the last line); `'stuck'` — the technique set was exhausted
   *  before any digit landed, or `'cap'` — the safety valve. Anything but
   *  `'placement'` means the chain leads to no value: the card shows the whole
   *  chain plus `message`, and highlights no payoff. */
  chainEnd?: ChainEnd;
}

/**
 * Assesses the player's board for a hint: the chain of techniques to the next
 * digit. The solver sees placed digits only — the player's pencil marks are
 * never consulted, so a wrong or incomplete note can never corrupt a hint into
 * confident wrong advice.
 *
 * `tier` — the saved puzzle's rating — caps the search: the chain is the
 * shortest path the tier's techniques allow, so a hint never teaches above the
 * puzzle's band. `'Beyond Expert'` and a missing tier (a legacy save) leave the
 * chain driver-faithful, uncapped.
 */
export function assessHints(puzzle: SudokuPuzzle, tier?: BoardTier): HintAssessment {
  if (puzzle.length === 0) {
    return { status: 'stuck', message: STUCK_MESSAGE };
  }

  // Completion first, as asked: a filled, conflict-free board is the solution
  // (saved puzzles have exactly one), so a full board needs no hint.
  const filled = puzzle.every((row) => row.every((cell) => cell.value));
  if (filled && findConflicts(puzzle).size === 0) {
    return { status: 'solved', message: SOLVED_MESSAGE };
  }

  // Validity — one check, against the stored solution: an entry that differs
  // is a digit the player cannot be sure of, and a chain computed over it
  // would teach from a position that does not exist. This single gate is the
  // whole validity check: the solution is conflict-free, so a conflicting
  // board always carries at least one wrong entry — the conflicts are simply
  // counted as the wrong entries they are. Boards with no stored solutions
  // (legacy saves the solve view could not derive) mark nothing.
  const wrong = puzzle.reduce(
    (count, row) => count + row.filter((cell) => isWrongEntry(cell)).length,
    0,
  );
  if (wrong > 0) {
    return {
      status: 'wrong',
      wrongCount: wrong,
      message: wrongMessage(wrong),
    };
  }

  // Valid and unfinished: the path to the next digit. With a tier, the engine
  // searches for the SHORTEST chain the tier's techniques allow — the hint
  // never teaches above the puzzle's band, even when a shorter route runs
  // through an Expert technique. Without a tier (a legacy save) — or beyond
  // the ladder — or when the bounded search finds nothing, the chain is the
  // driver's own prefix up to the first placement (or up to where the
  // technique set runs out, when it never places). Empty — nothing fires, the
  // technique set is stuck.
  const state = createSolveState(puzzle);
  const allowed = tier === undefined || tier === 'Beyond Expert' ? undefined : allowedForTier(tier);
  const found = allowed === undefined ? null : shortestChainToPlacement(state, { allowed });
  const { steps, end } = found ?? stepsToNextPlacement(state);
  if (steps.length === 0) {
    return { status: 'stuck', message: STUCK_MESSAGE };
  }
  const chain = optionsFor(steps);
  if (chain.length === 0) {
    return { status: 'stuck', message: STUCK_MESSAGE };
  }
  return end === 'placement'
    ? { status: 'hint', chain, chainEnd: end }
    : // The chain leads to no digit — the technique set ran out (or hit the
      // cap) before anything could be placed. Show the whole chain with the
      // explanatory message: the deductions are real, but the position is
      // beyond what the guide's techniques can advance.
      { status: 'hint', chain, chainEnd: end, message: NO_PAYOFF_CHAIN_MESSAGE };
}

/** The guide's tier order, easiest first — the cap's rank scale. Tiers are
 *  bands over the technique ratings (pinned by `strategy-guide.spec.ts`), so
 *  "tier ≤ T" and "rating ≤ the top of T's band" select the same techniques. */
const TIER_ORDER: Record<StrategyTier, number> = {
  Novice: 0,
  Beginner: 1,
  Intermediate: 2,
  Advanced: 3,
  Expert: 4,
};

/** The strategy ids a tier's cap allows: every technique in the tier or below
 *  it — the techniques the puzzle's rating promises are enough. */
function allowedForTier(tier: StrategyTier): ReadonlySet<string> {
  const rank = TIER_ORDER[tier];
  const allowed = new Set<string>();
  for (const technique of data.techniques) {
    if (TIER_ORDER[technique.difficulty.tier] <= rank) allowed.add(technique.id);
  }
  return allowed;
}

/** Maps solver steps to their guide content, dropping unknown ids (a step the
 *  guide cannot render). */
function optionsFor(steps: readonly TechniqueStep[]): HintOption[] {
  const options: HintOption[] = [];
  for (const step of steps) {
    const technique = techniqueById.get(step.strategyId);
    if (technique === undefined) continue; // unknown id — nothing to render
    options.push({
      strategyId: step.strategyId,
      technique,
      step,
      conclusion: conclusionFor(step),
    });
  }
  return options;
}

/** The technique's guide content, for a strategy id the registry knows. */
export function techniqueFor(strategyId: string): Strategy | undefined {
  return techniqueById.get(strategyId);
}

const SOLVED_MESSAGE = 'This puzzle is already solved — nothing left to hint.';

const STUCK_MESSAGE =
  'No technique from the strategies guide can fire on this position — it is beyond what the guide teaches. Try a fresh look, or generate a new puzzle.';

/** The chain card's line when the chain leads to no digit: the driver's own
 *  deductions ran out before anything could be placed — the position is beyond
 *  what the guide's techniques can advance (the rating's "Beyond Expert"
 *  verdict's shape mid-game). The chain itself is still shown, deductions and
 *  all — they are real, they just do not land a value. */
const NO_PAYOFF_CHAIN_MESSAGE =
  'This chain of deductions leads to no digit — the position is beyond the techniques in the guide. Try a fresh look, or generate a new puzzle.';

function wrongMessage(count: number): string {
  return count === 1
    ? '1 wrong entry — resolve it before taking a hint.'
    : `${count} wrong entries — resolve them before taking a hint.`;
}

/**
 * The step's conclusion in one plain-language line — what the technique
 * *does*, as opposed to the guide's description of why it works: placements
 * first ("Place 7 at r4c5"), then eliminations grouped by digit ("Remove
 * candidate 3 from r2c2, r5c8"). Every elimination removes a *candidate*
 * from an empty cell — the word keeps it apart from a placed digit — and
 * cell references are 1-based row/column (`r4c5`).
 */
export function conclusionFor(step: TechniqueStep): string {
  const parts: string[] = [];

  for (const placement of step.placements ?? []) {
    parts.push(`Place ${placement.digit} at ${cellRef(placement.index)}`);
  }

  const byDigit = new Map<number, number[]>();
  for (const elimination of step.eliminations ?? []) {
    for (const digit of elimination.digits) {
      const cells = byDigit.get(digit);
      if (cells) cells.push(elimination.index);
      else byDigit.set(digit, [elimination.index]);
    }
  }
  for (const [digit, cells] of [...byDigit].sort((a, b) => a[0] - b[0])) {
    parts.push(`Remove candidate ${digit} from ${cells.map(cellRef).join(', ')}`);
  }

  return parts.join('; ');
}

/** A cell index as a 1-based `r<row>c<col>` reference. */
function cellRef(index: number): string {
  return `r${Math.floor(index / 9) + 1}c${(index % 9) + 1}`;
}