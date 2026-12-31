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

/** Why the driver's chain to the next placement stopped. Mirrors
 *  {@link SolveResult.stopped}'s vocabulary. */
export type ChainEnd = 'placement' | 'stuck' | 'cap';

/** The driver's chain: the steps it applies (in order) and why it stopped. */
export interface PlacementChain {
  /** The applied steps, in the order the driver applies them. */
  steps: TechniqueStep[];
  /** `'placement'` — the chain ended at its first placement (the payoff);
   *  `'stuck'` — the technique set was exhausted before any digit landed;
   *  `'cap'` — the iteration safety valve. Only `'placement'` means the chain
   *  leads to a value; the hint flow shows the whole chain plus an explanatory
   *  message for the other two. */
  end: ChainEnd;
}

/**
 * The driver's chain to the next placement: from `state`, repeatedly apply
 * the first firing technique (the registry's easiest, exactly as `solve()`
 * does) and collect the steps, stopping after the first step that contains a
 * **placement** — a digit lands. The driver loop with a stopping condition,
 * reusing its own legality/no-op checks, so the chain is exactly the prefix
 * of the driver's trace up to the next value.
 *
 * This is the notes-off hint card's content: the path to the next digit. The
 * chain length is the notes-pressure signal — a one-step chain means the next
 * digit is one technique away (the card degrades to a single step), while a
 * long chain is the moment a real solver reaches for a pencil.
 *
 * The chain does not always lead somewhere: `end` reports why it stopped.
 * `'stuck'` before any placement — elimination-only techniques firing until
 * the registry runs dry — is the position the technique set cannot advance
 * past (the "beyond Expert" verdict's shape mid-game); the hint flow shows
 * those steps as a chain with a message, not as a payoff path. An empty
 * `steps` with `'stuck'` means nothing fires at all (a blank or already-solved
 * board) — the hint flow gates completion before it asks, so that case is
 * the graceful message, not a crash.
 *
 * Pure: the input state is not mutated.
 *
 * This is the driver's own path, redundancies included — when the hint engine
 * has a tier to respect it prefers the shorter, cap-respecting path
 * {@link shortestChainToPlacement} finds, and falls back to this chain when
 * that search comes up empty.
 */
export function stepsToNextPlacement(state: SolveState): PlacementChain {
  const steps: TechniqueStep[] = [];
  let current: SolveState = state;

  for (let iteration = 0; !isSolved(current); iteration++) {
    if (iteration >= MAX_ITERATIONS) {
      return { steps, end: 'cap' }; // safety valve — never chase further than the driver would
    }

    let applied = false;
    for (const technique of TECHNIQUES) {
      const step = technique.find(current);
      if (step === null) continue;

      const next = applyStep(current, step);
      if (next === null) continue; // illegal step — try the next technique
      if (sameState(current, next)) continue; // no-op step — try the next technique

      current = next;
      steps.push(step);
      applied = true;

      if (step.placements && step.placements.length > 0) {
        return { steps, end: 'placement' }; // stop at the first placement — the chain's payoff
      }
      break; // restart the scan with the easiest firing technique
    }

    if (!applied) {
      return { steps, end: 'stuck' }; // the technique set is exhausted before a placement
    }
  }

  return { steps, end: 'placement' }; // only reachable from an already-solved start (no steps)
}

/** Bounds for the shortest-chain search (see {@link shortestChainToPlacement}). */
export interface ChainSearchOptions {
  /** The strategy ids the search may use — the caller's tier cap. Steps of
   *  techniques outside the set are never branched into, so a capped search
   *  can only ever return a chain the cap allows. */
  allowed: ReadonlySet<string>;
  /** The maximum chain length in steps, the final placement included. Deeper
   *  chains are not searched; the caller falls back when the search gives up. */
  maxDepth?: number;
  /** The maximum number of nodes the search may expand (one `nextSteps` scan
   *  each) — the work cap that keeps a dense board from blowing the search up.
   *  Running out returns `null`, never a partial chain. */
  maxNodes?: number;
}

/** The search's default depth cap: the driver's own chains are typically a
 *  handful of steps, and the shortest path is shorter still — six leaves ample
 *  room while keeping the worst case bounded. */
const SEARCH_MAX_DEPTH = 6;

/** The search's default work cap. Each expanded node is one `nextSteps` scan
 *  (up to 26 technique finds); the visited-state dedupe keeps dense boards far
 *  below this, and a board that reaches it simply falls back to the driver. */
const SEARCH_MAX_NODES = 300;

/**
 * The **shortest** chain of technique steps from `state` to the next placement:
 * a breadth-first search over board states, branching into every technique that
 * fires (restricted to `options.allowed`, the caller's tier cap), stopping at
 * the first step that places a digit. Where the driver-faithful
 * {@link stepsToNextPlacement} replays what the driver *would* do — greedy, and
 * free of redundancies only by luck — this search asks the question the player
 * actually would: what is the quickest sequence of real deductions that lands a
 * value?
 *
 * Every step on the returned path is a technique that genuinely fires on the
 * board it is applied to, applied in order — the path is sound by construction,
 * a shortcut through the technique set, not a new deduction.
 *
 * The search is **bounded** (`maxDepth`, `maxNodes`) and returns `null` when it
 * cannot find a chain within its limits — depth exhausted, work budget spent,
 * or no placement reachable at all — so the caller falls back to the
 * driver-faithful chain rather than losing the hint. It is a hint-side search
 * only: the rating, the generator, and the uniqueness counter all keep the
 * driver's trace, which this never touches.
 *
 * Among chains of equal length the scan favours the **easiest first step** —
 * the frontier follows the registry's ascending order — but deeper steps are
 * not scored against each other; the cap keeps the exotic techniques out where
 * it matters.
 *
 * Pure: the input state is not mutated (every step is applied to a copy, as
 * `applyStep` always does).
 */
export function shortestChainToPlacement(
  state: SolveState,
  options: ChainSearchOptions,
): PlacementChain | null {
  const maxDepth = options.maxDepth ?? SEARCH_MAX_DEPTH;
  const maxNodes = options.maxNodes ?? SEARCH_MAX_NODES;
  if (maxDepth < 1) return null;

  // The visited set dedupes the board states the search reaches — different
  // step orders converging on the same candidates. Elimination-only steps are
  // monotone (candidates only leave, never join), so there are no cycles and
  // the set is a pure optimisation, never a correctness requirement.
  const visited = new Set<string>([stateKey(state)]);
  let frontier: Array<{ state: SolveState; path: TechniqueStep[] }> = [
    { state, path: [] },
  ];
  let nodes = 0;

  for (let depth = 1; depth <= maxDepth; depth++) {
    const next: Array<{ state: SolveState; path: TechniqueStep[] }> = [];
    for (const node of frontier) {
      if (++nodes > maxNodes) return null; // work budget spent — the caller falls back
      for (const step of nextSteps(node.state)) {
        if (!options.allowed.has(step.strategyId)) continue; // outside the cap
        if (step.placements !== undefined && step.placements.length > 0) {
          return { steps: [...node.path, step], end: 'placement' }; // the payoff
        }
        const child = applyStep(node.state, step);
        if (child === null) continue; // illegal — nextSteps already filters, belt and braces
        const key = stateKey(child);
        if (visited.has(key)) continue;
        visited.add(key);
        next.push({ state: child, path: [...node.path, step] });
      }
    }
    frontier = next;
    if (frontier.length === 0) return null; // every path exhausted before a placement
  }
  return null; // nothing within the depth cap
}

/** A state's identity for the visited set: the placed grid and the candidate
 *  masks, both in row-major order. */
function stateKey(state: SolveState): string {
  return state.grid.join('') + '|' + state.candidates.join(',');
}

/** True when two states have identical grids and candidates. */
function sameState(a: SolveState, b: SolveState): boolean {
  for (let i = 0; i < 81; i++) {
    if (a.grid[i] !== b.grid[i] || a.candidates[i] !== b.candidates[i]) return false;
  }
  return true;
}
