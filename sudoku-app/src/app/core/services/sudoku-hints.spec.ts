import { describe, expect, it } from 'vitest';
import { assessHints, conclusionFor, techniqueFor } from './sudoku-hints';
import { CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { cellValues } from '../../sudoku/models/sudoku-constants';
import { TechniqueStep } from '../../sudoku/domain/solver/board';
import { solve } from '../../sudoku/domain/solver/solve';
import { TECHNIQUES } from '../../sudoku/domain/solver/techniques/registry';

/**
 * The hint engine's gate contract: completion first, then validity, then every
 * technique that can fire (registry order). The solver sees placed digits only
 * — pencil marks never feed a hint.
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
 *  fire alongside. The one-step-degradation filter's fixture: with notes off
 *  the degraded card offers only the placing techniques. */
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

describe('assessHints', () => {
  it('reports a solved board as solved — nothing left to hint', () => {
    const assessment = assessHints(toPuzzle(fullGrid()));
    expect(assessment.status).toBe('solved');
    expect(assessment.message).toContain('already solved');
    expect(assessment.options).toBeUndefined();
  });

  it('reports an empty board as stuck — no technique can fire', () => {
    const assessment = assessHints([]);
    expect(assessment.status).toBe('stuck');
    expect(assessment.message).toContain('No technique');
    expect(assessment.options).toBeUndefined();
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

  it('reports conflicting cells with their count, hints withheld', () => {
    // two 5s side by side in row 0 — the board is not a position to reason from
    const grid = fullGrid().map((row) => row.map(() => 0));
    grid[0][0] = 5;
    grid[0][1] = 5;
    const assessment = assessHints(toPuzzle(grid));
    expect(assessment.status).toBe('conflicting');
    expect(assessment.conflictCount).toBe(2);
    expect(assessment.message).toContain('2');
    expect(assessment.options).toBeUndefined();
  });

  it('checks completion first: a full board that conflicts is conflicting, not solved', () => {
    // swap two cells of the completed grid: filled, but the swap breaks rows
    const grid = fullGrid();
    const tmp = grid[0][0];
    grid[0][0] = grid[0][1];
    grid[0][1] = tmp;
    const assessment = assessHints(toPuzzle(grid));
    expect(assessment.status).toBe('conflicting');
    expect(assessment.conflictCount).toBeGreaterThan(0);
  });

  it('offers every firing technique, the next one first, in registry order', () => {
    // a completed grid minus one cell: hidden singles and naked singles fire
    // (the hole is forced), nothing else can — and hidden-single leads
    const assessment = assessHints(toPuzzle(nearlySolvedGrid(40)));
    expect(assessment.status).toBe('hint');
    const options = assessment.options!;
    expect(options.length).toBeGreaterThanOrEqual(2);

    // the first option is exactly what the driver would apply next: the
    // easiest firing technique in registry order
    expect(options[0].strategyId).toBe('hidden-single');
    expect(options.some((o) => o.strategyId === 'naked-single')).toBe(true);

    // registry order: each option's technique appears no later than the next
    const orderOf = (id: string) => TECHNIQUES.findIndex((t) => t.strategyId === id);
    for (let i = 1; i < options.length; i++) {
      expect(orderOf(options[i].strategyId)).toBeGreaterThan(orderOf(options[i - 1].strategyId));
    }

    // every option carries the guide content and the step to visualize
    for (const option of options) {
      expect(option.technique.name).toBeTruthy();
      expect(option.technique.description).toBeTruthy();
      expect(option.step.strategyId).toBe(option.strategyId);
    }
  });

  it('ignores pencil marks — the hint depends on placed digits only', () => {
    // the deduction never sees the marks (step mode consults them for
    // presentation only, when they speak about a step — see the Policy 1
    // block below); here every marked digit is silent about every firing
    // step (they place 9 at the hole with no eliminations), so the
    // assessment is byte-for-byte the same
    const clean = assessHints(toPuzzle(nearlySolvedGrid(40)));
    const marked = toPuzzle(nearlySolvedGrid(40));
    // mark a wrong digit everywhere the solver would not look: the assessment
    // must be byte-for-byte the same
    for (const row of marked) {
      for (const cell of row) {
        cell.possibleValues['1'] = true;
        cell.possibleValues['2'] = true;
      }
    }
    expect(assessHints(marked)).toEqual(clean);
  });
});

/**
 * Step mode with notes on — Policy 1 (docs/notes-and-hints.md, Decision 5):
 * truth deduces, notes filter the presentation. The solver still reasons only
 * from placed digits, so which techniques fire and what they conclude never
 * changes; the marks shape only what the card says — struck eliminations are
 * never re-taught, the player's own naked single is confirmed, and clashes
 * between the step and a note are surfaced rather than swallowed.
 */
describe('assessHints — notes-aware step mode (Policy 1)', () => {
  it('never re-teaches an elimination the player already struck', () => {
    const puzzle = toPuzzle(multiStepChainGrid());
    const before = assessHints(puzzle);
    const option = before.options![0];
    const eliminations = option.step.eliminations!;
    expect(eliminations.length).toBeGreaterThan(0);

    // strike the first elimination's digit on its cell — the player already
    // crossed it out, so the hint must not teach it again
    const target = eliminations[0];
    const digit = target.digits[0];
    puzzle[Math.floor(target.index / 9)][target.index % 9].possibleValues[
      String(digit) as CellValue
    ] = false;

    const after = assessHints(puzzle);
    const afterOption = after.options![0];

    // the conclusion is the same line minus the struck pair — the engine's
    // own wording, computed from the step with the pair removed
    const doctored: TechniqueStep = {
      ...afterOption.step,
      eliminations: eliminations
        .map((e) =>
          e.index === target.index ? { ...e, digits: e.digits.filter((d) => d !== digit) } : e,
        )
        .filter((e) => e.digits.length > 0),
    };
    expect(afterOption.conclusion).toBe(conclusionFor(doctored));

    // a struck mark is "already known", not a clash: no annotation
    expect(afterOption.annotations).toBeUndefined();

    // the step itself is untouched — the board visualization stays faithful
    // to the technique's full pattern (input purity)
    expect(afterOption.step).toEqual(option.step);
  });

  it('surfaces a discrepancy when the technique rules out a written candidate', () => {
    const puzzle = toPuzzle(multiStepChainGrid());
    const option = assessHints(puzzle).options![0];
    const target = option.step.eliminations![0];
    const digit = target.digits[0];
    const row = Math.floor(target.index / 9);
    const col = target.index % 9;

    // the player wrote the candidate the technique is about to eliminate
    puzzle[row][col].possibleValues[String(digit) as CellValue] = true;

    const afterOption = assessHints(puzzle).options![0];
    const annotations = afterOption.annotations!;
    expect(annotations).toHaveLength(1);
    expect(annotations[0].kind).toBe('discrepancy');
    expect(annotations[0].message).toContain(`You wrote ${digit}`);
    expect(annotations[0].message).toContain(`r${row + 1}c${col + 1}`);

    // a written mark is not filtered — the elimination is still taught, and
    // the conclusion is the plain one; the clash is surfaced alongside it
    expect(afterOption.conclusion).toBe(conclusionFor(afterOption.step));
    expect(afterOption.step).toEqual(option.step);
  });

  it('confirms the player\'s own naked single', () => {
    // the hole (index 40, r5c5) takes 9 — write it and only it, and the
    // solver validates the player's deduction
    const puzzle = toPuzzle(nearlySolvedGrid(40));
    puzzle[4][4].possibleValues['9'] = true;

    const afterOption = assessHints(puzzle).options![0];
    expect(afterOption.strategyId).toBe('hidden-single');
    const annotations = afterOption.annotations!;
    expect(annotations).toHaveLength(1);
    expect(annotations[0].kind).toBe('confirmed');
    expect(annotations[0].message).toContain('Confirmed');
    expect(annotations[0].message).toContain('9');
    expect(annotations[0].message).toContain('r5c5');

    // the placement is still stated — a confirmation does not replace it
    expect(afterOption.conclusion).toBe('Place 9 at r5c5');
  });

  it('surfaces a discrepancy when the technique places a digit the player struck', () => {
    const puzzle = toPuzzle(nearlySolvedGrid(40));
    puzzle[4][4].possibleValues['9'] = false; // struck the digit that lands there

    const afterOption = assessHints(puzzle).options![0];
    const annotations = afterOption.annotations!;
    expect(annotations).toHaveLength(1);
    expect(annotations[0].kind).toBe('discrepancy');
    expect(annotations[0].message).toContain('You struck 9 at r5c5');
  });

  it('treats untouched marks as no opinion — no annotations, plain conclusions', () => {
    const puzzle = toPuzzle(nearlySolvedGrid(40)); // every slot null
    const assessment = assessHints(puzzle);
    expect(assessment.options!.length).toBeGreaterThan(0);
    for (const option of assessment.options!) {
      expect(option.annotations).toBeUndefined();
      expect(option.conclusion).toBe(conclusionFor(option.step));
    }
  });

  it('chain mode never consults the marks — the page is closed', () => {
    const clean = assessHints(toPuzzle(multiStepChainGrid()), 'chain');
    const marked = toPuzzle(multiStepChainGrid());
    // scatter marks — including strikes on cells the chain's steps eliminate
    // from, and a written candidate nowhere near the chain: none of it may
    // touch the notes-off card
    for (const e of clean.chain![0].step.eliminations!) {
      marked[Math.floor(e.index / 9)][e.index % 9].possibleValues[String(e.digits[0]) as CellValue] = false;
    }
    marked[4][4].possibleValues['1'] = true;

    const dirty = assessHints(marked, 'chain');
    expect(dirty.status).toBe('hint');
    expect(dirty.chain).toEqual(clean.chain);
  });
});

/**
 * Chain mode (`'chain'`) — the notes-off surface: the page is closed, so the
 * card carries the reasoning the pencil would otherwise do. The chain is the
 * driver's own trace prefix up to the first placement; a one-step chain
 * degrades to the single-step card, and the message gates (solved,
 * conflicting, stuck) are the same ones step mode computes.
 */
describe('assessHints — chain mode', () => {
  it('returns the driver-faithful chain to the next placement', () => {
    const assessment = assessHints(toPuzzle(multiStepChainGrid()), 'chain');
    expect(assessment.status).toBe('hint');
    expect(assessment.options).toBeUndefined();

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

  it('shows the whole chain with a message when the technique set never places', () => {
    // The Platinum Blonde mid-trace fixture: the technique set fires exactly
    // one technique (an ALS-XZ elimination) and exhausts without landing a
    // digit — the card carries the step plus the explanatory line, no payoff
    // (the view gates the green highlight on `chainEnd === 'placement'`).
    // One step is the point: the chain still renders — the one-step
    // degradation applies only to chains that end in a placement.
    const assessment = assessHints(toPuzzle(noPayoffGrid()), 'chain');
    expect(assessment.status).toBe('hint');
    expect(assessment.options).toBeUndefined();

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

  it('degrades to the single-step card when the next digit is one technique away', () => {
    // the hole is forced: a hidden single fires and places right away — there
    // is no path to show, so the chain is the step card itself
    const puzzle = toPuzzle(nearlySolvedGrid(40));
    const chained = assessHints(puzzle, 'chain');
    const stepped = assessHints(puzzle, 'step');
    expect(chained.status).toBe('hint');
    expect(chained.chain).toBeUndefined();
    expect(chained.options).toEqual(stepped.options);
    expect(chained.options![0].strategyId).toBe('hidden-single');
  });

  it('limits the degraded card to techniques that end in a placement', () => {
    // the dense fixture fires eighteen elimination-only techniques alongside
    // the two placing ones — notes off, the card's promise is the next digit,
    // so an elimination-only option (which lands no value) is not offered
    const puzzle = toPuzzle(mixedFireGrid());
    const chained = assessHints(puzzle, 'chain');
    expect(chained.status).toBe('hint');
    expect(chained.chain).toBeUndefined();
    expect(chained.options!.map((o) => o.strategyId)).toEqual(['hidden-single', 'naked-single']);
    for (const option of chained.options!) {
      expect(option.step.placements!.length).toBeGreaterThan(0);
    }

    // step mode is untouched: with notes on, every firing technique stays an
    // option — elimination-only hints are exactly what the notes surface wants
    const stepped = assessHints(puzzle, 'step');
    expect(stepped.options!.length).toBeGreaterThan(chained.options!.length);
    expect(stepped.options!.map((o) => o.strategyId)).toContain('pointing');
  });

  it('reports stuck when no technique fires — the chain cannot start', () => {
    const assessment = assessHints([], 'chain');
    expect(assessment.status).toBe('stuck');
    expect(assessment.message).toContain('No technique');
    expect(assessment.chain).toBeUndefined();
    expect(assessment.options).toBeUndefined();
  });

  it('keeps the message gates — solved and conflicting boards carry no chain', () => {
    const solved = assessHints(toPuzzle(fullGrid()), 'chain');
    expect(solved.status).toBe('solved');
    expect(solved.chain).toBeUndefined();

    const grid = fullGrid().map((row) => row.map(() => 0));
    grid[0][0] = 5;
    grid[0][1] = 5;
    const conflicting = assessHints(toPuzzle(grid), 'chain');
    expect(conflicting.status).toBe('conflicting');
    expect(conflicting.conflictCount).toBe(2);
    expect(conflicting.chain).toBeUndefined();
  });

  it('the default mode is step — a multi-step board still offers the firing techniques', () => {
    const assessment = assessHints(toPuzzle(multiStepChainGrid()));
    expect(assessment.status).toBe('hint');
    expect(assessment.chain).toBeUndefined();
    // step mode offers every technique that can fire on the position — the
    // elimination-only techniques first (registry order), not just the chain
    expect(assessment.options!.length).toBeGreaterThanOrEqual(2);
    expect(assessment.options![0].strategyId).toBe('pointing');
  });
});

/**
 * The tier cap: with the puzzle's saved tier, the chain-mode card is the
 * **shortest** chain the tier's techniques allow — a hint never teaches above
 * the puzzle's band, even when the driver's greedy trace (or a shorter
 * above-tier route) would say otherwise. Without a tier (a legacy save) — or
 * Beyond the ladder — the chain is the driver-faithful one, uncapped.
 */
describe('assessHints — chain mode tier cap', () => {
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
    const assessment = assessHints(toPuzzle(multiStepChainGrid()), 'chain', 'Intermediate');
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
    const untiered = assessHints(toPuzzle(multiStepChainGrid()), 'chain');
    const beyond = assessHints(toPuzzle(multiStepChainGrid()), 'chain', 'Beyond Expert');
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
    const capped = assessHints(toPuzzle(noPayoffGrid()), 'chain', 'Intermediate');
    const untiered = assessHints(toPuzzle(noPayoffGrid()), 'chain');
    expect(capped.chain!.map((o) => o.strategyId)).toEqual(['als-xz']);
    expect(capped.chainEnd).toBe('stuck');
    expect(capped.message).toContain('leads to no digit');
    expect(capped.chain).toEqual(untiered.chain);
  });

  it('caps the degraded one-step card to the tier placing techniques', () => {
    // the dense fixture's placing techniques: hidden-single (Novice) and
    // naked-single (Beginner) — a Novice tier offers only the first
    const novice = assessHints(toPuzzle(mixedFireGrid()), 'chain', 'Novice');
    expect(novice.status).toBe('hint');
    expect(novice.chain).toBeUndefined();
    expect(novice.options!.map((o) => o.strategyId)).toEqual(['hidden-single']);

    // without a tier both stand
    const untiered = assessHints(toPuzzle(mixedFireGrid()), 'chain');
    expect(untiered.options!.map((o) => o.strategyId)).toEqual([
      'hidden-single',
      'naked-single',
    ]);
  });

  it('step mode ignores the tier — every firing technique stays an option', () => {
    // notes on, the card is the player's explicit choice of alternatives:
    // the cap is a chain-mode concern only
    const capped = assessHints(toPuzzle(mixedFireGrid()), 'step', 'Novice');
    const untiered = assessHints(toPuzzle(mixedFireGrid()), 'step');
    expect(capped.options!.map((o) => o.strategyId)).toEqual(
      untiered.options!.map((o) => o.strategyId),
    );
    expect(capped.options!.length).toBeGreaterThan(2);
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