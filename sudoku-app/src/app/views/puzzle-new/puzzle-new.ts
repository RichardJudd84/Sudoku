import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  inject,
  InjectionToken,
  ViewChild,
} from '@angular/core';
import { SudokuDataProvider } from '../../core/services/sudoku-data-provider';
import { AppSettings } from '../../core/services/app-settings';
import {
  SudokuScanner,
  ScanFailure,
  ScanResult,
  needsUserCheck,
  checkCandidatesFor,
} from '../../core/services/sudoku-scanner';
import { assessPuzzle, MIN_CLUES, PuzzleAssessment } from '../../core/services/sudoku-validity';
import { findUniqueSolution } from '../../sudoku/domain/solver/solutions';
import { SudokuUtils } from '../../core/services/sudoku-utils';
import {
  GenerateOptions,
  GENERATABLE_TIERS,
  GeneratedPuzzle,
  generatePuzzle,
} from '../../core/services/sudoku-generator';
import { CellValue, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { BoardTier } from '../../sudoku/models/strategy';
import { SudokuBoardComponent } from '../../sudoku/sudoku-board-component/sudoku-board-component';
import { SudokuControlsComponent } from '../../sudoku/sudoku-contols-component/sudoku-controls-component';
import { SudokuBuilder } from '../../core/services/sudoku-builder';
import { PlayControlComponent } from '../../sudoku/sudoku-contols-component/controls/play-control';
import { ResetControlComponent } from '../../sudoku/sudoku-contols-component/controls/reset-control';
import { ScanControlComponent } from '../../sudoku/sudoku-contols-component/controls/scan-control';
import { GenerateControlComponent } from '../../sudoku/sudoku-contols-component/controls/generate-control';
import { PhotoReviewComponent } from './photo-review/photo-review';
import { Router } from '@angular/router';

/** The generator the view calls — a seam for the specs, which stub the dig
 *  loop (the real one runs the solution counter up to ~120 times, and the
 *  test bundle inlines source modules, so `vi.mock` cannot reach them; a
 *  provided token can). The default is the pure {@link generatePuzzle}. */
export const PUZZLE_GENERATOR = new InjectionToken<
  (options: GenerateOptions) => GeneratedPuzzle | null
>('PUZZLE_GENERATOR', { factory: () => generatePuzzle });

@Component({
  selector: 'app-puzzle-load',
  imports: [
    SudokuBoardComponent,
    SudokuControlsComponent,
    ResetControlComponent,
    PlayControlComponent,
    ScanControlComponent,
    GenerateControlComponent,
    PhotoReviewComponent,
  ],
  templateUrl: './puzzle-new.html',
  styleUrl: './puzzle-new.scss',
})
export class PuzzleNewComponent {
  puzzle: SudokuPuzzle;
  scanning = false;
  message: string | null = null;
  /** The puzzle's difficulty rating, rated live from the clue set: the tier of
   *  the hardest technique the technique-set solver needs, or `'Beyond
   *  Expert'` for a uniquely-solvable puzzle the technique set cannot finish.
   *  `null` — nothing shown — unless the board is a valid puzzle with work to
   *  rate. Recomputed on every placed-value edit, scan, and reset; stored on
   *  the puzzle when Play is pressed. */
  tier: BoardTier | null = null;
  /** The row's note: why the board is not (yet) a valid puzzle and what to do
   *  about it. `null` when the row has nothing to say: a conflicting board
   *  (the cells are marked live on the board itself), or a valid puzzle (the
   *  chip speaks alone — `'Beyond Expert'` is explained in the strategies
   *  guide). `problem` marks the notes that describe a defective board (more
   *  than one solution, no solution) rather than work-in-progress ones. */
  note: { text: string; problem: boolean } | null = null;
  /** The picked photo waiting in the review overlay, if any. */
  reviewFile: File | null = null;
  /** The Generate control's difficulty modal: when open, a small dialog asks
   *  which tier to generate (the wand is unreachable behind its backdrop, so
   *  it only ever opens — ✕, Escape, or a backdrop tap close it). The
   *  difficulty row underneath keeps showing the rating or the validity note;
   *  the modal floats above and never fights the row for width. */
  generateModalOpen = false;
  /** True while a puzzle is being generated: the busy overlay covers the
   *  board (the generation blocks the main thread — see `generate`). */
  generating = false;
  /** The board's keypad mode — BOARD mode (a key arms an action and the next
   *  cell tap performs it) vs CELL mode (a tap only selects; the keys act on
   *  the selected cell). Seeded from the settings menu's Default input mode at
   *  construction (a fresh session starts from the persisted preference) and
   *  switched per-session by the keypad's own Board/Cell toggle (the two-way
   *  `[(boardMode)]` binding); the in-session switch never writes back — a
   *  session's choice is not a preference change (the settings menu owns the
   *  default). */
  boardMode = false;
  /** The tiers the picker offers — the guide's own scale order, with 'Beyond
   *  Expert' last (served from the curated pattern library, not dug). */
  readonly generatableTiers = GENERATABLE_TIERS;

  // the scan resolves on a promise chain that is not tracked by the zone (the
  // lazy `import()` of the recognizer is not zone-patched), so the busy overlay
  // and the summary are pushed to change detection by hand.
  private readonly cdr = inject(ChangeDetectorRef);

  // the generator function, behind a token so the specs can stub the dig loop
  // (see PUZZLE_GENERATOR); defaults to the pure `generatePuzzle`
  private readonly generator = inject(PUZZLE_GENERATOR);

  @ViewChild('photo') private readonly photoInput!: ElementRef<HTMLInputElement>;

  constructor(
    private readonly dataProvider: SudokuDataProvider,
    private readonly builder: SudokuBuilder,
    private readonly scanner: SudokuScanner,
    private readonly utils: SudokuUtils,
    private readonly settings: AppSettings,
    private readonly router: Router,
  ) {
    this.puzzle = this.builder.getNewPuzzle();
    this.boardMode = this.settings.settings().boardMode;
    this.updateAssessment();
  }

  /** Whether the board highlights every cell holding the selected value: the
   *  settings menu's Highlight numbers toggle. A template binding, so the
   *  settings signal write re-renders it without any manual marking. */
  protected get highlightNumbers(): boolean {
    return this.settings.settings().highlightNumbers;
  }

  protected clearPuzzle() {
    this.puzzle = this.builder.getNewPuzzle();
    this.updateAssessment();
  }

  /** Opens the difficulty modal. Neither a scan nor a generation in flight may
   *  open it — the board belongs to the busy state until it settles. */
  protected openGenerateModal() {
    if (this.scanning || this.generating) return;
    this.generateModalOpen = true;
  }

  /** Closes the difficulty modal without generating (✕, Escape, or a backdrop
   *  tap). `generate()` closes it itself before the busy overlay paints. */
  protected closeGenerateModal() {
    this.generateModalOpen = false;
  }

  @HostListener('document:keydown.escape')
  protected escapePressed() {
    if (this.generateModalOpen) {
      this.closeGenerateModal();
    }
  }

  /** Generates a unique puzzle for `tier` and replaces the board with it as
   *  readonly givens — the same landing a scan's clues get, and the same
   *  downstream: the assessment re-runs on the new board (the puzzle is unique
   *  by construction, so the tier chip speaks and Play saves it with its
   *  rating). When the generator could not reach the exact tier within its
   *  attempt budget, the closest puzzle still lands on the board and the toast
   *  says what happened. The 'Beyond Expert' tier is the exception to digging:
   *  it is served from a curated library of published hard grids, reshuffled
   *  and verified before it lands (see the generator).
   *
   * The busy overlay paints **before** the generation starts: digging runs
   * the solution counter up to ~120 times on the main thread, and a run that
   * finishes between two paints would never show its spinner — the same trap
   * the scan hits, and the same fix (gotcha 9). `markForCheck` in the finally
   * is required for the same zoneless reason as in `reviewed`.
   */
  protected async generate(tier: BoardTier) {
    if (this.scanning || this.generating) return;
    this.generateModalOpen = false;
    this.generating = true;
    this.message = null;
    this.tier = null; // the board is about to be replaced: blank the row
    this.note = null;
    this.cdr.detectChanges();
    await nextPaint();
    try {
      const result = this.generator({ tier });
      if (result === null) {
        this.message = 'Could not generate a puzzle — please try again.';
      } else {
        this.puzzle = this.buildGeneratedPuzzle(result.grid);
        if (!result.exact) {
          this.message = `No exact ${tier} puzzle found — the closest was ${result.tier}.`;
        }
      }
    } finally {
      this.generating = false;
      // assess whichever board is now on screen: the generated puzzle rates
      // (unique by construction), or the untouched board keeps its row
      this.updateAssessment();
      this.cdr.markForCheck();
    }
  }

  /** A fresh grid whose generated clues are readonly givens. No flags: the
   *  generator proves uniqueness, so there is nothing for the user to check. */
  private buildGeneratedPuzzle(grid: number[][]): SudokuPuzzle {
    const puzzle = this.builder.getNewPuzzle();
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        const digit = grid[row][col];
        if (digit > 0) {
          puzzle[row][col] = this.builder.getNewCell(String(digit) as CellValue);
        }
      }
    }
    return puzzle;
  }

  /** Re-assesses the board after a change: validity first (conflicts, the
   *  17-clue minimum, the solution count), then the difficulty rating — a tier
   *  for a uniquely-solvable board the technique set can finish, `'Beyond
   *  Expert'` for one it cannot (`assessPuzzle`), nothing for an already-solved
   *  board. Both feed the row above the board: the chip when there is a rating,
   *  the note when the board is not (yet) a valid puzzle or is rated Beyond
   *  Expert. Cheap enough to run on every placed-value edit — the bounded
   *  solution count (it stops at two) and the technique solver (~21ms worst
   *  case, typically well under 1ms) are the same cost class — so no debounce
   *  or button is needed. */
  protected updateAssessment() {
    const assessment = assessPuzzle(this.puzzle);
    this.tier = assessment.tier;
    this.note = this.noteFor(assessment);
  }

  /** The row's note for the assessment — the reason a board is not (yet) a
   *  valid puzzle — or `null` when the row has nothing to say (see {@link
   *  note}). Shared with `play()`, so the toast that blocks a press says
   *  exactly what the row already shows. */
  private noteFor(assessment: PuzzleAssessment): { text: string; problem: boolean } | null {
    switch (assessment.status) {
      case 'conflicting':
        // the board marks the cells live; the row stays out of the way
        return null;
      case 'too-few':
        return {
          text: `A valid puzzle needs at least ${MIN_CLUES} clues — ${assessment.clues} placed.`,
          problem: false,
        };
      case 'ambiguous':
        return {
          text: 'More than one solution — the clues do not pin the puzzle down.',
          problem: true,
        };
      case 'no-solution':
        return { text: 'No solution exists for these clues.', problem: true };
      case 'unique':
        return null; // the chip speaks alone (Beyond Expert is explained in the guide)
    }
  }

  /** Saves and moves to the solve view — but only for a valid puzzle: a board
   *  that conflicts, has too few clues, more than one solution, or no solution
   *  at all blocks the way, with the row's note as the message (the conflicting
   *  case keeps its own, pointing at the highlighted cells). A valid puzzle is
   *  never blocked by its rating: `'Beyond Expert'` is a verdict about the
   *  technique set, not a defect — it saves like any other tier. The board
   *  already marks conflicts live (`validate` is on for this view), so the
   *  toast is the explanation, not the first notice.
   *
   *  Before saving, the puzzle's unique solution is derived (the assessment
   *  just proved it exists) and stamped onto every cell as its `solution` —
   *  the correct value the solve view's wrong-entry marking compares entries
   *  against, so the check never needs the solver mid-game. A board whose
   *  solution cannot be derived (it should not happen behind the gate) saves
   *  without stamps; the solve view tries lazily when it needs them. */
  protected play() {
    const assessment = assessPuzzle(this.puzzle);
    if (assessment.status === 'conflicting') {
      this.message = `${assessment.conflicts} conflicting clue(s) — resolve the highlighted cells to play.`;
      return;
    }
    if (assessment.status !== 'unique') {
      // the row already shows this note; the toast repeats it verbatim
      this.message = this.noteFor(assessment)?.text ?? null;
      return;
    }
    const solution = findUniqueSolution(this.puzzle);
    if (solution) {
      this.utils.stampSolution(this.puzzle, solution);
    }
    this.dataProvider.savePuzzle(this.puzzle, assessment.tier ?? undefined);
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
    this.tier = null; // the board is about to be replaced: blank the row
    this.note = null;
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
      // assess whichever board is now on screen: the scan's clues on success,
      // the untouched board on failure (its previous tier comes back)
      this.updateAssessment();
      this.cdr.markForCheck();
    }
  }

  /**
   * A fresh grid whose recognized clues are readonly givens, with `needsCheck`
   * on the reads the recognizer was not sure of, and the check-mode
   * suggestions (`checkCandidates`) behind them. Two tiers: a clue that
   * passed the recognizer's gates but matched weakly (score under
   * UNCERTAIN_SCORE, or a margin under UNCERTAIN_MARGIN over the runner-up
   * digit) is prefilled with the guess and flagged; a cell with ink but no
   * confident match (the `unrecognized` count) is left empty and flagged. The
   * user confirms or corrects the flagged cells — selecting one turns the
   * keypad into its check surface, and an explicit answer there (or a typed
   * digit) clears the flag.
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
