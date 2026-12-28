import { ChangeDetectorRef, Component, ElementRef, inject, ViewChild } from '@angular/core';
import { SudokuDataProvider } from '../../core/services/sudoku-data-provider';
import {
  SudokuScanner,
  ScanFailure,
  ScanResult,
  needsUserCheck,
  checkCandidatesFor,
} from '../../core/services/sudoku-scanner';
import { SudokuValidator } from '../../core/services/sudoku-validator';
import { rateTier } from '../../core/services/sudoku-difficulty';
import { CellValue, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { StrategyTier } from '../../sudoku/models/strategy';
import { SudokuBoardComponent } from '../../sudoku/sudoku-board-component/sudoku-board-component';
import { SudokuControlsComponent } from '../../sudoku/sudoku-contols-component/sudoku-controls-component';
import { SudokuBuilder } from '../../core/services/sudoku-builder';
import { PlayControlComponent } from '../../sudoku/sudoku-contols-component/controls/play-control';
import { ResetControlComponent } from '../../sudoku/sudoku-contols-component/controls/reset-control';
import { ScanControlComponent } from '../../sudoku/sudoku-contols-component/controls/scan-control';
import { PhotoReviewComponent } from './photo-review/photo-review';
import { Router } from '@angular/router';

@Component({
  selector: 'app-puzzle-load',
  imports: [
    SudokuBoardComponent,
    SudokuControlsComponent,
    ResetControlComponent,
    PlayControlComponent,
    ScanControlComponent,
    PhotoReviewComponent,
  ],
  templateUrl: './puzzle-new.html',
  styleUrl: './puzzle-new.scss',
})
export class PuzzleNewComponent {
  puzzle: SudokuPuzzle;
  scanning = false;
  message: string | null = null;
  /** The puzzle's difficulty tier, rated live from the clue set: the tier of the
   *  hardest technique the technique-set solver needs. `null` — nothing shown —
   *  while the board conflicts or the technique set cannot finish it (a stuck
   *  rating would be a misleading lower bound). Recomputed on every placed-value
   *  edit, scan, and reset; stored on the puzzle when Play is pressed. */
  tier: StrategyTier | null = null;
  /** The picked photo waiting in the review overlay, if any. */
  reviewFile: File | null = null;

  // the scan resolves on a promise chain that is not tracked by the zone (the
  // lazy `import()` of the recognizer is not zone-patched), so the busy overlay
  // and the summary are pushed to change detection by hand.
  private readonly cdr = inject(ChangeDetectorRef);

  @ViewChild('photo') private readonly photoInput!: ElementRef<HTMLInputElement>;

  constructor(
    private readonly dataProvider: SudokuDataProvider,
    private readonly builder: SudokuBuilder,
    private readonly scanner: SudokuScanner,
    private readonly validator: SudokuValidator,
    private readonly router: Router,
  ) {
    this.puzzle = this.builder.getNewPuzzle();
  }

  protected clearPuzzle() {
    this.puzzle = this.builder.getNewPuzzle();
    this.updateDifficulty();
  }

  /** Re-rates the board's difficulty after a change: a conflicting board is not
   *  rated (the same gate Play uses), and so is only a board the technique set
   *  can finish (`rateTier` returns null for a stuck or already-solved board).
   *  Cheap enough to run on every placed-value edit (measured: ~21ms worst case,
   *  typically well under 1ms) that no debounce or button is needed. */
  protected updateDifficulty() {
    const conflicting = this.validator.findConflicts(this.puzzle).size > 0;
    this.tier = conflicting ? null : rateTier(this.puzzle);
  }

  /** Saves and moves to the solve view — but only for a consistent puzzle:
   *  conflicting clues (a digit repeated in a row, column, or box) block the
   *  way, and the message points at the highlighted cells. The board already
   *  marks them live (`validate` is on for this view), so the toast is the
   *  explanation, not the first notice. */
  protected play() {
    const conflicts = this.validator.findConflicts(this.puzzle);
    if (conflicts.size > 0) {
      this.message = `${conflicts.size} conflicting clue(s) — resolve the highlighted cells to play.`;
      return;
    }
    this.dataProvider.savePuzzle(this.puzzle, this.tier ?? undefined);
    this.router.navigate(['play']);
  }

  /** Opens the photo picker (camera or the image library, per the OS). */
  protected pickPhoto() {
    if (!this.scanning && !this.reviewFile) {
      this.photoInput.nativeElement.click();
    }
  }

  /** Hands the picked file to the review overlay, where it can be rotated
   *  before it is read. */
  protected photoChosen(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ''; // let the same file be picked again
    if (file) {
      this.reviewFile = file;
    }
  }

  protected closeReview() {
    this.reviewFile = null;
  }

  /**
   * Reads the reviewed photo and replaces the board with the recognized givens.
   * The review emits a promise and closes at once, so `scanning` covers both
   * producing the scan bytes (canvas render on iPhone photos) and the
   * recognition itself, which runs on the main thread in a lazy chunk; a
   * capture failure lands in the same toast as a parse failure. `markForCheck`
   * is required: the emit arrives in a promise continuation that this zoneless
   * app does not track, so closing the overlay and showing the busy state have
   * to be pushed to change detection by hand — once now and once when the scan
   * settles.
   *
   * The scan waits for the busy overlay to actually **paint** (a synchronous
   * change-detection pass plus one animation frame pair) before it starts:
   * recognition hogging the main thread right away can finish the whole scan —
   * overlay added and removed — between two paints, so the spinner would never
   * be seen (measured: a fast scan produced zero painted frames while
   * `scanning` was true). Once painted, the transform-only CSS animation keeps
   * spinning on the compositor even while the recognizer blocks the thread.
   */
  protected async reviewed(bytes: Promise<Uint8Array>) {
    this.reviewFile = null;
    this.scanning = true;
    this.message = null;
    this.tier = null; // the board is about to be replaced: blank the rating
    this.cdr.detectChanges();
    await nextPaint();
    try {
      const result = await this.scanner.scan(await bytes);
      this.puzzle = this.buildPuzzle(result);
      this.message = this.summary(result);
    } catch (error) {
      this.message = error instanceof ScanFailure ? error.message : 'The photo could not be read.';
    } finally {
      this.scanning = false;
      // rate whichever board is now on screen: the scan's clues on success, the
      // untouched board on failure (its previous tier comes back)
      this.updateDifficulty();
      this.cdr.markForCheck();
    }
  }

  /**
   * A fresh grid whose recognized clues are readonly givens, with `needsCheck`
   * on the reads the recognizer was not sure of, and the check picker's
   * suggestions (`checkCandidates`) behind them. Two tiers: a clue that passed
   * the recognizer's gates but matched weakly (score under UNCERTAIN_SCORE, or
   * a margin under UNCERTAIN_MARGIN over the runner-up digit) is prefilled
   * with the guess and flagged; a cell with ink but no confident match (the
   * `unrecognized` count) is left empty and flagged. The user confirms or
   * corrects the flagged cells — an explicit choice in the check picker (or a
   * typed digit) clears the flag.
   */
  private buildPuzzle(result: ScanResult): SudokuPuzzle {
    const puzzle = this.builder.getNewPuzzle();
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        const digit = result.grid[row][col];
        const recognition = result.recognitions[row * 9 + col];
        if (digit > 0) {
          const cell = this.builder.getNewCell(digit.toString() as CellValue);
          cell.needsCheck = needsUserCheck(recognition);
          if (cell.needsCheck) {
            cell.checkCandidates = checkCandidatesFor(recognition);
          }
          puzzle[row][col] = cell;
        } else if (needsUserCheck(recognition)) {
          const cell = this.builder.getNewCell();
          cell.needsCheck = true;
          cell.checkCandidates = checkCandidatesFor(recognition);
          puzzle[row][col] = cell;
        }
      }
    }
    return puzzle;
  }

  private summary(result: ScanResult): string {
    const parts = [`${result.clues} clues read`];
    const toCheck = this.puzzle.flat().filter((cell) => cell.needsCheck).length;
    if (toCheck > 0) {
      parts.push(`${toCheck} cell(s) need checking`);
    }
    return parts.join(', ');
  }
}

/** Resolves once the browser has painted the current DOM: the first rAF callback
 *  runs before the frame's paint, the second after it. Used to keep a heavy
 *  synchronous pipeline (photo recognition) from running — and hiding — the
 *  busy overlay that precedes it. */
function nextPaint(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))),
  );
}
