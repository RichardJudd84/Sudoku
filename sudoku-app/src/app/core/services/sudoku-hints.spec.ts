import { describe, expect, it } from 'vitest';
import { assessHints, conclusionFor, techniqueFor } from './sudoku-hints';
import { CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { cellValues } from '../../sudoku/models/sudoku-constants';
import { TechniqueStep } from '../../sudoku/domain/solver/board';
import { TECHNIQUES } from '../../sudoku/domain/solver/techniques/registry';

/**
 * The hint engine's gate contract: completion first, then validity, then every
 * technique that can fire (registry order). The solver sees placed digits only
 * — pencil marks never feed a hint.
 */

function emptyPossibleValues(): IPossibleValues {
  const values = {} as IPossibleValues;
  for (const v of cellValues) values[v] = false;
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