import { TestBed } from '@angular/core/testing';
import { SudokuValidator } from './sudoku-validator';
import {
  CellValue,
  ISudokuCell,
  IPossibleValues,
  SudokuPuzzle,
} from '../../sudoku/models/sudoku-models';

const noMarks = (): IPossibleValues => ({
  1: false,
  2: false,
  3: false,
  4: false,
  5: false,
  6: false,
  7: false,
  8: false,
  9: false,
});

function puzzleWith(digits: Record<string, CellValue>): SudokuPuzzle {
  const puzzle: SudokuPuzzle = [];
  for (let row = 0; row < 9; row++) {
    const cells: ISudokuCell[] = [];
    for (let col = 0; col < 9; col++) {
      const value = digits[`${row},${col}`] ?? null;
      cells.push({ value, readonly: value !== null, possibleValues: noMarks() });
    }
    puzzle.push(cells);
  }
  return puzzle;
}

describe('SudokuValidator', () => {
  let validator: SudokuValidator;

  beforeEach(() => {
    validator = TestBed.inject(SudokuValidator);
  });

  it('reports a repeated digit, keyed by board index', () => {
    const conflicts = validator.findConflicts(puzzleWith({ '0,0': '5', '0,1': '5' }));
    expect([...conflicts.keys()]).toEqual([0, 1]);
    expect(conflicts.get(0)).toEqual(new Set(['row', 'box']));
    expect(conflicts.get(1)).toEqual(new Set(['row', 'box']));
  });

  it('is stateless: the result depends only on the puzzle passed in', () => {
    const conflicting = puzzleWith({ '4,4': '2', '4,8': '2' });
    const first = validator.findConflicts(conflicting);
    const second = validator.findConflicts(conflicting);
    expect([...second.keys()].sort((a, b) => a - b)).toEqual(
      [...first.keys()].sort((a, b) => a - b),
    );

    // the same service instance reports a fixed puzzle as consistent
    conflicting[4][8].value = null;
    expect(validator.findConflicts(conflicting).size).toBe(0);
  });
});
