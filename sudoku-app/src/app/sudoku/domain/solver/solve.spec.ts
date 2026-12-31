import { describe, expect, it } from 'vitest';
import {
  solve,
  ratePuzzle,
  nextSteps,
  stepsToNextPlacement,
  shortestChainToPlacement,
} from './solve';
import { createSolveState, applyStep } from './board';
import { TECHNIQUES } from './techniques/registry';
import { SudokuPuzzle, ISudokuCell, CellValue, IPossibleValues } from '../../models/sudoku-models';
import { cellValues } from '../../models/sudoku-constants';
import strategiesData from '../../data/strategies.json';
import { StrategiesData } from '../../models/strategy';

/**
 * The six acceptance photos' ground-truth grids (the same grids
 * `sudoku-scanner-samples.spec.ts` pins for the recognizer) plus the ratings
 * the technique-set driver must assign them. The ratings are the acceptance
 * contract for `ratePuzzle`: the hardest technique in the solve trace.
 */
const GRIDS: Record<string, number[][]> = {
  'sample-1': [
    [1, 8, 0, 0, 6, 2, 0, 0, 7],
    [0, 0, 2, 0, 0, 0, 0, 0, 3],
    [4, 5, 6, 0, 9, 0, 8, 0, 0],
    [0, 7, 0, 6, 0, 0, 1, 0, 8],
    [5, 0, 1, 0, 4, 0, 0, 0, 0],
    [0, 0, 0, 3, 0, 0, 5, 0, 0],
    [8, 0, 0, 0, 3, 0, 0, 0, 4],
    [2, 0, 0, 0, 0, 4, 0, 0, 5],
    [0, 3, 0, 0, 0, 7, 6, 0, 0],
  ],
  'sample-2': [
    [2, 0, 0, 6, 0, 7, 0, 0, 4],
    [0, 9, 6, 0, 0, 0, 2, 3, 0],
    [0, 0, 0, 0, 9, 0, 0, 0, 0],
    [0, 4, 5, 0, 0, 0, 7, 8, 0],
    [0, 3, 0, 0, 8, 0, 0, 4, 0],
    [9, 0, 0, 2, 0, 4, 0, 0, 5],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [7, 0, 9, 0, 0, 0, 4, 0, 3],
    [0, 0, 0, 4, 0, 1, 0, 0, 0],
  ],
  'sample-3': [
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [9, 8, 0, 2, 0, 7, 0, 4, 5],
    [0, 2, 0, 8, 6, 3, 0, 7, 0],
    [0, 5, 2, 1, 0, 6, 3, 9, 0],
    [0, 0, 6, 0, 0, 0, 4, 0, 0],
    [0, 9, 8, 4, 0, 2, 7, 6, 0],
    [0, 4, 0, 6, 3, 8, 0, 2, 0],
    [2, 6, 0, 7, 0, 1, 0, 3, 4],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
  'sample-4': [
    [7, 1, 0, 4, 0, 0, 0, 0, 0],
    [0, 4, 0, 6, 0, 0, 0, 1, 5],
    [0, 0, 3, 0, 5, 0, 8, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 8, 0],
    [0, 0, 7, 0, 0, 0, 0, 0, 0],
    [0, 6, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 9, 0, 3, 0, 7, 0, 0],
    [1, 7, 0, 0, 0, 8, 0, 2, 0],
    [0, 0, 0, 0, 0, 2, 0, 6, 4],
  ],
  'sample-5': [
    [0, 0, 9, 0, 2, 0, 0, 6, 0],
    [4, 0, 0, 0, 7, 0, 8, 0, 0],
    [0, 6, 0, 0, 0, 0, 7, 0, 5],
    [3, 0, 0, 0, 0, 8, 0, 0, 0],
    [0, 0, 0, 2, 0, 1, 0, 0, 0],
    [0, 0, 0, 5, 0, 0, 0, 0, 1],
    [7, 0, 3, 0, 0, 0, 0, 8, 0],
    [0, 0, 4, 0, 5, 0, 0, 0, 9],
    [0, 8, 0, 0, 9, 0, 2, 0, 0],
  ],
  'sample-6': [
    [1, 8, 0, 0, 0, 0, 5, 0, 2],
    [0, 5, 0, 0, 6, 0, 4, 0, 7],
    [0, 0, 0, 3, 8, 0, 6, 9, 0],
    [4, 0, 0, 0, 0, 7, 1, 0, 0],
    [7, 9, 0, 6, 0, 8, 0, 5, 4],
    [0, 0, 2, 9, 0, 0, 0, 0, 3],
    [0, 7, 5, 0, 1, 3, 0, 0, 0],
    [6, 0, 4, 0, 7, 0, 0, 2, 0],
    [9, 0, 3, 0, 0, 0, 0, 1, 8],
  ],
};

const EXPECTED_RATINGS: Record<string, number> = {
  'sample-1': 1.5,
  'sample-2': 3.0,
  'sample-3': 1.5,
  'sample-4': 7.4,
  'sample-5': 4.0,
  'sample-6': 1.5,
};

function emptyPossibleValues(): IPossibleValues {
  const values = {} as IPossibleValues;
  for (const v of cellValues) values[v] = null;
  return values;
}

function toPuzzle(grid: number[][]): SudokuPuzzle {
  return grid.map((row) =>
    row.map((d): ISudokuCell => ({
      value: d === 0 ? null : (String(d) as CellValue),
      possibleValues: emptyPossibleValues(),
      readonly: d !== 0,
    })),
  );
}

const RATINGS: Record<string, number> = {};
for (const t of (strategiesData as StrategiesData).techniques) {
  RATINGS[t.id] = t.difficulty.rating;
}

/** A valid completed grid (the cyclic pattern), for the "nothing to solve" case. */
function fullGrid(): number[][] {
  const grid: number[][] = [];
  for (let r = 0; r < 9; r++) {
    const row: number[] = [];
    for (let c = 0; c < 9; c++) {
      row.push(((3 * (r % 3) + Math.floor(r / 3) + c) % 9) + 1);
    }
    grid.push(row);
  }
  return grid;
}

/** A synthetic multi-step board (the cyclic grid with most clues removed — not
 *  uniqueness-verified; the chain contract needs only that the technique set
 *  makes progress). Neither a hidden nor a naked single fires on the position,
 *  so the driver's chain walks the elimination-only techniques first:
 *  Pointing ×2 → Claiming ×2 → Naked Pair → Hidden Single (placing 2 at r7c9).
 *  The shortest-chain search finds a two-step path through it instead. */
const MULTI_STEP_GRID = [
  [0, 0, 3, 0, 0, 0, 0, 0, 9],
  [4, 0, 0, 0, 0, 0, 0, 0, 3],
  [7, 0, 9, 0, 0, 0, 0, 0, 6],
  [2, 3, 4, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 4],
  [0, 0, 0, 0, 0, 4, 0, 0, 7],
  [0, 4, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 8, 0, 1, 2, 0, 0, 5],
  [9, 0, 0, 0, 0, 5, 6, 7, 0],
];

/** A mid-trace position of the curated 'Platinum Blonde' Beyond Expert pattern:
 *  unique, but the technique set fires exactly one technique — an ALS-XZ
 *  elimination — and exhausts without landing a digit. The no-payoff fixture:
 *  the sharpest no-payoff shape that exists (measured — see the
 *  `stepsToNextPlacement` block). */
const NO_PAYOFF_GRID = [
  [0, 0, 0, 0, 0, 0, 0, 1, 2],
  [0, 0, 0, 0, 0, 0, 0, 0, 3],
  [0, 0, 2, 3, 0, 0, 4, 0, 0],
  [0, 0, 1, 8, 0, 0, 0, 0, 5],
  [0, 6, 0, 0, 7, 0, 8, 0, 0],
  [0, 0, 0, 0, 0, 9, 0, 0, 0],
  [0, 0, 8, 5, 0, 0, 0, 0, 0],
  [9, 0, 0, 0, 4, 0, 5, 0, 0],
  [4, 7, 5, 0, 0, 6, 0, 0, 0],
];

/** Every technique id — the uncapped search's allowed set (the registry covers
 *  exactly the strategies.json ids, so the rating map's keys are the set). */
const ALL_TECHNIQUES = new Set(Object.keys(RATINGS));

/**
 * Asserts `solution` is a valid completion of `puzzle`: every cell filled,
 * each row, column, and box a permutation of 1–9, and every clue kept. The
 * honest contract for the driver — the acceptance puzzles pin their clue
 * grids (as the scanner samples spec does), and a valid completion that keeps
 * them is what a correct solve must produce.
 */
function expectValidCompletion(puzzle: number[][], solution: number[], name: string): void {
  const clues = puzzle.flat();
  expect(solution, name).toHaveLength(81);
  expect(
    solution.every((d) => Number.isInteger(d) && d >= 1 && d <= 9),
    `${name}: filled`,
  ).toBe(true);
  for (let i = 0; i < 81; i++) {
    if (clues[i] !== 0) {
      expect(solution[i], `${name}: clue at ${i}`).toBe(clues[i]);
    }
  }
  const full = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let r = 0; r < 9; r++) {
    const row = solution.slice(r * 9, r * 9 + 9).sort((a, b) => a - b);
    expect(row, `${name}: row ${r}`).toEqual(full);
  }
  for (let c = 0; c < 9; c++) {
    const col = Array.from({ length: 9 }, (_, r) => solution[r * 9 + c]).sort((a, b) => a - b);
    expect(col, `${name}: column ${c}`).toEqual(full);
  }
  for (let br = 0; br < 3; br++) {
    for (let bc = 0; bc < 3; bc++) {
      const box: number[] = [];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          box.push(solution[(br * 3 + r) * 9 + bc * 3 + c]);
        }
      }
      expect(
        box.sort((a, b) => a - b),
        `${name}: box ${br}${bc}`,
      ).toEqual(full);
    }
  }
}

describe('solve', () => {
  it('solves all six acceptance samples to valid completions of their clues', () => {
    for (const [name, grid] of Object.entries(GRIDS)) {
      const result = solve(toPuzzle(grid));
      expect(result.solved, name).toBe(true);
      expect(result.stopped, name).toBe('solved');
      expectValidCompletion(grid, result.grid, name);
    }
  });

  it('rates each sample by the hardest technique in its trace', () => {
    const registryIds = new Set(TECHNIQUES.map((t) => t.strategyId));
    for (const [name, grid] of Object.entries(GRIDS)) {
      const puzzle = toPuzzle(grid);
      const result = solve(puzzle);
      const rating = ratePuzzle(puzzle, RATINGS);
      expect(rating, name).toBe(EXPECTED_RATINGS[name]);
      for (const entry of result.trace) {
        expect(registryIds.has(entry.strategyId), name).toBe(true);
      }
      // The rating is attained by a technique that actually fired.
      const hardest = result.trace.filter((t) => RATINGS[t.strategyId] === rating);
      expect(hardest.length, name).toBeGreaterThan(0);
    }
  });

  it('does not mutate the input puzzle', () => {
    const puzzle = toPuzzle(GRIDS['sample-4']);
    const before = JSON.stringify(puzzle);
    solve(puzzle);
    expect(JSON.stringify(puzzle)).toBe(before);
  });

  it('returns an empty trace and rating 0 for a puzzle that is already solved', () => {
    const grid = fullGrid();
    const puzzle = toPuzzle(grid);
    const result = solve(puzzle);
    expect(result.solved).toBe(true);
    expect(result.stopped).toBe('solved');
    expect(result.trace).toEqual([]);
    expect(result.grid).toEqual(grid.flat());
    expect(ratePuzzle(puzzle, RATINGS)).toBe(0);
  });

  it('reports stuck — not unsolvable — when the technique set has nothing to do', () => {
    // An empty board: every cell keeps all nine candidates, no technique
    // fires, and every nishio trial stalemates without a contradiction.
    // "Stuck" means the technique set is exhausted, not that the puzzle has
    // no solution — the driver makes no solvability claim.
    const puzzle = toPuzzle(Array.from({ length: 9 }, () => Array(9).fill(0)));
    const result = solve(puzzle);
    expect(result.solved).toBe(false);
    expect(result.stopped).toBe('stuck');
    expect(result.trace).toEqual([]);
    expect(ratePuzzle(puzzle, RATINGS)).toBe(0);
  });
});

/**
 * `nextSteps` — the hint feature's picker feed: every technique that can fire
 * on the board right now, in registry order. The first entry is exactly what
 * the driver would apply next; the rest are the player's alternatives.
 */
describe('nextSteps', () => {
  it('leads with the step the driver applies next', () => {
    // the driver walks the same registry with the same legality filters, so
    // its first trace entry and nextSteps' first step must agree — for every
    // acceptance sample that has work to do
    for (const [name, grid] of Object.entries(GRIDS)) {
      const puzzle = toPuzzle(grid);
      const state = createSolveState(puzzle);
      const steps = nextSteps(state);
      const result = solve(puzzle);
      expect(steps.length, name).toBeGreaterThan(0);
      expect(steps[0], name).toEqual(result.trace[0].step);
      expect(steps[0].strategyId, name).toBe(result.trace[0].strategyId);
    }
  });

  it('keeps registry order — easiest technique first', () => {
    const orderOf = new Map(TECHNIQUES.map((t, i) => [t.strategyId, i]));
    for (const grid of Object.values(GRIDS)) {
      const steps = nextSteps(createSolveState(toPuzzle(grid)));
      for (let i = 1; i < steps.length; i++) {
        expect(orderOf.get(steps[i].strategyId)!).toBeGreaterThan(
          orderOf.get(steps[i - 1].strategyId)!,
        );
      }
    }
  });

  it('returns only legal, non-no-op steps', () => {
    // the driver's two filters: a step must apply (not illegal) and change
    // the board (not a no-op) — nextSteps applies the same checks
    const steps = nextSteps(createSolveState(toPuzzle(GRIDS['sample-2'])));
    expect(steps.length).toBeGreaterThan(0);
    const state = createSolveState(toPuzzle(GRIDS['sample-2']));
    for (const step of steps) {
      const next = applyStep(state, step);
      expect(next).not.toBeNull();
      const changed =
        next!.grid.some((d, i) => d !== state.grid[i]) ||
        next!.candidates.some((m, i) => m !== state.candidates[i]);
      expect(changed).toBe(true);
    }
  });

  it('returns nothing when no technique fires — a solved or blank board', () => {
    expect(nextSteps(createSolveState(toPuzzle(fullGrid())))).toEqual([]);
    expect(
      nextSteps(createSolveState(toPuzzle(Array.from({ length: 9 }, () => Array(9).fill(0))))),
    ).toEqual([]);
  });

  it('does not mutate the input state', () => {
    const state = createSolveState(toPuzzle(GRIDS['sample-4']));
    const gridBefore = [...state.grid];
    const candidatesBefore = [...state.candidates];
    nextSteps(state);
    expect(state.grid).toEqual(gridBefore);
    expect(state.candidates).toEqual(candidatesBefore);
  });
});

/**
 * `stepsToNextPlacement` — the notes-off hint's chain: the driver's own trace
 * prefix up to the first **placement**, the path to the next digit — or up to
 * where the technique set runs out, when it never places (`end` reports which
 * happened). The chain reuses the driver's registry order and legality/no-op
 * checks, so it must agree with `solve()`'s trace step for step.
 */
describe('stepsToNextPlacement', () => {
  it('is exactly the driver trace prefix up to the first placement', () => {
    for (const [name, grid] of Object.entries(GRIDS)) {
      const puzzle = toPuzzle(grid);
      const result = solve(puzzle);
      const { steps: chain, end } = stepsToNextPlacement(createSolveState(puzzle));

      // every acceptance sample solves, so its trace reaches a placement
      const firstPlacement = result.trace.findIndex(
        (entry) => (entry.step.placements?.length ?? 0) > 0,
      );
      expect(firstPlacement, name).toBeGreaterThanOrEqual(0);
      expect(end, name).toBe('placement');

      // the chain is that prefix — same steps, same order
      expect(chain, name).toEqual(result.trace.slice(0, firstPlacement + 1).map((e) => e.step));

      // every step before the last eliminates only; the last step places —
      // the chain's payoff
      for (let i = 0; i < chain.length - 1; i++) {
        expect(chain[i].placements ?? [], `${name}: step ${i}`).toHaveLength(0);
      }
      expect(chain[chain.length - 1].placements!.length, name).toBeGreaterThan(0);
    }
  });

  it('is one step long when the next digit is one technique away', () => {
    // the completed grid minus r5c5 (digit 9): a hidden single fires right
    // away and places — there is no path to show, the chain is the step
    const grid = fullGrid();
    grid[4][4] = 0;
    const { steps: chain, end } = stepsToNextPlacement(createSolveState(toPuzzle(grid)));
    expect(end).toBe('placement');
    expect(chain).toHaveLength(1);
    expect(chain[0].placements).toEqual([{ index: 40, digit: 9 }]);
  });

  it('walks the eliminations before the placement on a multi-step board', () => {
    // the driver's own trace prefix, measured — the shortest-chain search
    // finds a two-step path through this same board instead (see below)
    const puzzle = toPuzzle(MULTI_STEP_GRID);
    const { steps: chain, end } = stepsToNextPlacement(createSolveState(puzzle));

    expect(end).toBe('placement');
    expect(chain).toHaveLength(6);
    expect(chain.map((s) => s.strategyId)).toEqual([
      'pointing',
      'pointing',
      'claiming',
      'claiming',
      'naked-pair',
      'hidden-single',
    ]);

    // the chain is the driver trace prefix up to (and including) the first
    // placement — the same steps the rating trace would walk
    const result = solve(puzzle);
    const firstPlacement = result.trace.findIndex(
      (entry) => (entry.step.placements?.length ?? 0) > 0,
    );
    expect(chain).toEqual(result.trace.slice(0, firstPlacement + 1).map((e) => e.step));

    // every step before the payoff eliminates only; the payoff places 2 at
    // index 62 (r7c9)
    for (let i = 0; i < chain.length - 1; i++) {
      expect(chain[i].placements ?? [], `step ${i}`).toHaveLength(0);
    }
    expect(chain[chain.length - 1].placements).toEqual([{ index: 62, digit: 2 }]);
  });

  it('returns no steps when no technique fires — a solved or blank board', () => {
    // a solved board needs no chain at all (the loop never runs); a blank
    // board fires nothing — 'stuck' with an empty chain, which the hint flow
    // gates before it ever asks (completion first)
    expect(stepsToNextPlacement(createSolveState(toPuzzle(fullGrid())))).toEqual({
      steps: [],
      end: 'placement',
    });
    expect(
      stepsToNextPlacement(
        createSolveState(toPuzzle(Array.from({ length: 9 }, () => Array(9).fill(0)))),
      ),
    ).toEqual({ steps: [], end: 'stuck' });
  });

  it('walks the whole chain when the technique set never places — stuck', () => {
    // A mid-trace position of the curated 'Platinum Blonde' Beyond Expert
    // pattern (beyond-expert-patterns.ts): unique, but the technique set fires
    // exactly one technique — an ALS-XZ elimination — and exhausts without
    // landing a digit. Measured, this is the sharpest no-payoff shape that
    // exists: a search over random thin boards (276 no-payoff starts, none
    // unique), single-clue pattern removals, and isomorphic pattern variants
    // found no unique no-payoff position with a longer chain. The one step is
    // the edge the chain card must handle — a 1-step chain that does NOT end
    // in a placement still renders as a chain.
    const { steps: chain, end } = stepsToNextPlacement(createSolveState(toPuzzle(NO_PAYOFF_GRID)));

    expect(end).toBe('stuck');
    expect(chain).toHaveLength(1);
    expect(chain[0].strategyId).toBe('als-xz');
    expect(chain[0].eliminations).toEqual([{ index: 78, digits: [9] }]);
    for (let i = 0; i < chain.length; i++) {
      expect(chain[i].placements ?? [], `step ${i}`).toHaveLength(0);
    }
    // the chain is the driver's whole trace — it stops where the driver stops
    const result = solve(toPuzzle(NO_PAYOFF_GRID));
    expect(result.stopped).toBe('stuck');
    expect(chain).toEqual(result.trace.map((e) => e.step));
  });

  it('does not mutate the input state', () => {
    const state = createSolveState(toPuzzle(GRIDS['sample-4']));
    const gridBefore = [...state.grid];
    const candidatesBefore = [...state.candidates];
    stepsToNextPlacement(state);
    expect(state.grid).toEqual(gridBefore);
    expect(state.candidates).toEqual(candidatesBefore);
  });
});

/**
 * `shortestChainToPlacement` — the notes-off hint's chain when the engine has a
 * tier to respect: a breadth-first search over board states for the **shortest**
 * sequence of firing techniques that lands a digit, branching only into
 * techniques the caller's `allowed` set permits. Where `stepsToNextPlacement`
 * replays the driver's greedy trace (redundancies included), this asks the
 * question the player actually would — what is the quickest real deduction that
 * places a value? It returns `null` when nothing is reachable within its bounds,
 * so the caller falls back to the driver-faithful chain.
 */
describe('shortestChainToPlacement', () => {
  it('finds the shortest chain, not the driver greedy trace', () => {
    // the multi-step board: the driver walks six steps (Pointing ×2 →
    // Claiming ×2 → Naked Pair → Hidden Single); the search finds the two-step
    // path — a Naked Pair elimination unlocking the Hidden Single — to the same
    // payoff (2 at r7c9)
    const state = createSolveState(toPuzzle(MULTI_STEP_GRID));
    const found = shortestChainToPlacement(state, { allowed: ALL_TECHNIQUES });

    expect(found).not.toBeNull();
    expect(found!.end).toBe('placement');
    expect(found!.steps.map((s) => s.strategyId)).toEqual(['naked-pair', 'hidden-single']);
    // the payoff is the same digit the driver lands
    expect(found!.steps[found!.steps.length - 1].placements).toEqual([{ index: 62, digit: 2 }]);
    // and it is strictly shorter than the driver's own chain
    const driver = stepsToNextPlacement(state);
    expect(found!.steps.length).toBeLessThan(driver.steps.length);
  });

  it('branches only into techniques the allowed set contains', () => {
    // a proper subset that still contains the shortest path's two techniques:
    // the result is unchanged, and every step is within the cap
    const state = createSolveState(toPuzzle(MULTI_STEP_GRID));
    const allowed = new Set(['naked-pair', 'hidden-single']);
    const found = shortestChainToPlacement(state, { allowed });
    expect(found).not.toBeNull();
    for (const step of found!.steps) {
      expect(allowed.has(step.strategyId)).toBe(true);
    }
  });

  it('returns null when the cap excludes the only path', () => {
    // hidden-single is the payoff technique, but it does not fire on the raw
    // board (the Naked Pair elimination has to land first) — with it the only
    // allowed technique, nothing fires and the search gives up
    const state = createSolveState(toPuzzle(MULTI_STEP_GRID));
    expect(
      shortestChainToPlacement(state, { allowed: new Set(['hidden-single']) }),
    ).toBeNull();
  });

  it('returns null when the technique set never places', () => {
    // the Platinum Blonde no-payoff position: ALS-XZ fires but exhausts
    // without landing a digit, so no chain to a placement exists
    const state = createSolveState(toPuzzle(NO_PAYOFF_GRID));
    expect(shortestChainToPlacement(state, { allowed: ALL_TECHNIQUES })).toBeNull();
  });

  it('gives up within the depth cap', () => {
    // the shortest chain is two steps; a depth cap of one cannot reach a
    // placement, and no single technique places on the raw board
    const state = createSolveState(toPuzzle(MULTI_STEP_GRID));
    expect(
      shortestChainToPlacement(state, { allowed: ALL_TECHNIQUES, maxDepth: 1 }),
    ).toBeNull();
  });

  it('gives up within the work budget', () => {
    const state = createSolveState(toPuzzle(MULTI_STEP_GRID));
    expect(
      shortestChainToPlacement(state, { allowed: ALL_TECHNIQUES, maxNodes: 0 }),
    ).toBeNull();
  });

  it('does not mutate the input state', () => {
    const state = createSolveState(toPuzzle(GRIDS['sample-4']));
    const gridBefore = [...state.grid];
    const candidatesBefore = [...state.candidates];
    shortestChainToPlacement(state, { allowed: ALL_TECHNIQUES });
    expect(state.grid).toEqual(gridBefore);
    expect(state.candidates).toEqual(candidatesBefore);
  });
});
