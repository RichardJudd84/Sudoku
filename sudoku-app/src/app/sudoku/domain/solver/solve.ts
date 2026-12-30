import { SudokuPuzzle } from '../../models/sudoku-models';
import { applyStep, createSolveState, isSolved, SolveState, TechniqueStep } from './board';
import { TECHNIQUES } from './techniques/registry';

/**
 * The solve driver and the difficulty rating.
 *
 * The driver walks the technique registry in order (easiest first, matching
 * the ratings in `strategies.json`), applies the first technique that fires,
 * and restarts the scan after every application. A technique whose step is
 * illegal or changes nothing is skipped, so the loop always makes progress or
 * stops. The result is a deterministic trace of the techniques needed to
 * solve the puzzle — the basis of the rating.
 *
 * The rating is the hardest technique in the trace, looked up from the
 * app-supplied rating map (fed from `strategies.json`). A puzzle that the
 * technique set cannot finish ("stuck") is still rated by what it took to get
 * there; "stuck" is a limitation of the technique set, not a proof that the
 * puzzle is unsolvable (there is no solver-completeness claim here — see the
 * known-issues note).
 */

/** One applied technique step, in solve order. */
export interface TraceEntry {
  strategyId: string;
  step: TechniqueStep;
}

export interface SolveResult {
  /** True when every cell was filled. */
  solved: boolean;
  /** The techniques applied, in order. */
  trace: TraceEntry[];
  /** Why the driver stopped: solved, stuck (no technique fires), or the cap. */
  stopped: 'solved' | 'stuck' | 'cap';
  /** The board when the driver stopped: the solution, or the partial state. */
  grid: number[];
}

/** Safety valve: a technique-driven solve needs far fewer steps than this. */
const MAX_ITERATIONS = 2000;

/**
 * Solves `puzzle` with the technique registry and returns the trace. Pure:
 * the input puzzle is not mutated.
 */
export function solve(puzzle: SudokuPuzzle): SolveResult {
  let state: SolveState = createSolveState(puzzle);
  const trace: TraceEntry[] = [];

  for (let iteration = 0; !isSolved(state); iteration++) {
    if (iteration >= MAX_ITERATIONS) {
      return { solved: false, trace, stopped: 'cap', grid: state.grid };
    }

    let applied = false;
    for (const technique of TECHNIQUES) {
      const step = technique.find(state);
      if (step === null) continue;

      const next = applyStep(state, step);
      if (next === null) continue; // illegal step — try the next technique
      if (sameState(state, next)) continue; // no-op step — try the next technique

      state = next;
      trace.push({ strategyId: technique.strategyId, step });
      applied = true;
      break; // restart the scan with the easiest firing technique
    }

    if (!applied) {
      return { solved: false, trace, stopped: 'stuck', grid: state.grid };
    }
  }

  return { solved: true, trace, stopped: 'solved', grid: state.grid };
}

/**
 * The difficulty rating of `puzzle`: the highest technique rating in its
 * solve trace, from the app-supplied map (strategy id → rating, fed from
 * `strategies.json`). Unknown ids contribute nothing. An empty trace (a
 * puzzle with no work to do) rates 0.
 */
export function ratePuzzle(puzzle: SudokuPuzzle, ratings: Record<string, number>): number {
  const { trace } = solve(puzzle);
  let rating = 0;
  for (const entry of trace) {
    const value = ratings[entry.strategyId];
    if (value !== undefined && value > rating) rating = value;
  }
  return rating;
}

/**
 * Every technique that can fire on `state` right now — the hint feature's
 * picker feed. Walks the registry in order (the same order the driver walks)
 * and keeps each technique's first step that is legal (`applyStep` accepts it)
 * and not a no-op, applying the same two checks the driver applies. The first
 * entry is exactly what the driver would apply next (the "next technique");
 * the rest are the player's alternatives.
 *
 * Pure: the input state is not mutated. An empty array means the technique
 * set is stuck on this board (nothing fires) — the hint flow turns that into
 * a graceful message, not a crash.
 */
export function nextSteps(state: SolveState): Array<TechniqueStep> {
  const steps: Array<TechniqueStep> = [];
  for (const technique of TECHNIQUES) {
    const step = technique.find(state);
    if (step === null) continue;
    const next = applyStep(state, step);
    if (next === null) continue; // illegal step — the driver would skip it too
    if (sameState(state, next)) continue; // no-op step — the driver would skip it too
    steps.push(step);
  }
  return steps;
}

/** True when two states have identical grids and candidates. */
function sameState(a: SolveState, b: SolveState): boolean {
  for (let i = 0; i < 81; i++) {
    if (a.grid[i] !== b.grid[i] || a.candidates[i] !== b.candidates[i]) return false;
  }
  return true;
}
