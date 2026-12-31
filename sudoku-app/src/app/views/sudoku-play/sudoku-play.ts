import { Component, ChangeDetectorRef, HostListener, OnDestroy, OnInit, effect } from '@angular/core';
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
import { assessHints, HintAssessment, HintOption } from '../../core/services/sudoku-hints';
import { AppSettings } from '../../core/services/app-settings';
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
   *  technique that can fire (step mode), the chain of techniques to the next
   *  placement (chain mode), or the message for a board that has nothing to
   *  hint (solved, conflicting, or stuck for the technique set). `null` — the
   *  card is closed. Recomputed on every press (never cached: the board may
   *  have changed) and cleared by ✕, Escape, a touch of the board, a board
   *  edit, or a reset. */
  hint: HintAssessment | null = null;
  /** The technique the board is visualizing — in step mode, the first entry of
   *  `hint.options` (registry order, the technique the driver would apply next)
   *  unless the player picked another from the alternatives strip; in chain
   *  mode, the selected line of `hint.chain` (the payoff — the placement the
   *  chain leads to — unless the player tapped another). The board draws the
   *  whole chain at once (`hintChain`), this line at full strength and the
   *  others dimmed (`hintSelected`). */
  activeOption: HintOption | null = null;
  /** Whether the card is expanded — showing the technique's description and
   *  (step mode) the alternatives strip. Starts collapsed: the head (name,
   *  tier chip) and the step's conclusion are all the player needs to act on,
   *  and the board's visualization stays visible beneath the compact card. A
   *  fresh assessment always starts collapsed. The chain card expands the same
   *  way — its chevron reveals the selected line's technique description (no
   *  alternatives strip: the chain's own lines are the alternatives). */
  hintExpanded = false;
  faChevronUp = faChevronUp;
  faChevronDown = faChevronDown;
  /** The notes setting as of the last effect run — the card closes only on a
   *  transition (the player toggled notes mid-game), never on a mount that
   *  was born into the new setting. */
  private notesActiveBefore: boolean;
  constructor(
    private readonly dataProvider: SudokuDataProvider,
    private readonly utils: SudokuUtils,
    private readonly router: Router,
    private readonly settings: AppSettings,
    private readonly cdr: ChangeDetectorRef,
  ) {
    this.puzzle = this.dataProvider.getPuzzle() ?? [];
    this.tier = this.dataProvider.getTier();
    this.notesActiveBefore = this.settings.notesActive;
    // Toggling notes mid-game closes the card: its shape follows the notes
    // setting (off = the chain, on = the single step), so a card computed
    // under the old setting is stale the moment the switch flips — close it,
    // and the hint button computes a fresh one under the new setting.
    //
    // The re-render is NOT automatic here (unlike the board's settings
    // effect): this view's template never reads the setting, so the settings
    // write marks the view for EFFECTS ONLY — Angular runs the dirty effect
    // in a traversal pass that does not re-run the template (the view's
    // reactive consumer is the template, and it depends on nothing the write
    // changed). The effect's write to `hint` is a plain field assignment, so
    // nothing dirties the view again and the card would sit on screen until
    // the next interaction. `markForCheck()` after the dismiss supplies the
    // missing dirty mark — the same-tick re-loop (gotcha 9's idiom) then
    // re-runs the template and the card disappears with the toggle.
    effect(() => {
      const notes = this.settings.notesActive;
      const was = this.notesActiveBefore;
      this.notesActiveBefore = notes;
      if (notes !== was && this.hint !== null) {
        this.dismissHint();
        this.cdr.markForCheck();
      }
    });
  }

  @HostListener('window:beforeunload')
  saveGame() {
    this.dataProvider.savePuzzle(this.puzzle, this.tier);
  }

  resetGame() {
    this.utils.resetGame(this.puzzle);
    // the cells mutated in place — hand the board a new array reference so its
    // wholesale-replacement machinery re-runs: a reset blanks every candidate
    // grid (a fresh page), and the board revalidates and rebuilds its hint
    // overlay over the fresh board
    this.puzzle = [...this.puzzle];
    this.dismissHint();
  }

  newGame() {
    this.router.navigate(['new']);
  }

  /** The hint button: opens the card with a fresh assessment, or closes it when
   *  it is already open (a toggle). The assessment runs the solver over the
   *  current board — completion first, then validity, then the hint for the
   *  player's notes setting: with notes OFF the page is closed, so the card
   *  carries the reasoning the pencil would otherwise do — the chain of
   *  techniques to the next placement (`'chain'`), the shortest the saved tier
   *  allows; with notes ON, the next single step (`'step'`, today's card). */
  protected showHint() {
    if (this.hint !== null) {
      this.dismissHint();
      return;
    }
    const mode = this.settings.notesActive ? 'step' : 'chain';
    this.hint = assessHints(this.puzzle, mode, this.tier);
    // the chain card opens on the payoff — the placement the chain leads to —
    // or, when the chain leads to no digit, on its first line (the story reads
    // top-down); the step card opens on the first firing technique (registry
    // order)
    this.activeOption = this.hint.chain
      ? this.hint.chainEnd === 'placement'
        ? this.hint.chain[this.hint.chain.length - 1]
        : this.hint.chain[0]
      : (this.hint.options?.[0] ?? null);
    this.hintExpanded = false;
  }

  /** The player picked another technique: in step mode, one from the
   *  alternatives strip; in chain mode, another line of the chain. The body
   *  stays as it is — picking another technique while browsing keeps the strip
   *  on screen (and the chain's other lines are always on screen anyway); when
   *  the body is open it swaps to the new technique's description. A chain
   *  line tap only selects — it never opens the body (the chevron does). */
  protected chooseHint(option: HintOption) {
    this.activeOption = option;
  }

  /** Expands or collapses the card's reading material: the technique's
   *  description and (step mode) the alternatives strip. The head and the
   *  conclusion are always visible — this only controls the body. A no-op on
   *  the message card (solved / conflicting / stuck): there is no technique to
   *  expand. Both card shapes expand through it — the chain card's chevron
   *  reveals the selected line's description, its list staying on screen. */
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

  /** The chain's lines (chain mode only) — the card's numbered list. A getter
   *  so the template never has to narrow `hint.chain` (empty = not a chain
   *  card; the `@if (hint.chain)` guard decides which card renders). */
  protected get chain(): HintOption[] {
    return this.hint?.chain ?? [];
  }

  /** The chain's technique steps in board order (chain mode only) — what the
   *  board draws as the whole-chain visualization: every step at once, the
   *  selected one (`selectedChainIndex`) at full strength and the rest dimmed.
   *  The card's list renders the `HintOption`s (name, conclusion); the board
   *  needs the `TechniqueStep`s behind them. */
  protected get chainSteps(): TechniqueStep[] {
    return this.chain.map((option) => option.step);
  }

  /** Which chain line the board draws at full strength — the selected option's
   *  position in `hint.chain` (the board fades every other step back). -1 when
   *  no line is selected (the board clamps to the first); the step card never
   *  reads it (its `hintChain` binding is empty). */
  protected get selectedChainIndex(): number {
    const lines = this.hint?.chain;
    return lines !== undefined && this.activeOption !== null ? lines.indexOf(this.activeOption) : -1;
  }

  /** The chain card's head text: the placement payoff's promise ("Next digit")
   *  when the chain ends at a placement, the honest "Deduction chain" when it
   *  leads to no digit and the card carries the explanatory message instead. */
  protected get chainHead(): string {
    return this.hint?.chainEnd === 'placement' ? 'Next digit' : 'Deduction chain';
  }

  /** Whether the chain line at `index` is the payoff — the placement the
   *  chain leads to (always the last line). A chain that leads to no digit
   *  (`chainEnd` not `'placement'`) highlights nothing: there is no payoff. */
  protected isChainPayoff(index: number): boolean {
    const lines = this.hint?.chain;
    return (
      lines !== undefined &&
      this.hint?.chainEnd === 'placement' &&
      index === lines.length - 1
    );
  }
}
