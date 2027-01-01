import { TestBed } from '@angular/core/testing';
import { SudokuDataProvider } from './sudoku-data-provider';
import { SudokuBuilder } from './sudoku-builder';
import { SudokuPuzzle, CellValue } from '../../sudoku/models/sudoku-models';

/**
 * The provider's contract with `localStorage`: one saved puzzle under a single
 * key, stored as a `{ puzzle, tier? }` envelope. The tier is optional — saves
 * from before it existed (and puzzles the technique set cannot rate) carry no
 * tier — and saves from before the envelope existed are a bare 9×9 array that
 * must still load (the gotcha-16 optional-field pattern, one level up).
 */
describe('SudokuDataProvider', () => {
  let provider: SudokuDataProvider;
  let puzzle: SudokuPuzzle;

  beforeEach(() => {
    localStorage.clear();
    provider = TestBed.inject(SudokuDataProvider);
    puzzle = new SudokuBuilder().getNewPuzzle();
    puzzle[0][0].value = '5';
    puzzle[0][0].readonly = true;
  });

  it('round-trips a puzzle with its tier', () => {
    provider.savePuzzle(puzzle, 'Expert');

    expect(provider.getPuzzle()).toEqual(puzzle);
    expect(provider.getTier()).toBe('Expert');
  });

  it('round-trips the stored solutions the wrong-entry marking compares against', () => {
    // the new-puzzle view stamps the puzzle's unique solution onto every cell
    // when it saves — the solve view's marking (and the hint's wrong-entry
    // gate) reads it back from the save, so the field must survive the round
    // trip through JSON like any other cell field
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        puzzle[r][c].solution = (String(((r * 9 + c) % 9) + 1) as CellValue);
      }
    }
    provider.savePuzzle(puzzle, 'Intermediate');

    const loaded = provider.getPuzzle()!;
    expect(loaded.every((row) => row.every((cell) => cell.solution != null))).toBe(true);
    expect(loaded[0][0].solution).toBe(puzzle[0][0].solution);
    expect(loaded[8][8].solution).toBe(puzzle[8][8].solution);
  });

  it('round-trips a puzzle without a tier', () => {
    provider.savePuzzle(puzzle);

    expect(provider.getPuzzle()).toEqual(puzzle);
    expect(provider.getTier()).toBeUndefined();
    // the envelope stays small: no tier key at all, not `"tier": null`
    const stored = JSON.parse(localStorage.getItem('saved_puzzles')!);
    expect(Object.keys(stored)).toEqual(['puzzle']);
  });

  it('loads a save from before the envelope existed (a bare 9×9 array)', () => {
    // the legacy shape: the puzzle itself, no wrapper, no tier
    localStorage.setItem('saved_puzzles', JSON.stringify(puzzle));

    expect(provider.getPuzzle()).toEqual(puzzle);
    expect(provider.getTier()).toBeUndefined();
    expect(provider.hasSavedPuzzled()).toBe(true);
  });

  it('overwrites the single saved puzzle', () => {
    provider.savePuzzle(puzzle, 'Beginner');
    const next = new SudokuBuilder().getNewPuzzle();
    next[4][4].value = '9';
    provider.savePuzzle(next);

    expect(provider.getPuzzle()).toEqual(next);
    // the overwrite drops the old rating too: a different puzzle must never
    // inherit the previous save's tier
    expect(provider.getTier()).toBeUndefined();
  });

  it('reports whether a puzzle is saved', () => {
    expect(provider.hasSavedPuzzled()).toBe(false);
    expect(provider.getPuzzle()).toBeUndefined();
    expect(provider.getTier()).toBeUndefined();

    provider.savePuzzle(puzzle);

    expect(provider.hasSavedPuzzled()).toBe(true);
  });
});
