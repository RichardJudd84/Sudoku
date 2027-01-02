import { ChangeDetectorRef, Component, ElementRef, HostListener } from '@angular/core';
import { SudokuBoardComponent } from '../../sudoku/sudoku-board-component/sudoku-board-component';
import { SudokuControlsComponent } from '../../sudoku/sudoku-contols-component/sudoku-controls-component';
import { SudokuDataProvider } from '../../core/services/sudoku-data-provider';
import { SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { BoardTier } from '../../sudoku/models/strategy';
import { SudokuUtils } from '../../core/services/sudoku-utils';
import { ResetControlComponent } from '../../sudoku/sudoku-contols-component/controls/reset-control';
import { NewControlComponent } from '../../sudoku/sudoku-contols-component/controls/new-control';
import { HintControlComponent } from '../../sudoku/sudoku-contols-component/controls/hint-control';
import { FireworksComponent } from './fireworks/fireworks';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faChevronDown, faChevronUp } from '@fortawesome/free-solid-svg-icons';
import { Router } from '@angular/router';
import { SaveOnNav } from '../../core/guards/save-on-nav-guard';
import { assessHints, HintAssessment, HintOption } from '../../core/services/sudoku-hints';
import { assessCompletion, CompletionAssessment } from '../../core/services/sudoku-completion';
import { findUniqueSolution } from '../../sudoku/domain/solver/solutions';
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
    FireworksComponent,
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
  /** The hint card's content: what the hint button last assessed — the chain
   *  of techniques to the next placement, or the message for a board that has
   *  nothing to hint (solved, wrong entries, or stuck for the technique set).
   *  `null` — the card is closed. Recomputed on every press
   *  (never cached: the board may have changed) and cleared by ✕, Escape, a
   *  touch of the board, a board edit, or a reset. */
  hint: HintAssessment | null = null;
  /** The technique the board is visualizing — the selected chip of
   *  `hint.chain`: the payoff (the placement the chain leads to) unless the
   *  player tapped another, or the first chip when the chain leads to no digit.
   *  The board draws the whole chain at once (`hintChain`), this chip at full
   *  strength and the others dimmed (`hintSelected`). */
  activeOption: HintOption | null = null;
  /** Whether the card is expanded — showing the selected chip's details (name,
   *  tier, conclusion) and its technique description. Starts collapsed: the
   *  head (the chain's promise) and the chip strip are all the player needs to
   *  act on, and the board's visualization stays visible beneath the compact
   *  card. A fresh assessment always starts collapsed. The chain's own chips
   *  are the alternatives — the chevron reveals the selected chip's reading
   *  material, no more. */
  hintExpanded = false;
  /** The board's completion assessment — the solve view's automatic
   *  celebration. `null` while the board is unfinished (nothing to show); set
   *  the moment the last value lands: the celebration (`solved` — the board
   *  plays its wave, the pill reads the win) or the honest note (`invalid` —
   *  "so close", message only, no wrong-cell highlighting). Recomputed on every
   *  placed-value edit and cleared by a reset or the pill's ✕, so clearing and
   *  refilling the last cell replays the wave. The settings menu's
   *  `celebrateCompletion` toggle (on by default) gates the whole check: off,
   *  the field never leaves `null` through edits — the die-hard way, checking
   *  one's own solutions. */
  completion: CompletionAssessment | null = null;
  /** The board's keypad mode — BOARD mode (a key arms an action and the next
   *  cell tap performs it) vs CELL mode (a tap only selects; the keys act on
   *  the selected cell). Seeded from the settings menu's Default input mode at
   *  construction (a fresh session starts from the persisted preference) and
   *  switched per-session by the keypad's own Board/Cell toggle (the
   *  two-way `[(boardMode)]` binding); the in-session switch never writes back
   *  — a session's choice is not a preference change (the settings menu owns
   *  the default). */
  boardMode = false;
  faChevronUp = faChevronUp;
  faChevronDown = faChevronDown;

  constructor(
    private readonly dataProvider: SudokuDataProvider,
    private readonly utils: SudokuUtils,
    private readonly settings: AppSettings,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef,
    private readonly elementRef: ElementRef<HTMLElement>,
  ) {
    this.puzzle = this.dataProvider.getPuzzle() ?? [];
    this.tier = this.dataProvider.getTier();
    this.boardMode = this.settings.settings().boardMode;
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
    // a reset clears the board — the completion verdict goes with it (the
    // wholesale replacement does not fire the board's `edited`, so nothing
    // re-assesses for us)
    this.completion = null;
  }

  newGame() {
    this.router.navigate(['new']);
  }

  /** The hint button: opens the card with a fresh assessment, or closes it when
   *  it is already open (a toggle). */
  protected showHint() {
    if (this.hint !== null) {
      this.dismissHint();
      return;
    }
    this.assessHint();
  }

  /** The card's content, computed fresh over the current board: completion
   *  first, then validity (every entry checked against the stored solution;
   *  conflicts are wrong entries, the solution being conflict-free), then the
   *  chain of techniques to the next placement — the shortest the saved tier
   *  allows (a hint never teaches above the puzzle's band), the driver-faithful
   *  trace when there is no tier or the bounded search finds nothing. The card
   *  opens on the payoff — the placement the chain leads to — or, when the
   *  chain leads to no digit, on its first chip (the story reads top-down).
   *  Runs the solver, so it is never cached: the board may have changed since
   *  the last assessment. */
  private assessHint() {
    // the gate compares entries against the stored solution — derive it for
    // saves that predate the field before assessing (idempotent, cheap)
    this.ensureSolutions();
    this.hint = assessHints(this.puzzle, this.tier);
    // the card opens on the payoff — the placement the chain leads to — or,
    // when the chain leads to no digit, on its first chip (the story reads
    // top-down)
    this.activeOption = this.hint.chain
      ? this.hint.chainEnd === 'placement'
        ? this.hint.chain[this.hint.chain.length - 1]
        : this.hint.chain[0]
      : null;
    this.hintExpanded = false;
    // render the card now, then bring the selected chip into view: the strip
    // scrolls horizontally, and the payoff — the LAST chip, the default
    // selection — can start off-screen on a chain wide enough to overflow.
    this.cdr.detectChanges();
    this.scrollSelectedChipIntoView();
  }

  /** Scrolls the selected chip into view inside the strip's horizontal scroll:
   *  the card opens on the payoff (the last chip), and a chain wide enough to
   *  overflow starts it off-screen. `block: 'nearest'` keeps the page itself
   *  still — the chip is vertically visible the moment the card renders — and
   *  `inline: 'nearest'` moves the strip the least it can. A no-op when the
   *  chip is already fully visible (a short chain) or when there is no chip
   *  (the message card). jsdom has no `scrollIntoView` — the optional call
   *  keeps the specs honest without a polyfill. */
  private scrollSelectedChipIntoView() {
    const chip = this.elementRef.nativeElement.querySelector<HTMLElement>('.hint__chip.selected');
    chip?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  /** The player picked another chip of the chain. The body stays as it is —
   *  the chain's other chips are always on screen anyway; when the body is
   *  open it swaps to the new technique's details and description. A chip tap
   *  only selects — it never opens the body (the chevron does). */
  protected chooseHint(option: HintOption) {
    this.activeOption = option;
  }

  /** Expands or collapses the card's reading material: the selected chip's
   *  details (name, tier, conclusion) and its technique description. The head
   *  and the chip strip are always visible — this only controls the body. A
   *  no-op on the message card (solved / wrong entries / stuck): there is no
   *  technique to expand. */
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
   *  (any touch of the puzzle dismisses it, editing or not). The same edit is
   *  the completion check's trigger: the last digit landing is what the
   *  celebration reacts to. */
  protected onBoardEdited() {
    this.dismissHint();
    this.checkCompletion();
  }

  /** The hint keypad's suggested digit just placed its value on the hinted
   *  cell (the board's `hintPlaced`): the walkthrough ADVANCES instead of
   *  closing — the card re-assesses the board it just changed and shows the
   *  NEXT chain, so the player can step through the solve digit by digit,
   *  closing the card whenever they like (✕, Escape, the hint button, a touch
   *  of the board). The completion check rides the placement (the board's
   *  `edited` does not fire — this event carries it): the last digit landing
   *  is what the celebration reacts to, and a completed board hands the stage
   *  to the verdict — the wave, the fireworks, the "Well done!" pill — with
   *  the card coming down with it. */
  protected onHintPlaced() {
    if (this.hint === null) {
      return;
    }
    this.checkCompletion();
    if (this.completion !== null) {
      // the board just completed — the verdict takes over, the walkthrough ends
      this.dismissHint();
      return;
    }
    this.assessHint();
  }

  /** Re-assesses the board for completion after every placed-value edit — the
   *  last digit landing is what triggers the celebration (or the "so close"
   *  note), and clearing a cell re-opens the verdict so the wave can replay.
   *  The settings menu's toggle gates the whole check: off — the die-hard
   *  way — the view never watches the board for completion (a verdict from
   *  before the toggle went off goes with it), and the player checks their
   *  own solutions. The wrong-entry verdict compares against the stamped
   *  solution, so it is derived lazily for saves that predate the field — the
   *  same reference the wrong-entry marking uses — but only once the board is
   *  full: an unfinished board has no completion verdict to render, and the
   *  derivation is a search worth running only when it could change the
   *  answer. */
  private checkCompletion() {
    if (!this.settings.settings().celebrateCompletion) {
      this.completion = null;
      return;
    }
    if (this.puzzle.every((row) => row.every((cell) => cell.value))) {
      this.ensureSolutions();
    }
    this.completion = assessCompletion(this.puzzle);
  }

  /** Closes the completion pill (its ✕). The board's verdict is derived state —
   *  the next placed-value edit re-assesses it — so dismissing only clears what
   *  is on screen: the wave (if any) has already played, and the solved board
   *  stays solved. */
  protected dismissCompletion() {
    this.completion = null;
  }

  /** Whether the board plays its celebration wave — the completion assessment
   *  says `solved`. A template binding: the wave runs once per activation, and
   *  clearing the last cell (verdict back to `null`) re-arms it for a replay.
   *  The fireworks ride the same binding — one mount per activation, and the
   *  sky comes down with the verdict (a ✕, a reset, or any edit that empties
   *  the board). */
  protected get celebrating(): boolean {
    return this.completion?.status === 'solved';
  }

  /** Whether the board marks wrong entries: the settings menu's toggle, or an
   *  open hint card regardless (the hint validates the board before it
   *  teaches — wrong entries highlighted while it is up, and the marking
   *  follows the setting alone once it closes). A template binding, so the
   *  settings signal write re-renders it without any manual marking; the
   *  getter's side effect is idempotent and cheap (see {@link
   *  ensureSolutions}), and it runs before the board's `markWrong` input is
   *  set in the same change-detection pass — the board's revalidation sees
   *  the stamped solutions. */
  protected get markWrong(): boolean {
    if (this.settings.settings().markWrongEntries || this.hint !== null) {
      this.ensureSolutions();
      return true;
    }
    return false;
  }

  /** Whether the board highlights every cell holding the selected value: the
   *  settings menu's Highlight numbers toggle. A template binding, so the
   *  settings signal write re-renders it without any manual marking — the
   *  same contract as {@link markWrong}. */
  protected get highlightNumbers(): boolean {
    return this.settings.settings().highlightNumbers;
  }

  /** Derives the puzzle's solution for saves that predate the `solution`
   *  field: the new-puzzle view stamps every cell when it saves a validated
   *  puzzle, but a save from before the field existed carries none — and the
   *  wrong-entry marking (and the hint's wrong-entry gate) needs them. One
   *  bounded search (the same counter the validity gate runs, stopping at two
   *  solutions); a board whose solution cannot be derived — it should not
   *  happen behind the Play gate — stays unstamped, and nothing is ever
   *  marked wrong against a solution that does not exist. In place: the next
   *  autosave persists the stamps. */
  private ensureSolutions() {
    if (this.puzzle.length === 0 || this.puzzle.some((row) => row.some((cell) => !cell.solution))) {
      const solution = findUniqueSolution(this.puzzle);
      if (solution) {
        this.utils.stampSolution(this.puzzle, solution);
      }
    }
  }

  /** The chain's chips — the card's strip. A getter so the template never has
   *  to narrow `hint.chain` (empty = not a chain card; the `@if (hint.chain)`
   *  guard decides which card renders). */
  protected get chain(): HintOption[] {
    return this.hint?.chain ?? [];
  }

  /** The chain's technique steps in board order — what the board draws as the
   *  whole-chain visualization: every step at once, the selected one
   *  (`selectedChainIndex`) at full strength and the rest dimmed. The card's
   *  chips render the `HintOption`s (name, conclusion); the board needs the
   *  `TechniqueStep`s behind them. */
  protected get chainSteps(): TechniqueStep[] {
    return this.chain.map((option) => option.step);
  }

  /** Which chip the board draws at full strength — the selected option's
   *  position in `hint.chain` (the board fades every other step back). -1 when
   *  no chip is selected (the board clamps to the first); the message card
   *  never reads it (its `hintChain` binding is empty). */
  protected get selectedChainIndex(): number {
    const lines = this.hint?.chain;
    return lines !== undefined && this.activeOption !== null
      ? lines.indexOf(this.activeOption)
      : -1;
  }

  /** The chain card's head text: the chain's promise — the payoff's conclusion
   *  ("Place 6 at r7c8") when the chain ends at a placement, replacing a static
   *  label with what the player actually gains — or the honest "Deduction
   *  chain" when it leads to no digit and the card carries the explanatory
   *  message instead. */
  protected get chainHead(): string {
    const lines = this.hint?.chain;
    if (this.hint?.chainEnd === 'placement' && lines !== undefined && lines.length > 0) {
      return lines[lines.length - 1].conclusion;
    }
    return 'Deduction chain';
  }

  /** Whether the chip at `index` is the payoff — the placement the chain leads
   *  to (always the last chip). A chain that leads to no digit (`chainEnd` not
   *  `'placement'`) highlights nothing: there is no payoff. */
  protected isChainPayoff(index: number): boolean {
    const lines = this.hint?.chain;
    return lines !== undefined && this.hint?.chainEnd === 'placement' && index === lines.length - 1;
  }
}
