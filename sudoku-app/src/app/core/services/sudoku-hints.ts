import strategiesJson from '../../sudoku/data/strategies.json';
import { BoardTier, StrategiesData, Strategy, StrategyTier } from '../../sudoku/models/strategy';
import { CandidateMark, CellValue, ISudokuCell, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { findConflicts } from '../../sudoku/domain/validation';
import { createSolveState, TechniqueStep } from '../../sudoku/domain/solver/board';
import {
  ChainEnd,
  nextSteps,
  shortestChainToPlacement,
  stepsToNextPlacement,
} from '../../sudoku/domain/solver/solve';

/**
 * The hint engine behind the solve view's hint button: a pure gate over the
 * player's board that decides what the hint surface should say, in the order
 * the player asked for — completion first, then validity, then the technique
 * (or the chain of techniques) that should come next.
 *
 * - **Solved** — every cell filled and nothing conflicting: on a saved puzzle
 *   (gated to exactly one solution by the new-puzzle view) that *is* the
 *   solution, so there is nothing left to hint.
 * - **Conflicting** — a placed digit repeats in a row, column, or box: the
 *   board is not a valid work position, so hints wait until it is resolved.
 * - **Stuck** — the board is consistent but no technique in the registry can
 *   fire: the technique set is exhausted on this position (the same verdict
 *   the rating calls "stuck" — a limitation of the technique set, not proof
 *   the puzzle is unsolvable).
 * - **Hint** — depending on the mode (see `HintMode`), either one entry per
 *   technique that can fire, in registry order (easiest first): the first is
 *   the technique the driver would apply next, the rest are the player's
 *   alternatives — or the chain of techniques to the next placement: the
 *   **shortest** chain the puzzle's tier allows when a tier is given (the
 *   notes-off hint never teaches above the puzzle's band), falling back to the
 *   driver-faithful chain when the search comes up empty.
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

export type HintStatus = 'solved' | 'conflicting' | 'stuck' | 'hint';

/** Which card the engine computes for a board that has a hint:
 *  - `'step'` — the next single step (the notes-on surface): every technique
 *    that can fire, registry order, the first the driver would apply next.
 *  - `'chain'` — the path to the next digit (the notes-off surface): the page
 *    is closed, so the hint carries the reasoning the pencil would otherwise
 *    do — the chain of techniques up to the first placement. With a tier
 *    (the saved puzzle's rating), the chain is the **shortest** path the tier
 *    allows (`shortestChainToPlacement`): a hint never teaches a technique
 *    above the puzzle's band, even when a shorter Expert route exists. Without
 *    a tier — or when the search finds nothing within its bounds — the chain
 *    is the driver-faithful one (`stepsToNextPlacement`). A one-step chain that
 *    places degrades to the `'step'` card (the next digit is one technique away
 *    — there is no path to show), limited to the techniques that end in a
 *    placement: notes off, the card's promise is the next digit, so an
 *    elimination-only option would land no value. A chain that never places is
 *    shown in full with a message: the deductions are real, the position is
 *    beyond what the guide's techniques can advance (see `chainEnd`). */
export type HintMode = 'step' | 'chain';

/** One technique that can fire on the board: its guide content and the step
 *  it would apply (the pattern and the eliminations/placements to visualize). */
export interface HintOption {
  strategyId: string;
  technique: Strategy;
  step: TechniqueStep;
  /** The step's conclusion in one plain-language line (see `conclusionFor`).
   *  Step mode (notes on) filters it to the eliminations that are **new**
   *  against the player's marks — struck (`false`) eliminations are never
   *  re-taught; chain mode (notes off — the page is closed) leaves it the
   *  plain, unfiltered conclusion. */
  conclusion: string;
  /** Step mode only: what the player's pencil marks say about this step —
   *  confirmations of their own deductions and discrepancies between the step
   *  and a note they hold (Policy 1). Absent when the marks are silent about
   *  the step, and never set in chain mode. The deduction itself is always
   *  sound — the solver never reasons from the marks — so these only confirm
   *  or question, never replace. */
  annotations?: StepAnnotation[];
}

/** One thing the player's pencil marks say about a hinted step — the notes-on
 *  surface engaging with the player's own work (Policy 1). */
export interface StepAnnotation {
  /** `confirmed` — the player's written candidate matches the step (their own
   *  naked single, validated by the solver); `discrepancy` — the step rules
   *  out a candidate the player wrote, or places a digit the player struck. */
  kind: 'confirmed' | 'discrepancy';
  message: string;
}

export interface HintAssessment {
  status: HintStatus;
  /** The message for a status that has no hint to show (`solved`,
   *  `conflicting`, `stuck`) — the hint card renders it in place of the
   *  technique content — or, on a chain card whose chain leads to no digit
   *  (`chainEnd` not `'placement'`), the explanatory line under the head. */
  message?: string;
  /** How many cells conflict (status `conflicting` only). */
  conflictCount?: number;
  /** Every technique that can fire, registry order (status `hint` in `'step'`
   *  mode), or — in `'chain'` mode when the chain is a single step that places
   *  (the single-step card) — only the techniques whose step ends in a
   *  placement: notes off, the options are the digits the player can land
   *  (capped to the tier's techniques when a tier is given). */
  options?: HintOption[];
  /** The chain of steps (status `hint`, `'chain'` mode only, when the chain is
   *  not a single step that places): the shortest chain the tier allows when a
   *  tier is given, the driver-faithful chain otherwise — in the order they
   *  apply. Mutually exclusive with `options`. */
  chain?: HintOption[];
  /** Why the chain stopped (`chain` mode only): `'placement'` — it ended at
   *  its first placement, the payoff (the last line); `'stuck'` — the
   *  technique set was exhausted before any digit landed, or `'cap'` — the
   *  safety valve. Anything but `'placement'` means the chain leads to no
   *  value: the card shows the whole chain plus `message`, and highlights
   *  no payoff. */
  chainEnd?: ChainEnd;
}

/**
 * Assesses the player's board for a hint. The solver sees placed digits only —
 * pencil marks are the player's own suggestions and never feed a *deduction*,
 * so a wrong or incomplete note can never corrupt a hint into confident wrong
 * advice. In `'step'` mode (notes on) the marks still shape the *presentation*
 * (Policy 1): struck eliminations are not re-taught, and the card confirms the
 * player's own deductions and surfaces discrepancies with their notes (see
 * `notesForStep`). `'chain'` mode (notes off — the page is closed) ignores the
 * marks entirely.
 *
 * `tier` — the saved puzzle's rating — caps the chain mode's search: the chain
 * is the shortest path the tier's techniques allow, so a hint never teaches
 * above the puzzle's band. `'Beyond Expert'` and a missing tier (a legacy save)
 * leave the chain driver-faithful, uncapped. Step mode ignores the tier: its
 * options are the player's explicit choice of alternatives, every firing
 * technique included.
 */
export function assessHints(
  puzzle: SudokuPuzzle,
  mode: HintMode = 'step',
  tier?: BoardTier,
): HintAssessment {
  if (puzzle.length === 0) {
    return { status: 'stuck', message: STUCK_MESSAGE };
  }

  // Completion first, as asked: a filled, conflict-free board is the solution
  // (saved puzzles have exactly one), so a full board needs no hint.
  const filled = puzzle.every((row) => row.every((cell) => cell.value));
  const conflicts = findConflicts(puzzle);
  if (filled) {
    return conflicts.size === 0
      ? { status: 'solved', message: SOLVED_MESSAGE }
      : {
          status: 'conflicting',
          conflictCount: conflicts.size,
          message: conflictMessage(conflicts.size),
        };
  }

  // Not complete: validity next — a conflicting board is not a position to
  // reason from, so the hint waits for the entries to be resolved.
  if (conflicts.size > 0) {
    return {
      status: 'conflicting',
      conflictCount: conflicts.size,
      message: conflictMessage(conflicts.size),
    };
  }

  // Valid and unfinished: what the card shows depends on the mode. The solver
  // ignores pencil marks, readonly-ness, and `needsCheck` — it works purely
  // from the placed digits, exactly like the rating does.
  const state = createSolveState(puzzle);

  if (mode === 'chain') {
    // The path to the next digit. With a tier, the engine searches for the
    // SHORTEST chain the tier's techniques allow — the hint never teaches above
    // the puzzle's band, even when a shorter route runs through an Expert
    // technique. Without a tier (a legacy save) — or beyond the ladder — or
    // when the bounded search finds nothing, the chain is the driver's own
    // prefix up to the first placement (or up to where the technique set runs
    // out, when it never places). Empty — nothing fires, the technique set is
    // stuck. One step that places — the next technique places immediately:
    // there is no path to show, and the card degrades to the single-step one
    // (the options limited to techniques that end in a placement, capped to
    // the tier's). Notes are off on this surface (the page is closed), so the
    // card is the plain, truth-only one — the marks are never consulted.
    const allowed = tier === undefined || tier === 'Beyond Expert' ? undefined : allowedForTier(tier);
    const found =
      allowed === undefined ? null : shortestChainToPlacement(state, { allowed });
    const { steps, end } = found ?? stepsToNextPlacement(state);
    if (steps.length === 0) {
      return { status: 'stuck', message: STUCK_MESSAGE };
    }
    if (end === 'placement' && steps.length === 1) {
      // The page is closed and the card's promise is the next digit, so the
      // options are limited to the techniques that end in a placement — an
      // elimination-only technique firing alongside the single would
      // otherwise offer a hint that lands no value. The technique that placed
      // is always among them (it is the step that placed — that is why the
      // chain is one step), so the card is never empty. The tier cap trims the
      // options to the band's techniques; only in the degenerate case where
      // the cap empties the list (the driver's placing technique sits above
      // the saved tier — a board the player has steered off the solution) does
      // the uncapped list stand in.
      const placing = nextSteps(state).filter(places);
      const capped = allowed === undefined ? placing : placing.filter((s) => allowed.has(s.strategyId));
      return stepCard(capped.length > 0 ? capped : placing);
    }
    const chainOptions = optionsFor(steps);
    if (chainOptions.length === 0) {
      return { status: 'stuck', message: STUCK_MESSAGE };
    }
    return end === 'placement'
      ? { status: 'hint', chain: chainOptions, chainEnd: end }
      : // The chain leads to no digit — the technique set ran out (or hit the
        // cap) before anything could be placed. Show the whole chain with the
        // explanatory message: the deductions are real, but the position is
        // beyond what the guide's techniques can advance.
        { status: 'hint', chain: chainOptions, chainEnd: end, message: NO_PAYOFF_CHAIN_MESSAGE };
  }

  // Step mode (notes on): the card is notes-aware (Policy 1) — the player's
  // marks filter what each conclusion says and surface confirmations and
  // discrepancies. The deductions themselves are unchanged: the solver still
  // reasons only from placed digits.
  return stepCard(nextSteps(state), puzzle);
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

/** True when a step lands a digit — the chain mode's payoff filter. */
function places(step: TechniqueStep): boolean {
  return step.placements !== undefined && step.placements.length > 0;
}

/** The single-step card: every technique that can fire, registry order — the
 *  first the driver would apply next, the rest the player's alternatives.
 *  With `puzzle` (step mode — notes on), every option is notes-aware (Policy
 *  1): its conclusion drops the eliminations the player already struck, and
 *  the marks' confirmations and discrepancies are annotated. Without it (the
 *  chain mode's one-step fallback — notes off, the page is closed), the card
 *  is the plain, truth-only one. */
function stepCard(steps: readonly TechniqueStep[], puzzle?: SudokuPuzzle): HintAssessment {
  const options = optionsFor(steps);
  if (options.length === 0) {
    return { status: 'stuck', message: STUCK_MESSAGE };
  }
  if (puzzle !== undefined) {
    for (const option of options) {
      const aware = notesForStep(option.step, puzzle);
      option.conclusion = aware.conclusion;
      if (aware.annotations.length > 0) {
        option.annotations = aware.annotations;
      }
    }
  }
  return { status: 'hint', options };
}

/** Maps solver steps to their guide content, dropping unknown ids (a step the
 *  guide cannot render). Each option starts with the plain, unfiltered
 *  conclusion; step mode replaces it with the notes-aware one (see
 *  `notesForStep`). */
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

/** What the player's marks say about a step, and the conclusion they leave to
 *  hear — Policy 1 (docs/notes-and-hints.md, Decision 5). The deduction is
 *  fixed (the step is the solver's, from placed digits only); the marks shape
 *  only the presentation:
 *
 *  - **Struck eliminations are never re-taught**: an elimination whose slot the
 *    player already struck (`false`) is dropped from the conclusion — the hint
 *    shows only what is new relative to their notes.
 *  - **Discrepancies are surfaced, not swallowed**: an elimination that rules
 *    out a candidate the player *wrote* (`true`), or a placement the player
 *    *struck*, is annotated — the card says so instead of silently
 *    contradicting or ignoring the notes.
 *  - **Confirmations**: a placement whose cell holds exactly one written
 *    candidate that matches it confirms the player's own naked single — the
 *    notes are part of the user's solution, and the solver validates it.
 *
 *  Untouched (`null`) slots are "no opinion": they never annotate, and the
 *  computed truth stands in for them. Read-only — the puzzle is never
 *  mutated. */
function notesForStep(
  step: TechniqueStep,
  puzzle: SudokuPuzzle,
): { conclusion: string; annotations: StepAnnotation[] } {
  const annotations: StepAnnotation[] = [];
  const freshEliminations: NonNullable<TechniqueStep['eliminations']> = [];

  for (const elimination of step.eliminations ?? []) {
    const cell = cellAt(puzzle, elimination.index);
    const freshDigits: number[] = [];
    for (const digit of elimination.digits) {
      const mark = markOf(cell, digit);
      if (mark === false) {
        // the player already struck this candidate — never re-taught
        continue;
      }
      freshDigits.push(digit);
      if (mark === true) {
        // they wrote it, and the technique rules it out — surface the clash
        annotations.push({
          kind: 'discrepancy',
          message: `You wrote ${digit} at ${cellRef(elimination.index)}, but this technique rules it out.`,
        });
      }
    }
    if (freshDigits.length > 0) {
      freshEliminations.push({ index: elimination.index, digits: freshDigits });
    }
  }

  for (const placement of step.placements ?? []) {
    const cell = cellAt(puzzle, placement.index);
    const written = writtenDigits(cell);
    if (written.length === 1 && written[0] === placement.digit) {
      // their own naked single, validated — confirm rather than re-derive
      annotations.push({
        kind: 'confirmed',
        message: `Confirmed — ${placement.digit} is the only candidate you wrote at ${cellRef(placement.index)}.`,
      });
    } else if (markOf(cell, placement.digit) === false) {
      // they struck the digit the technique places — surface the clash
      annotations.push({
        kind: 'discrepancy',
        message: `You struck ${placement.digit} at ${cellRef(placement.index)}, but this technique places it there.`,
      });
    }
    // zero written, or a written digit that is not the placement: no opinion
    // worth answering (an incomplete shortlist is not a false single — the
    // solver's deduction stands on its own)
  }

  return {
    conclusion: conclusionFrom(step.placements, freshEliminations),
    annotations,
  };
}

/** The cell at a row-major board index, or `undefined` for a malformed board. */
function cellAt(puzzle: SudokuPuzzle, index: number): ISudokuCell | undefined {
  return puzzle[Math.floor(index / 9)]?.[index % 9];
}

/** The player's mark on one candidate slot — `null` (no opinion) for a missing
 *  cell or slot. */
function markOf(cell: ISudokuCell | undefined, digit: number): CandidateMark {
  return cell?.possibleValues[String(digit) as CellValue] ?? null;
}

/** The digits the player wrote (`true`) on a cell, ascending. */
function writtenDigits(cell: ISudokuCell | undefined): number[] {
  if (cell === undefined) return [];
  const written: number[] = [];
  for (let digit = 1; digit <= 9; digit++) {
    if (cell.possibleValues[String(digit) as CellValue] === true) {
      written.push(digit);
    }
  }
  return written;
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

function conflictMessage(count: number): string {
  return `${count} conflicting cell(s) — resolve them before taking a hint.`;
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
  return conclusionFrom(step.placements, step.eliminations);
}

type Placement = NonNullable<TechniqueStep['placements']>[number];
type Elimination = NonNullable<TechniqueStep['eliminations']>[number];

/** The conclusion built from explicit placements and eliminations — the core
 *  behind `conclusionFor`, so a filtered elimination list (step mode's
 *  notes-aware conclusion) renders through the exact same wording. */
function conclusionFrom(
  placements: readonly Placement[] | undefined,
  eliminations: readonly Elimination[] | undefined,
): string {
  const parts: string[] = [];

  for (const placement of placements ?? []) {
    parts.push(`Place ${placement.digit} at ${cellRef(placement.index)}`);
  }

  const byDigit = new Map<number, number[]>();
  for (const elimination of eliminations ?? []) {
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