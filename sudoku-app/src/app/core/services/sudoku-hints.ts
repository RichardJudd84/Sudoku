import strategiesJson from '../../sudoku/data/strategies.json';
import { StrategiesData, Strategy } from '../../sudoku/models/strategy';
import { SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { findConflicts } from '../../sudoku/domain/validation';
import { createSolveState, TechniqueStep } from '../../sudoku/domain/solver/board';
import { nextSteps } from '../../sudoku/domain/solver/solve';

/**
 * The hint engine behind the solve view's hint button: a pure gate over the
 * player's board that decides what the hint surface should say, in the order
 * the player asked for — completion first, then validity, then the technique
 * that should come next.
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
 * - **Hint** — one entry per technique that can fire, in registry order
 *   (easiest first): the first is the technique the driver would apply next,
 *   the rest are the player's alternatives.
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

/** One technique that can fire on the board: its guide content and the step
 *  it would apply (the pattern and the eliminations/placements to visualize). */
export interface HintOption {
  strategyId: string;
  technique: Strategy;
  step: TechniqueStep;
}

export interface HintAssessment {
  status: HintStatus;
  /** The message for a status that has no hint to show (`solved`,
   *  `conflicting`, `stuck`) — the hint card renders it in place of the
   *  technique content. */
  message?: string;
  /** How many cells conflict (status `conflicting` only). */
  conflictCount?: number;
  /** Every technique that can fire, registry order (status `hint` only). */
  options?: HintOption[];
}

/**
 * Assesses the player's board for a hint. The solver sees placed digits only —
 * pencil marks are the player's own suggestions and never feed a hint.
 */
export function assessHints(puzzle: SudokuPuzzle): HintAssessment {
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

  // Valid and unfinished: every technique that can fire, easiest first. The
  // solver ignores pencil marks, readonly-ness, and `needsCheck` — it works
  // purely from the placed digits, exactly like the rating does.
  const steps = nextSteps(createSolveState(puzzle));
  if (steps.length === 0) {
    return { status: 'stuck', message: STUCK_MESSAGE };
  }
  const options: HintOption[] = [];
  for (const step of steps) {
    const technique = techniqueById.get(step.strategyId);
    if (technique === undefined) continue; // unknown id — nothing to render
    options.push({ strategyId: step.strategyId, technique, step });
  }
  return options.length > 0 ? { status: 'hint', options } : { status: 'stuck', message: STUCK_MESSAGE };
}

/** The technique's guide content, for a strategy id the registry knows. */
export function techniqueFor(strategyId: string): Strategy | undefined {
  return techniqueById.get(strategyId);
}

const SOLVED_MESSAGE = 'This puzzle is already solved — nothing left to hint.';

const STUCK_MESSAGE =
  'No technique from the strategies guide can fire on this position — it is beyond what the guide teaches. Try a fresh look, or generate a new puzzle.';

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