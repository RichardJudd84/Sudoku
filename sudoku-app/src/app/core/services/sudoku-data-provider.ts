import { Injectable } from '@angular/core';
import { SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { StrategyTier } from '../../sudoku/models/strategy';

/**
 * One saved puzzle and its difficulty tier. The tier is computed once, in the
 * new-puzzle view (the solver rates the clue set there), and stored alongside the
 * puzzle so the solve view can show it without re-running the solver over the
 * work-in-progress board. Optional: saves from before the field existed — and
 * puzzles the technique set cannot rate — load unchanged (the gotcha-16
 * optional-field pattern).
 */
interface SavedPuzzle {
  puzzle: SudokuPuzzle;
  tier?: StrategyTier;
}

@Injectable({
  providedIn: 'root',
})
export class SudokuDataProvider {
  private readonly KEY = 'saved_puzzles';

  savePuzzle(puzzle: SudokuPuzzle, tier?: StrategyTier) {
    // `tier: undefined` is dropped by JSON.stringify, so an unrated puzzle keeps
    // the envelope small and round-trips as `{ puzzle }`.
    localStorage.setItem(this.KEY, JSON.stringify({ puzzle, tier }));
  }

  getPuzzle() {
    const saved = this.read();
    if (!saved) {
      return undefined;
    } else {
      return saved.puzzle;
    }
  }

  /** The saved puzzle's difficulty tier, if it has one. */
  getTier() {
    return this.read()?.tier;
  }

  hasSavedPuzzled() {
    return !!localStorage.getItem(this.KEY);
  }

  /** Reads the saved envelope. Saves from before the envelope existed are a bare
   *  9×9 array — they load as the puzzle itself, with no tier. */
  private read(): SavedPuzzle | undefined {
    const raw = localStorage.getItem(this.KEY);
    if (!raw) {
      return undefined;
    }
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { puzzle: parsed as SudokuPuzzle };
    }
    return parsed as SavedPuzzle;
  }
}
