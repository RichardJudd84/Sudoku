import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { SudokuBoardComponent } from '../../sudoku/sudoku-board-component/sudoku-board-component';
import { SudokuControlsComponent } from '../../sudoku/sudoku-contols-component/sudoku-controls-component';
import { SudokuDataProvider } from '../../core/services/sudoku-data-provider';
import { SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { BoardTier } from '../../sudoku/models/strategy';
import { SudokuUtils } from '../../core/services/sudoku-utils';
import { ResetControlComponent } from '../../sudoku/sudoku-contols-component/controls/reset-control';
import { NewControlComponent } from '../../sudoku/sudoku-contols-component/controls/new-control';
import { HintControlComponent } from '../../sudoku/sudoku-contols-component/controls/hint-control';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faChevronDown, faChevronUp } from '@fortawesome/free-solid-svg-icons';
import { Router } from '@angular/router';
import { SaveOnNav } from '../../core/guards/save-on-nav-guard';
import {
  assessHints,
  conclusionFor,
  HintAssessment,
  HintOption,
} from '../../core/services/sudoku-hints';
import { TechniqueStep } from '../../sudoku/domain/solver/board';

@Component({
  selector: 'app-sudoku-play',
  imports: [
    SudokuBoardComponent,
    SudokuControlsComponent,
    ResetControlComponent,
    NewControlComponent,
    HintControlComponent,
    FontAwesomeModule,
  ],
  templateUrl: './sudoku-play.html',
  styleUrl: './sudoku-play.scss',
})
export class SudokuPlayComponent implements SaveOnNav {
  puzzle: SudokuPuzzle = [];
  /** The saved puzzle's difficulty rating, if it has one — rated when the
   *  puzzle was created in the new-puzzle view, not here (the solve view stays
   *  paper-like and never runs the solver over the work-in-progress board). Read
   *  once on load and passed back on every save so it survives autosaves. */
  tier: BoardTier | undefined;
  /** The hint card's content: what the hint button last assessed — the next
   *  techniques that can fire (with the player's chosen one active), or the
   *  message for a board that has nothing to hint (solved, conflicting, or
   *  stuck for the technique set). `null` — the card is closed. Recomputed on
   *  every press (never cached: the board may have changed) and cleared by ✕,
   *  Escape, a touch of the board, a board edit, or a reset. */
  hint: HintAssessment | null = null;
  /** The firing technique the card is visualizing — the first entry of
   *  `hint.options` (registry order, the technique the driver would apply next)
   *  unless the player picked another from the alternatives strip. */
  activeOption: HintOption | null = null;
  /** Whether the card is expanded — showing the technique's description and
   *  the alternatives strip. Starts collapsed: the head (name, tier chip) and
   *  the step's conclusion are all the player needs to act on, and the board's
   *  visualization stays visible beneath the compact card. A fresh assessment
   *  always starts collapsed. */
  hintExpanded = false;
  faChevronUp = faChevronUp;
  faChevronDown = faChevronDown;
  constructor(
    private readonly dataProvider: SudokuDataProvider,
    private readonly utils: SudokuUtils,
    private readonly router: Router,
  ) {
    this.puzzle = this.dataProvider.getPuzzle() ?? [];
    this.tier = this.dataProvider.getTier();
  }

  @HostListener('window:beforeunload')
  saveGame() {
    this.dataProvider.savePuzzle(this.puzzle, this.tier);
  }

  resetGame() {
    this.utils.resetGame(this.puzzle);
    // the cells mutated in place — hand the board a new array reference so its
    // wholesale-replacement pass re-runs: a reset restores every candidate to
    // alive, so the givens must be re-eliminated from their units
    this.puzzle = [...this.puzzle];
    this.dismissHint();
  }

  newGame() {
    this.router.navigate(['new']);
  }

  /** The hint button: opens the card with a fresh assessment, or closes it when
   *  it is already open (a toggle). The assessment runs the solver over the
   *  current board — completion first, then validity, then every technique that
   *  can fire (see `assessHints`). */
  protected showHint() {
    if (this.hint !== null) {
      this.dismissHint();
      return;
    }
    this.hint = assessHints(this.puzzle);
    this.activeOption = this.hint.options?.[0] ?? null;
    this.hintExpanded = false;
  }

  /** The player picked another firing technique from the alternatives strip.
   *  The body stays as it is — picking another technique while browsing the
   *  strip keeps the strip on screen. */
  protected chooseHint(option: HintOption) {
    this.activeOption = option;
  }

  /** Expands or collapses the card's reading material: the technique's
   *  description and the alternatives strip. The head and the conclusion are
   *  always visible — this only controls the body. A no-op on the message
   *  card (solved / conflicting / stuck): there is no technique to expand. */
  protected toggleHintBody() {
    if (this.activeOption === null) {
      return;
    }
    this.hintExpanded = !this.hintExpanded;
  }

  /** Closes the hint card (✕, Escape, the toggle, a touch of the board, or a
   *  board edit). */
  protected dismissHint() {
    this.hint = null;
    this.activeOption = null;
  }

  @HostListener('document:keydown.escape')
  protected escapePressed() {
    if (this.hint !== null) {
      this.dismissHint();
    }
  }

  /** A placed-value edit (tap, key) invalidates the hint: the techniques that
   *  could fire have changed, so the card closes instead of showing a stale
   *  visualization. Pencil-mark toggles emit nothing here — but the tap that
   *  toggles them has already closed the card through the board's `clicked`
   *  (any touch of the puzzle dismisses it, editing or not). */
  protected onBoardEdited() {
    this.dismissHint();
  }

  /** The step's conclusion in one plain-language line (see `conclusionFor`). */
  protected conclusion(step: TechniqueStep): string {
    return conclusionFor(step);
  }
}
