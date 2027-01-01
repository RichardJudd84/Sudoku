import { describe, expect, it } from 'vitest';
import { assessHints, conclusionFor, techniqueFor } from './sudoku-hints';
import { CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { cellValues } from '../../sudoku/models/sudoku-constants';
import { TechniqueStep } from '../../sudoku/domain/solver/board';
import { solve } from '../../sudoku/domain/solver/solve';

/**
 * The hint engine's gate contract: completion first, then validity — the one
 * check is entries against the stored solution (conflicts included: the
 * solution is conflict-free) — then the chain of techniques to the next digit.
 * The solver sees placed digits only — pencil marks never feed a hint, in any
 * shape.
 */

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

/** A valid completed grid (the cyclic pattern), for the solved case. */
function fullGrid(): number[][] {
  const grid: number[][] = [];
  for (let r = 0; r < 9; r++) {
    const row: number[] = [];
    for (let c = 0; c < 9; c++) {
      row.push((3 * (r % 3) + Math.floor(r / 3) + c) % 9 + 1);
    }
    grid.push(row);
  }
  return grid;
}

/** The completed grid with one cell (index `hole`) left empty — the hint
 *  fixture: valid, unfinished, and at least one technique fires on it. */
function nearlySolvedGrid(hole: number): number[][] {
  const grid = fullGrid();
  grid[Math.floor(hole / 9)][hole % 9] = 0;
  return grid;
}

/** A synthetic multi-step board (the cyclic grid with most clues removed —
 *  not uniqueness-verified; the hint engine needs only that the technique set
 *  makes progress). No hidden or naked single fires on the position, so the
 *  driver's chain walks elimination-only techniques before the first
 *  placement: pointing ×2 → claiming ×2 → naked-pair → hidden-single (placing
 *  2 at r7c9, index 62). The shortest-chain search finds a two-step path
 *  through it instead — naked-pair → hidden-single, the same payoff. */
function multiStepChainGrid(): number[][] {
  return [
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
}

/** A mid-trace position of the curated 'Platinum Blonde' Beyond Expert
 *  pattern (beyond-expert-patterns.ts): unique, but the technique set fires
 *  exactly one technique — an ALS-XZ elimination — and exhausts without
 *  placing a digit. The no-payoff chain fixture, and the sharpest one that
 *  exists (measured: no unique no-payoff position with a longer chain was
 *  found — random thin boards stall only where the board is ambiguous). */
function noPayoffGrid(): number[][] {
  return [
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
}

/** A dense board (48 clues) where the whole registry lights up at once:
 *  hidden-single and naked-single both fire AND place, while eighteen
 *  elimination-only techniques (pointing, claiming, pairs, fish, wings, ...)
 *  fire alongside. The tier cap's fixture: the chain's promise is the next
 *  digit, so a capped chain offers only the placing techniques the band
 *  allows. */
function mixedFireGrid(): number[][] {
  return [
    [1, 2, 3, 0, 5, 6, 7, 0, 0],
    [4, 5, 6, 0, 8, 0, 0, 2, 3],
    [0, 0, 0, 1, 0, 0, 4, 0, 0],
    [2, 3, 0, 0, 6, 7, 8, 9, 1],
    [5, 0, 7, 8, 0, 1, 0, 0, 4],
    [8, 0, 1, 0, 3, 4, 0, 0, 7],
    [3, 0, 5, 0, 0, 8, 0, 1, 2],
    [6, 0, 8, 9, 1, 2, 3, 0, 5],
    [9, 0, 2, 3, 4, 5, 0, 0, 0],
  ];
}

/** A sparse board: row 0's givens (1..9), the rest empty — the wrong-entry
 *  gate's fixture. Stamped with the completed grid as the solution, an entry
 *  at r2c1 (index 9) can be wrong without conflicting anything: row 1 holds
 *  only that entry, column 1 holds only row 0's 2, and the box holds 1, 2, 3.
 *  The completed grid's digit there is 4. */
function sparseGrid(): number[][] {
  const grid = fullGrid().map((row) => row.map(() => 0));
  grid[0] = fullGrid()[0];
  return grid;
}

/** Stamps `grid` as every cell's stored solution — what the new-puzzle view
 *  does when it saves a validated puzzle (the solve view does it lazily for
 *  legacy saves). */
function stampSolution(puzzle: SudokuPuzzle, grid: number[][]): void {
  puzzle.forEach((row, r) =>
    row.forEach((cell, c) => {
      cell.solution = String(grid[r][c]) as CellValue;
    }),
  );
}

describe('assessHints — gates', () => {
  it('reports a solved board as solved — nothing left to hint', () => {
    const assessment = assessHints(toPuzzle(fullGrid()));
    expect(assessment.status).toBe('solved');
    expect(assessment.message).toContain('already solved');
    expect(assessment.chain).toBeUndefined();
  });

  it('reports an empty board as stuck — no technique can fire', () => {
    const assessment = assessHints([]);
    expect(assessment.status).toBe('stuck');
    expect(assessment.message).toContain('No technique');
    expect(assessment.chain).toBeUndefined();
  });

  it('reports a blank board as stuck too — marks are not placements', () => {
    // pencil marks are the player's own suggestions: they never create a hint
    const puzzle = toPuzzle(
      fullGrid().map((row) => row.map(() => 0)),
    );
    puzzle[4][4].possibleValues['9'] = true;
    const assessment = assessHints(puzzle);
    expect(assessment.status).toBe('stuck');
  });

  it('withholds a conflicting board as wrong entries — the solution subsumes conflicts', () => {
    // two 5s side by side in row 0: conflicting with each other, and wrong
    // against the stamped solution (the row's digits are 1 and 2) — one
    // validity gate, one message, every disagreeing entry counted
    const grid = fullGrid().map((row) => row.map(() => 0));
    grid[0][0] = 5;
    grid[0][1] = 5;
    const puzzle = toPuzzle(grid);
    stampSolution(puzzle, fullGrid());
    const assessment = assessHints(puzzle);
    expect(assessment.status).toBe('wrong');
    expect(assessment.wrongCount).toBe(2);
    expect(assessment.message).toContain('2 wrong entries');
    expect(assessment.chain).toBeUndefined();
  });

  it('checks completion first: a full board that conflicts is wrong entries, not solved', () => {
    // swap two cells of the completed grid: filled, but the swap breaks rows —
    // completion needs a conflict-free board, and against the stamped
    // solution the two swapped cells are wrong entries
    const grid = fullGrid();
    const tmp = grid[0][0];
    grid[0][0] = grid[0][1];
    grid[0][1] = tmp;
    const puzzle = toPuzzle(grid);
    stampSolution(puzzle, fullGrid());
    const assessment = assessHints(puzzle);
    expect(assessment.status).toBe('wrong');
    expect(assessment.wrongCount).toBe(2);
  });

  it('holds the gate when every entry matches the stored solution', () => {
    // the sparse board with the completed grid stamped as its solutions and
    // no player entries: nothing is wrong, so the gate stays out of the way
    // (whatever the solver says about the thin board)
    const puzzle = toPuzzle(sparseGrid());
    stampSolution(puzzle, fullGrid());
    const assessment = assessHints(puzzle);
    expect(assessment.status).not.toBe('wrong');
    expect(assessment.wrongCount).toBeUndefined();
  });

  it('gates the hint on a wrong entry, with its count', () => {
    // r2c1 holds a 5 where the stored solution says 4 — and nothing conflicts
    // (the fixture's shape): the chain would teach from a position the player
    // cannot be in, so it is withheld
    const puzzle = toPuzzle(sparseGrid());
    stampSolution(puzzle, fullGrid());
    puzzle[1][0].value = '5';
    const assessment = assessHints(puzzle);
    expect(assessment.status).toBe('wrong');
    expect(assessment.wrongCount).toBe(1);
    expect(assessment.message).toContain('1 wrong entry');
    expect(assessment.chain).toBeUndefined();
  });

  it('counts every wrong entry', () => {
    // two wrong entries, neither conflicting with the other
    const puzzle = toPuzzle(sparseGrid());
    stampSolution(puzzle, fullGrid());
    puzzle[1][0].value = '5'; // solution: 4
    puzzle[1][1].value = '7'; // solution: 5
    const assessment = assessHints(puzzle);
    expect(assessment.status).toBe('wrong');
    expect(assessment.wrongCount).toBe(2);
    expect(assessment.message).toContain('2 wrong entries');
  });

  it('marks nothing wrong on a save with no stored solutions', () => {
    // a legacy save the solve view could not derive a solution for: there is
    // nothing to compare entries against, so the gate never fires
    const puzzle = toPuzzle(sparseGrid());
    puzzle[1][0].value = '5';
    const assessment = assessHints(puzzle);
    expect(assessment.status).not.toBe('wrong');
  });
});

describe('assessHints — the chain', () => {
  it('returns the driver-faithful chain to the next placement', () => {
    const assessment = assessHints(toPuzzle(multiStepChainGrid()));
    expect(assessment.status).toBe('hint');

    const chain = assessment.chain!;
    expect(chain).toHaveLength(6);
    expect(chain.map((o) => o.strategyId)).toEqual([
      'pointing',
      'pointing',
      'claiming',
      'claiming',
      'naked-pair',
      'hidden-single',
    ]);

    // every line carries the guide content and the step to visualize
    for (const option of chain) {
      expect(option.technique.name).toBeTruthy();
      expect(option.technique.description).toBeTruthy();
      expect(option.step.strategyId).toBe(option.strategyId);
      expect(option.conclusion).toBe(conclusionFor(option.step));
    }

    // the chain ends at its first placement — the payoff, no explanatory
    // message
    expect(assessment.chainEnd).toBe('placement');
    expect(assessment.message).toBeUndefined();
    for (let i = 0; i < chain.length - 1; i++) {
      expect(chain[i].step.placements ?? [], `line ${i}`).toHaveLength(0);
    }
    expect(chain[chain.length - 1].step.placements).toEqual([{ index: 62, digit: 2 }]);
  });

  it('a one-step chain that places stays a single-line chain card', () => {
    // the hole is forced: a hidden single fires and places right away — the
    // next digit is one technique away, so the chain is one line (the same
    // card shape as a longer chain, no degradation)
    const assessment = assessHints(toPuzzle(nearlySolvedGrid(40)));
    expect(assessment.status).toBe('hint');
    const chain = assessment.chain!;
    expect(chain).toHaveLength(1);
    expect(chain[0].strategyId).toBe('hidden-single');
    expect(chain[0].step.placements).toEqual([{ index: 40, digit: 9 }]);
    expect(chain[0].conclusion).toBe('Place 9 at r5c5');
    expect(assessment.chainEnd).toBe('placement');
    expect(assessment.message).toBeUndefined();
  });

  it('shows the whole chain with a message when the technique set never places', () => {
    // The Platinum Blonde mid-trace fixture: the technique set fires exactly
    // one technique (an ALS-XZ elimination) and exhausts without landing a
    // digit — the card carries the step plus the explanatory line, no payoff
    // (the view gates the green highlight on `chainEnd === 'placement'`).
    const assessment = assessHints(toPuzzle(noPayoffGrid()));
    expect(assessment.status).toBe('hint');

    const chain = assessment.chain!;
    expect(chain).toHaveLength(1);
    expect(chain[0].strategyId).toBe('als-xz');
    expect(assessment.chainEnd).toBe('stuck');
    expect(assessment.message).toContain('leads to no digit');

    // no line places — nothing wears the payoff
    for (let i = 0; i < chain.length; i++) {
      expect(chain[i].step.placements ?? [], `line ${i}`).toHaveLength(0);
    }

    // the chain is the whole trace the driver would walk — the card shows
    // every deduction, not a prefix
    const result = solve(toPuzzle(noPayoffGrid()));
    expect(result.stopped).toBe('stuck');
    expect(chain.map((o) => o.step)).toEqual(result.trace.map((e) => e.step));
  });

  it('reports stuck when no technique fires — the chain cannot start', () => {
    const assessment = assessHints([], undefined);
    expect(assessment.status).toBe('stuck');
    expect(assessment.message).toContain('No technique');
    expect(assessment.chain).toBeUndefined();
  });

  it('keeps the message gates — solved and wrong boards carry no chain', () => {
    const solved = assessHints(toPuzzle(fullGrid()), 'Novice');
    expect(solved.status).toBe('solved');
    expect(solved.chain).toBeUndefined();

    const grid = fullGrid().map((row) => row.map(() => 0));
    grid[0][0] = 5;
    grid[0][1] = 5;
    const puzzle = toPuzzle(grid);
    stampSolution(puzzle, fullGrid());
    const wrong = assessHints(puzzle, 'Novice');
    expect(wrong.status).toBe('wrong');
    expect(wrong.chain).toBeUndefined();
  });

  it('ignores pencil marks — the hint depends on placed digits only', () => {
    // the solver never sees the marks: a wrong or incomplete note can never
    // corrupt a hint. Every marked digit here is silent about the chain's
    // steps (they place 9 at the hole with no eliminations), so the
    // assessment is byte-for-byte the same
    const clean = assessHints(toPuzzle(multiStepChainGrid()));
    const marked = toPuzzle(multiStepChainGrid());
    // scatter marks — including strikes on cells the chain's steps eliminate
    // from, and a written candidate nowhere near the chain
    for (const e of clean.chain![0].step.eliminations!) {
      marked[Math.floor(e.index / 9)][e.index % 9].possibleValues[String(e.digits[0]) as CellValue] = false;
    }
    marked[4][4].possibleValues['1'] = true;

    const dirty = assessHints(marked);
    expect(dirty.status).toBe('hint');
    expect(dirty.chain).toEqual(clean.chain);
  });
});

/**
 * The tier cap: with the puzzle's saved tier, the card is the **shortest**
 * chain the tier's techniques allow — a hint never teaches above the puzzle's
 * band, even when the driver's greedy trace (or a shorter above-tier route)
 * would say otherwise. Without a tier (a legacy save) — or Beyond the ladder —
 * the chain is the driver-faithful one, uncapped.
 */
describe('assessHints — tier cap', () => {
  /** The guide's tier order, easiest first — the cap's rank scale. */
  const RANK: Record<string, number> = {
    Novice: 0,
    Beginner: 1,
    Intermediate: 2,
    Advanced: 3,
    Expert: 4,
  };

  it('caps the chain to the shortest path within the tier', () => {
    // the multi-step board: the driver's trace is six steps, but the search
    // finds the two-step path within the Intermediate band — a Naked Pair
    // elimination unlocking the Hidden Single — to the same payoff
    const assessment = assessHints(toPuzzle(multiStepChainGrid()), 'Intermediate');
    expect(assessment.status).toBe('hint');
    expect(assessment.chain!.map((o) => o.strategyId)).toEqual(['naked-pair', 'hidden-single']);
    expect(assessment.chainEnd).toBe('placement');
    expect(assessment.message).toBeUndefined();
    expect(assessment.chain![assessment.chain!.length - 1].step.placements).toEqual([
      { index: 62, digit: 2 },
    ]);
    // every line is within the tier's band — the cap's promise
    for (const option of assessment.chain!) {
      expect(
        RANK[option.technique.difficulty.tier],
        option.strategyId,
      ).toBeLessThanOrEqual(RANK['Intermediate']);
    }
  });

  it('leaves the chain uncapped without a tier or beyond the ladder', () => {
    // no tier (a legacy save) — the driver-faithful six-step trace; Beyond
    // Expert rates above every guide band, so it stands in for "uncapped"
    const untiered = assessHints(toPuzzle(multiStepChainGrid()));
    const beyond = assessHints(toPuzzle(multiStepChainGrid()), 'Beyond Expert');
    expect(untiered.chain!.map((o) => o.strategyId)).toEqual([
      'pointing',
      'pointing',
      'claiming',
      'claiming',
      'naked-pair',
      'hidden-single',
    ]);
    expect(beyond.chain).toEqual(untiered.chain);
  });

  it('falls back to the driver trace when the cap finds no path', () => {
    // the no-payoff fixture under Intermediate: ALS-XZ — the only technique
    // that fires — sits above the cap, the bounded search gives up, and the
    // driver-faithful chain stands in so the card is never lost
    const capped = assessHints(toPuzzle(noPayoffGrid()), 'Intermediate');
    const untiered = assessHints(toPuzzle(noPayoffGrid()));
    expect(capped.chain!.map((o) => o.strategyId)).toEqual(['als-xz']);
    expect(capped.chainEnd).toBe('stuck');
    expect(capped.message).toContain('leads to no digit');
    expect(capped.chain).toEqual(untiered.chain);
  });

  it('caps a placing chain to the tier placing techniques', () => {
    // the dense fixture fires eighteen elimination-only techniques alongside
    // the two placing ones — the chain's promise is the next digit, so the
    // Novice band offers only the hidden single (the only Novice technique),
    // and it places right away
    const novice = assessHints(toPuzzle(mixedFireGrid()), 'Novice');
    expect(novice.status).toBe('hint');
    expect(novice.chain!.map((o) => o.strategyId)).toEqual(['hidden-single']);
    expect(novice.chain!.every((o) => o.step.placements!.length > 0)).toBe(true);
    for (const option of novice.chain!) {
      expect(
        RANK[option.technique.difficulty.tier],
        option.strategyId,
      ).toBeLessThanOrEqual(RANK['Novice']);
    }

    // without a tier the chain is the driver's own — hidden single first
    // anyway (registry order tries the easiest technique first)
    const untiered = assessHints(toPuzzle(mixedFireGrid()));
    expect(untiered.chain!.map((o) => o.strategyId)).toEqual(['hidden-single']);
  });
});

describe('techniqueFor', () => {
  it('resolves a registry id to its guide content', () => {
    const technique = techniqueFor('hidden-single');
    expect(technique).toBeDefined();
    expect(technique!.name).toBe('Hidden Single');
  });

  it('returns undefined for an unknown id', () => {
    expect(techniqueFor('no-such-technique')).toBeUndefined();
  });
});

describe('conclusionFor', () => {
  it('states placements first, then eliminations grouped by digit', () => {
    const step: TechniqueStep = {
      strategyId: 'test',
      placements: [{ index: 4, digit: 7 }],
      eliminations: [
        { index: 10, digits: [3, 5] },
        { index: 19, digits: [3] },
        { index: 27, digits: [5] },
      ],
    };
    expect(conclusionFor(step)).toBe(
      'Place 7 at r1c5; Remove candidate 3 from r2c2, r3c2; Remove candidate 5 from r2c2, r4c1',
    );
  });

  it('orders digits ascending and cells in elimination order', () => {
    const step: TechniqueStep = {
      strategyId: 'test',
      eliminations: [
        { index: 80, digits: [9, 2] },
        { index: 0, digits: [2] },
      ],
    };
    // digit 2 before digit 9; within digit 2, r9c9 before r1c1 (elimination order)
    expect(conclusionFor(step)).toBe(
      'Remove candidate 2 from r9c9, r1c1; Remove candidate 9 from r9c9',
    );
  });

  it('returns an empty string for a step with nothing to say', () => {
    expect(conclusionFor({ strategyId: 'test' })).toBe('');
  });
});