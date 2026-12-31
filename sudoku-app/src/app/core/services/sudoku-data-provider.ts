import { Injectable } from '@angular/core';
import { SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { BoardTier } from '../../sudoku/models/strategy';
import { migrateLegacyCandidates } from '../../sudoku/domain/notes';

/**
 * One saved puzzle and its difficulty rating. The rating is computed once, in
 * the new-puzzle view (the solver rates the clue set there), and stored
 * alongside the puzzle so the solve view can show it without re-running the
 * solver over the work-in-progress board. Optional: saves from before the
 * field existed — and puzzles with no work to rate — load unchanged (the
 * gotcha-16 optional-field pattern).
 */
interface SavedPuzzle {
  puzzle: SudokuPuzzle;
  tier?: BoardTier;
}

@Injectable({
  providedIn: 'root',
})
export class SudokuDataProvider {
  private readonly KEY = 'saved_puzzles';

  savePuzzle(puzzle: SudokuPuzzle, tier?: BoardTier) {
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
   *  9×9 array — they load as the puzzle itself, with no tier. Saves from
   *  before the tri-state candidate model carry boolean mark sets (the
   *  whitelist era's all-false untouched cells, the all-alive model's
   *  all-true ones); those load migrated onto `null | true | false` (see
   *  `migrateLegacyCandidates`) — the migration is in-memory, and the play
   *  view's next autosave persists it. */
  private read(): SavedPuzzle | undefined {
    const raw = localStorage.getItem(this.KEY);
    if (!raw) {
      return undefined;
    }
    const parsed: unknown = JSON.parse(raw);
    const saved: SavedPuzzle = Array.isArray(parsed)
      ? { puzzle: parsed as SudokuPuzzle }
      : (parsed as SavedPuzzle);
    migrateLegacyCandidates(saved.puzzle);
    return saved;
  }
}
