import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { SudokuCellComponent } from './sudoku-cell-component/sudoku-cell-component';
import { CellValue, ISudokuCell, InputMode, SudokuPuzzle } from '../models/sudoku-models';
import { cellValues } from '../models/sudoku-constants';
import { faPenToSquare } from '@fortawesome/free-regular-svg-icons';
import {
  faCrosshairs,
  faEraser,
  faPencil,
  faTableCellsLarge,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { SudokuValidator } from '../../core/services/sudoku-validator';
import { CellConflicts, isWrongEntry } from '../domain/validation';
import { clearAllMarks } from '../domain/notes';
import { TechniqueStep } from '../domain/solver/board';

/** A cell's centre in overlay grid units (the overlay's viewBox is 9×9, so one
 *  unit is one cell and cell `index` centres at `(col + 0.5, row + 0.5)`). */
const centreOf = (index: number): { x: number; y: number } => ({
  x: (index % 9) + 0.5,
  y: Math.floor(index / 9) + 0.5,
});

/** How far short of the ruled-out cell's centre the reasoning arrow's tip
 *  stops, in grid units — the arrowhead floats just above the cell's cross
 *  instead of touching it. ⅛ of a cell: a few pixels on a phone, and exact
 *  in binary floating point. */
const ARROW_TIP_SETBACK = 0.125;

/** How far the ruled-out cell's cross stays inside the cell's corners, in
 *  grid units — its ends never touch the unit's shaded edge (which sits 0.09
 *  inside the grid lines). 3/16 of a cell: a few pixels of clearance on a
 *  phone, and exact in binary floating point. */
const CROSS_INSET = 0.1875;

/** The arrowhead's length, in grid units — must match the marker's
 *  `markerWidth` (0.3). The head is anchored by its base (`refX="0"`), so a
 *  line ends a head-length short of the tip and the head extends forward to
 *  it: the visible end is the head's point, and the stroke's end (wider than
 *  the head near its tip, and rounded) never pokes past it. */
const ARROW_HEAD = 0.3;

/** The keypad bar's height, as a fraction of the board side — the SCSS sizes
 *  the bar to match (`calc(var(--boardSide) * 0.45)`). The keypad is the
 *  board's only input surface, so the board ALWAYS reserves this space before
 *  sizing itself (see {@link SudokuBoardComponent.updateBoardSide}), and the
 *  taller bar never pushes the board out of the host, which clips. */
const KEYPAD_HEIGHT_FACTOR = 0.45;

/** The keypad bar's top margin (px) — reserved alongside its height. Must
 *  match the SCSS `margin-top`. */
const KEYPAD_MARGIN = 4;

/** The hint overlay's shapes, in grid units (1 = one cell): everything the
 *  template draws for an active `TechniqueStep`. */
interface HintOverlay {
  /** Rings around the technique's pattern cells. Placement cells are excluded
   *  — they get the placement treatment instead (see `placements`) — and so
   *  are the digit spotlight's cells: their own circles carry the story, and
   *  a pattern ring under one would only clutter it. */
  rings: Array<{ x: number; y: number }>;
  /** Rounded rects shading the units (rows, columns, boxes) it reasons about —
   *  a sheer wash, no border: a shade never competes with the shapes drawn
   *  inside the cells, it just says "this row/column/box". `changed` — the
   *  unit holds one of the step's placements, where a digit lands: those wear
   *  the placement green, every other reasoned unit the hint blue — an
   *  elimination alone never turns a unit green. */
  units: Array<{ x: number; y: number; width: number; height: number; changed: boolean }>;
  /** Segments along which values are eliminated (multi-cell runs). */
  lines: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  /** Directed reasoning lines — same geometry as `lines`, but drawn with an
   *  arrowhead on the target end, stopping short of the cell centre (hidden
   *  single: blocker → eliminated cell). */
  arrows: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  /** Corner-to-corner crosses on the cells the arrows rule out (one per
   *  distinct arrow target — hidden single's eliminated cells). `arm` is how
   *  far each diagonal reaches from the cell centre, kept inside the corners
   *  so the ends never touch the unit's shaded edge. */
  crosses: Array<{ x: number; y: number; arm: number }>;
  /** Dots on single-cell elimination runs. */
  dots: Array<{ x: number; y: number }>;
  /** The cells it would place a digit in: a ring filling the cell — layered
   *  over its unit's sheer wash by design, ring and digit reading as their
   *  own layer on top — and the digit on top. `x`/`y` are the cell's centre. */
  placements: Array<{ x: number; y: number; digit: number }>;
  /** The digit spotlight of a locked-candidates technique (its context
   *  carries a `digit`, its footprint `digitCells`, and the units it reasons
   *  about): a single pencil-mark digit at the centre of every empty cell
   *  **inside those units** — the digit's whole candidate picture within the
   *  claim's scope. `pointer` marks the live candidates the technique
   *  confirms — they wear a green circle, the elimination red's yes-twin,
   *  so the cell reads as the digit's home. `crossed` marks
   *  the cells the step itself eliminates — they wear a red circle with a red
   *  slash, replacing the elimination bar they would otherwise sit under.
   *  `struck` marks the other dead cells — the digit is not a live candidate
   *  there (a placed peer rules it out) — with the pencil-mark strike-through.
   *  Derived purely from the solver's data — the player's own pencil marks
   *  play no part. Cells outside the units and cells with a placed value
   *  draw nothing. */
  digitMarks: Array<{
    x: number;
    y: number;
    digit: number;
    pointer: boolean;
    struck: boolean;
    crossed: boolean;
  }>;
  /** The naked single's candidate picture: the cell's nine candidates as a
   *  3×3 grid inside the cell (HTML spans, positioned like the placement
   *  digits), the kept digit highlighted in the placement colour and the
   *  eliminated ones struck through. `row`/`col` are the cell's coordinates;
   *  `cells` are the nine digits in reading order. Its reasoning links are
   *  ordinary `arrows` (same shape, stopping at the cell's boundary). */
  candidates?: {
    row: number;
    col: number;
    cells: Array<{ digit: number; kept: boolean; struck: boolean }>;
  };
}

/** One drawn step's overlay shapes, plus how it renders in a chain:
 *  `selected` — the step the player is reading (full strength) — and `payoff`
 *  — the step that places the digit. The payoff is exempt from the dimming: it
 *  is the chain's destination, the dark-green badge the whole trail leads to,
 *  so it stays at full strength whether it is the selected step or not. The
 *  single-`hint` path always selects its one step (so `payoff` is moot there). */
interface HintStepOverlay extends HintOverlay {
  selected: boolean;
  payoff: boolean;
}

@Component({
  selector: 'app-sudoku-board',
  imports: [SudokuCellComponent, FontAwesomeModule],
  templateUrl: './sudoku-board-component.html',
  styleUrl: './sudoku-board-component.scss',
})
export class SudokuBoardComponent implements AfterViewInit, OnDestroy, OnChanges {
  faPenToSquare = faPenToSquare;
  faPencil = faPencil;
  faEraser = faEraser;
  faTableCellsLarge = faTableCellsLarge;
  faCrosshairs = faCrosshairs;

  protected readonly cellValues = cellValues;
  @Input({ required: true }) cells!: SudokuPuzzle;
  @Input() inputMode: InputMode = 'VALUE';
  /** Validates the board live and marks conflicting cells (a placed digit
   *  repeated in a row, column, or box). Off by default: the solve view stays
   *  paper-like; the new-puzzle view turns it on. */
  @Input() validate = false;
  /** Marks the cells whose placed value differs from the stored solution
   *  (wrong entries), with the same red tint the conflicts wear. Driven by
   *  the solve view: the settings menu's toggle turns it on, and an open
   *  hint card turns it on regardless (the hint validates the board before
   *  it teaches). Off by default — the solve view stays paper-like. Cells
   *  carry no solution (a save the solve view could not derive) are never
   *  marked. */
  @Input() markWrong = false;
  /** Whether the board renders the value-match echo — every cell holding the
   *  selected value wears the bold digit (the matching candidate highlights
   *  in notes mode). Driven by the views from the settings menu's Highlight
   *  numbers toggle; on by default. The keypad's filled look is a separate
   *  surface (`isKeypadKeyFilled`) and always mirrors the selection, whatever
   *  this says. */
  @Input() highlightNumbers = true;
  /** The technique step to visualize (the solve view's hint feature): rings
   *  around the step's pattern cells, a sheer shade over the units it reasons
   *  about — green where the change lands, blue elsewhere — elimination lines
   *  and reasoning arrows, a filled ring with the digit per placement (the
   *  naked single instead draws its candidate picture — the cell's nine
   *  candidates inside it, the survivor highlighted, links from the peers that
   *  rule the others out), the digit spotlight of a locked-candidates
   *  technique — the reasoned digit on every empty cell inside the units it
   *  reasons about, the live candidates — the pointers — wearing a green
   *  circle, the cells it eliminates circled and slashed in red, the other
   *  dead cells struck. While a hint is up the player's pencil marks are
   *  hidden (the board tells the cells via `hideNotes` — a dumb flag; the
   *  marks themselves are never touched). `undefined` — the default — draws
   *  nothing. */
  @Input() hint?: TechniqueStep;
  /** The whole chain of steps to visualize at once (the chain card's board
   *  surface): every step's shapes are drawn together — the selected step
   *  (`hintSelected`) at full strength, every other faded back — so the player
   *  sees every deduction leading to the next digit, not just the line they
   *  are reading. Takes precedence over `hint` when non-empty. */
  @Input() hintChain?: TechniqueStep[];
  /** Which chain step (`hintChain`) is selected — drawn at full strength, the
   *  rest dimmed. Clamped into the chain's range; 0 — the first step — by
   *  default. */
  @Input() hintSelected?: number;
  /** True while the board celebrates a completed puzzle (the solve view's
   *  automatic completion): every cell pulses once as a diagonal wave sweeps
   *  from the top-left corner — the last digit placed lands the grid. Driven
   *  by the solve view's completion assessment; off by default. */
  @Input() celebrating = false;
  /** True while the keypad's BOARD mode is active: a keypad key arms an
   *  action — a digit or the eraser — and tapping a cell performs it (the tap
   *  rings the cell too). Cell mode (the default, `false`) is the keypad's
   *  other half: a tap only selects (rings), and the keys act on the
   *  selected cell. Driven by the keypad's own Board/Cell toggle (see
   *  {@link boardModeChange}); each view seeds it from the settings menu's
   *  Board mode default at construction — a session's switch never writes the
   *  setting back. */
  @Input() boardMode = false;

  /** Emits when the keypad's Board/Cell toggle flips the mode — the
   *  two-way companion to {@link boardMode} (the views bind
   *  `[(boardMode)]`, seeding it from the settings default and keeping the
   *  session's choice in their own field). */
  @Output() boardModeChange = new EventEmitter<boolean>();

  /** Re-emits the cells' placed-value edits (tap, key, or check-mode answer —
   *  never pencil-mark toggles, which emit nothing; a hint-mode placement emits
   *  {@link hintPlaced} instead) so a consumer can react to board changes. The
   *  new-puzzle view uses this to re-rate the puzzle's difficulty live. Wholesale
   *  replacements (a scan, a reset) change the `cells` input instead and do not
   *  fire this — those consumers drive their own recompute. */
  @Output() edited = new EventEmitter<void>();

  /** Emits when the hint keypad's suggested digit places its value on the
   *  hinted cell (hint mode — see {@link hintMode}). The placement rides the
   *  same edit path a cell edit takes (revalidation + the selected-value
   *  follow), but `edited` does NOT fire: the consumer that owns the hint (the
   *  solve view) ADVANCES instead of dismissing — it re-assesses the board to
   *  the next chain — and the completion check rides along on this event. */
  @Output() hintPlaced = new EventEmitter<void>();

  /** Re-emits the cells' taps — any mode, editing or not (see the cell's
   *  `clicked`) — so a consumer can react to the player touching the board
   *  itself, not just to its changes. The solve view uses this to close its
   *  hint card on the first tap of the puzzle. */
  @Output() clicked = new EventEmitter<void>();

  /** The armed digit. Board mode: the digit a keypad key arms — the next
   *  cell tap places it (or cycles its candidate slot in notes mode) — and
   *  the digit the pad's filled look mirrors; only the keypad moves it (a
   *  cell tap never re-arms). While the eraser holds the arm the digit is
   *  suspended, not erased: no key is filled and the board's value-match
   *  echo falls silent until the eraser is disarmed (see `armedEraser`).
   *  Cell mode: the digit the cells' value-match
   *  idiom echoes (the bold `.selected` digit, the highlighted candidate) —
   *  it follows the player's focus on the board: tapping a valued cell, or
   *  placing a value (keypad, keyboard entry, check-mode answer), makes that
   *  value the selected value (see `followCellValue`); an empty cell leaves
   *  it alone, and a cell's keyboard entry updates it directly. */
  protected selectedValue: CellValue = '1';

  /** The cell the board's selection ring marks — set by the tap that
   *  selects it, in every keypad mode (a board-mode tap performs the armed
   *  action AND rings; a cell-mode tap only rings). The cell-mode keypad
   *  keys act on it. `null` — nothing selected: the keys are inert. Cells
   *  are plain objects shared by reference, so a wholesale replacement with
   *  fresh cells simply stops matching (nothing rings); a reset keeps the
   *  same cells, selection and all. */
  protected selectedCell: ISudokuCell | null = null;

  /** Board mode only: the eraser holds the arm — the next cell tap erases
   *  (the value, or every candidate in notes mode) instead of placing the
   *  armed digit — and the armed digit steps aside with it: the pad shows
   *  no filled key, the board's value-match echo falls silent (the cell's
   *  `armedEraser` input guards it there too), and the eraser itself wears a
   *  thicker border. Pressing it again
   *  disarms and the digit arm comes back (suspended, not erased); a digit
   *  key disarms it outright; flipping the Board/Cell toggle clears it (a
   *  stale arm never survives the round trip). Cell mode ignores it: the
   *  eraser acts on the selected cell immediately. */
  protected armedEraser = false;

  /** The digits whose nine cells are all filled (every occurrence placed on
   *  the board): the keypad's value keys for them render dulled — but stay
   *  pressable, the board's state is the player's to correct. Recomputed with
   *  the conflicts (every placed-value edit, wholesale replacement, input
   *  change). */
  protected readonly doneDigits = signal<ReadonlySet<CellValue>>(new Set());

  /** The conflicting cells and the units they violate. Cells mutate in place,
   *  so edits arrive through the cell's `edited` event rather than input
   *  changes; the whole board is recomputed each time (~240 reads — far too
   *  cheap to cache incrementally). */
  protected readonly conflicts = signal<ReadonlyMap<ISudokuCell, CellConflicts>>(new Map());

  /** The cells whose placed value differs from the stored solution (wrong
   *  entries), marked while `markWrong` is on. Same recomputation triggers
   *  as the conflicts: every placed-value edit, every wholesale replacement
   *  (a reset), and every input change — the settings toggle arriving while
   *  the board is on screen lands here through `ngOnChanges`. */
  protected readonly wrong = signal<ReadonlySet<ISudokuCell>>(new Set());

  /** The hint overlay's shapes for the steps on screen, in grid units (see
   *  `HintStepOverlay`). A whole chain renders at once — every step's shapes
   *  together, the selected step (`selected: true`) at full strength and the
   *  others faded back — or a single `hint` step as one selected overlay.
   *  Recomputed whenever `hint`/`hintChain`/`hintSelected`/`cells` changes;
   *  `null` draws nothing — and while it is non-null a hint is up, so the
   *  template hides the player's pencil marks (the hint's own shapes
   *  represent every elimination independently; the marks are never
   *  touched). */
  protected readonly overlay = signal<HintStepOverlay[] | null>(null);

  private readonly host: HTMLElement;
  private readonly validator = inject(SudokuValidator);
  private resizeObserver?: ResizeObserver;
  private lastBoardSide = -1;

  constructor(private readonly elRef: ElementRef<HTMLElement>) {
    this.host = elRef.nativeElement;
  }

  ngOnChanges(changes: SimpleChanges): void {
    // a wholesale replacement (a load, a scan, a reset) can carry new
    // conflicts, and the hint's cells may have changed under it: revalidate
    // and rebuild
    this.revalidate();
    this.rebuildHint();
    // the keypad's appearance changes what the host must fit (the taller bar
    // reserves space — see updateBoardSide), so the board re-sizes on every
    // input change; the no-op guard inside keeps a same-size rewrite away
    this.updateBoardSide();
  }

  ngAfterViewInit(): void {
    // the board's height depends on the view around it (the controls row, the
    // viewport), so watch the host rather than only window resizes. jsdom
    // has no ResizeObserver; there the specs never measure.
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.updateBoardSide());
      this.resizeObserver.observe(this.host);
    }
    this.updateBoardSide();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }

  /** The keypad's Board/Cell toggle: flips the board between board mode (a
   *  key arms an action — a digit or the eraser — and a cell tap performs
   *  it) and cell mode (a tap only selects, the keys act on the selected
   *  cell). Per session — the views seed `boardMode` from the settings
   *  menu's default at construction and the switch never writes back. The
   *  eraser's arm clears with the flip: a stale arm never survives the round
   *  trip. */
  protected toggleBoardMode(): void {
    // Hint mode: inert — the keypad belongs to the hint while it is up; the
    // session's mode is untouched and returns with the hint.
    if (this.hintMode) {
      return;
    }
    this.boardMode = !this.boardMode;
    this.armedEraser = false;
    this.boardModeChange.emit(this.boardMode);
  }

  protected inputModeControlClicked() {
    // Hint mode: inert, for the same reason — the Value/Notes toggle comes
    // back with the hint.
    if (this.hintMode) {
      return;
    }
    switch (this.inputMode) {
      case 'VALUE': {
        this.inputMode = 'POSSIBLE_VALUES';
        break;
      }
      case 'POSSIBLE_VALUES': {
        this.inputMode = 'VALUE';
        break;
      }
    }
  }

  /** A cell was tapped (any mode, whether or not the tap changes anything):
   *  the tap selects the cell — the ring follows every tap, in both keypad
   *  modes — and in cell mode the selected value follows the cell too (a
   *  valued cell makes that value the selected value, see
   *  `followCellValue`). The touch is re-announced to consumers (the solve
   *  view closes its hint card on it). What the tap DOES beyond ringing is
   *  the cell's own business: cell mode (select-only), board mode (the armed
   *  action), a flagged clue's select-only tap (which turns the keypad into
   *  its check surface, see `checkMode` — gotcha 16). */
  protected cellClicked(cell: ISudokuCell): void {
    this.selectedCell = cell;
    // A flagged clue's guess is NOT confirmed: selecting it must not drive
    // the value-match echo — check mode's filled look comes from the cell's
    // own value instead (see `isKeypadKeyFilled`).
    if (!(this.inputMode === 'PUZZLE' && cell.needsCheck)) {
      this.followCellValue(cell);
    }
    this.clicked.emit();
  }

  /** True while the selected cell is a flagged clue on the clue-entry board:
   *  the keypad turns into the cell's check surface — every key an explicit
   *  answer (gotcha 16): a digit confirms or replaces the scan's guess, the
   *  eraser is the single Empty button. Check mode ignores `boardMode` —
   *  no armed action can ever execute on a flagged cell — and dissolves the
   *  moment the selection moves or the flag is spent. */
  protected get checkMode(): boolean {
    return this.inputMode === 'PUZZLE' && (this.selectedCell?.needsCheck ?? false);
  }

  /** The hint's suggested placement — the first placement of the first placing
   *  step: the chain's payoff (a chain ends at its FIRST placement, so exactly
   *  one step places; the single-`hint` path may place too). While it exists,
   *  the keypad turns into the hint's answer surface (see {@link hintMode}).
   *  `null` — no hint up, or the chain leads to no digit (the message card and
   *  the no-payoff chain): the keypad stays the player's own surface. */
  protected get hintSuggestion(): { value: CellValue; index: number } | null {
    const steps =
      this.hintChain && this.hintChain.length > 0
        ? this.hintChain
        : this.hint
          ? [this.hint]
          : [];
    for (const step of steps) {
      const placement = step.placements?.[0];
      if (placement !== undefined) {
        return { value: `${placement.digit}` as CellValue, index: placement.index };
      }
    }
    return null;
  }

  /** True while the hint's answer surface is up: a hint that places a digit is
   *  on screen (the solve view's hint walkthrough). The keypad switches to the
   *  hint's own colour channel, only the suggested digit answers — pressing it
   *  places the value on the hinted cell and emits {@link hintPlaced}, and the
   *  view advances the hint to the next chain — and every other key is inert
   *  and dimmed. Hint mode overrides board/cell mode and value/notes mode (it
   *  lasts only while the hint is up); it never coexists with check mode (a
   *  hint is up only on the solve view, check mode only while entering one). */
  protected get hintMode(): boolean {
    return this.hintSuggestion !== null;
  }

  /** The suggested value for a cell, when it is the hint's target: the cell
   *  {@link hintSuggestion} points at wears the ring + ghost digit (the
   *  cell's `hintValue` input), every other cell null. Identity-compared
   *  against the same cell `answerHint` places into — one source of truth,
   *  so the marker and the placement can never disagree. */
  protected hintValueFor(cell: ISudokuCell): CellValue | null {
    const suggestion = this.hintSuggestion;
    if (suggestion === null) {
      return null;
    }
    const target = this.cells[Math.floor(suggestion.index / 9)][suggestion.index % 9];
    return target === cell ? suggestion.value : null;
  }

  /** Cell mode: the selected value follows the cell's placed value — a cell
   *  that carries a value makes that value the selected value, so the
   *  board's value-match idiom (every cell holding it, bold — the cell's
   *  `.selected` look) marks the digit the selection or the edit landed on,
   *  exactly as board mode's armed digit does. An empty cell leaves the
   *  selected value alone (a toggle-off or an erase is not a set), and board
   *  mode never follows — there `selectedValue` is the arm, and only the
   *  keypad moves it. */
  private followCellValue(cell: ISudokuCell): void {
    if (!this.boardMode && cell.value) {
      this.selectedValue = cell.value;
    }
  }

  /** A keypad digit key was pressed. Board mode: the key ARMS the digit (the
   *  eraser's arm disarms) — the next cell tap performs it. Cell mode: the
   *  selected cell takes the digit — or gives it back, when the key matches
   *  the cell's current value (the tap-to-toggle the cell taps share; the
   *  eraser is the explicit clear). Inert without a selection; inert on a
   *  given outside clue construction (see {@link canApplyTo}). In PUZZLE
   *  mode a placed digit IS a given — the entry state — and the toggle-off
   *  clears it back to an ordinary empty cell. The edit flows through
   *  `cellEdited` — the same revalidation + `edited` emit a cell tap
   *  produces — so the solve view's hint dismissal and completion check ride
   *  along. */
  protected keypadDigit(value: CellValue): void {
    // Hint mode: the pad is the hint's answer surface — only the suggested
    // digit answers, placing its value on the hinted cell (see `answerHint`);
    // every other key is inert until the hint closes.
    if (this.hintMode) {
      this.answerHint(value);
      return;
    }
    // Check mode: the selected cell is a flagged clue — every digit key is
    // an explicit ANSWER on it, in BOTH keypad modes (no armed action gets a
    // say: a flagged cell is never edited by an armed action, gotcha 16).
    // The answer lands the digit as a given and spends the flag with its
    // suggestions (see `answerCheck`).
    if (this.checkMode) {
      this.answerCheck(value);
      return;
    }
    if (this.boardMode) {
      this.selectedValue = value;
      this.armedEraser = false;
      return;
    }
    const cell = this.selectedCell;
    if (!cell || !this.canApplyTo(cell)) {
      return;
    }
    if (this.inputMode === 'POSSIBLE_VALUES') {
      // Notes mode: the paper cycle on the digit's candidate slot — write,
      // strike, erase — the same cycle a pencil-mode tap walks (and like a
      // pencil-mode tap, it emits nothing: candidates are never validated)
      const current = cell.possibleValues[value];
      cell.possibleValues[value] = current === null ? true : current === true ? false : null;
      return;
    }
    cell.value = cell.value === value ? null : value;
    if (this.inputMode === 'PUZZLE') {
      // clue construction: a placed digit is a given (the entry state), the
      // toggle-off un-gives it — the readonly bookkeeping a cell tap's
      // PUZZLE path performs
      cell.readonly = cell.value !== null;
    }
    this.cellEdited(cell);
  }

  /** The keypad's eraser key was pressed. Board mode: the key ARMS the
   *  eraser — toggled, pressing it again disarms, back to the digit — and
   *  the next cell tap erases. Cell mode, value mode: the selected cell's
   *  value is cleared (the explicit clear beside the tap-to-toggle); notes
   *  mode: every one of the selected cell's candidates is cleared — a blank
   *  candidate grid, the fresh-page act on one cell. Inert without a
   *  selection or where the digit keys are (see {@link canApplyTo}); in
   *  PUZZLE mode the erase also un-gives the cell — the leave-empty
   *  bookkeeping. */
  protected keypadEraser(): void {
    // Hint mode: inert — the pad answers the hint, nothing else.
    if (this.hintMode) {
      return;
    }
    // Check mode: the eraser is the check surface's single Empty button —
    // the guess was wrong and there is no digit (the answer lands the cell
    // empty, un-given, and spends the flag; see `answerCheckEmpty`).
    if (this.checkMode) {
      this.answerCheckEmpty();
      return;
    }
    if (this.boardMode) {
      this.armedEraser = !this.armedEraser;
      return;
    }
    const cell = this.selectedCell;
    if (!cell || !this.canApplyTo(cell)) {
      return;
    }
    if (this.inputMode === 'POSSIBLE_VALUES') {
      clearAllMarks(cell.possibleValues);
      return;
    }
    if (cell.value === null) {
      return;
    }
    if (this.inputMode === 'PUZZLE') {
      cell.readonly = false;
    }
    cell.value = null;
    this.cellEdited(cell);
  }

  /** Whether the cell-mode keypad keys may act on this cell. A given (a
   *  readonly cell) is not the player's to edit outside clue construction —
   *  and in PUZZLE mode readonly is the entry state, so a scanned given IS
   *  correctable from the pad (the act the key-bar's taps performed). A
   *  flagged clue is blocked here too — a defensive guard: the check-mode
   *  keypad routes its answers before this gate is ever reached, so no
   *  armed or cell-mode path can land on a flagged cell (gotcha 16). */
  private canApplyTo(cell: ISudokuCell): boolean {
    if (cell.readonly && this.inputMode !== 'PUZZLE') {
      return false;
    }
    if (cell.needsCheck && this.inputMode === 'PUZZLE') {
      return false;
    }
    return true;
  }

  /** The check-mode keypad's digit answer: the chosen digit — the scan's
   *  guess kept, or a correction — lands on the flagged cell as a given,
   *  and the flag with its suggestions is spent. Routes through `cellEdited`
   *  so the revalidation and the `edited` emit ride along; the spent flag
   *  dissolves check mode on the next change-detection pass. */
  private answerCheck(value: CellValue): void {
    const cell = this.selectedCell;
    if (!cell) {
      return;
    }
    cell.value = value;
    cell.readonly = true;
    cell.needsCheck = false;
    cell.checkCandidates = undefined;
    this.cellEdited(cell);
  }

  /** The check-mode keypad's Empty answer (the eraser key, repurposed — the
   *  pad's single empty button): the guess was wrong and there is no digit.
   *  The value clears, the cell un-readonlys, and the flag with its
   *  suggestions is spent. */
  private answerCheckEmpty(): void {
    const cell = this.selectedCell;
    if (!cell) {
      return;
    }
    cell.value = null;
    cell.readonly = false;
    cell.needsCheck = false;
    cell.checkCandidates = undefined;
    this.cellEdited(cell);
  }

  /** The hint keypad's suggested-digit answer: the suggested digit places its
   *  value on the hinted cell — the same edit path a cell edit takes
   *  (revalidation + the selected-value follow) — and the {@link hintPlaced}
   *  emit rides along: the solve view ADVANCES the hint (a fresh assessment
   *  over the board it just changed) instead of dismissing it, so the card
   *  walks the player through the solve digit by digit. `edited` deliberately
   *  does not fire — the card's dismissal listens to that. Any other digit is
   *  inert: the pad answers the hint, nothing else. */
  private answerHint(value: CellValue): void {
    const suggestion = this.hintSuggestion;
    if (suggestion === null || suggestion.value !== value) {
      return;
    }
    const cell = this.cells[Math.floor(suggestion.index / 9)][suggestion.index % 9];
    // Defensive: the suggestion targets an empty, editable cell — the solver
    // places into one only. A given or an already-placed cell is never
    // overwritten by a hint.
    if (cell.readonly || cell.value !== null) {
      return;
    }
    cell.value = value;
    this.followCellValue(cell);
    this.revalidate();
    this.hintPlaced.emit();
  }

  /** Whether a keypad key wears its highlighted (filled) look. Board mode:
   *  the ARMED digit — the action the next cell tap performs — in both value
   *  and notes mode; while the eraser holds the arm NO key is filled — the
   *  digit arm is suspended and the eraser takes the arm's thicker border
   *  (see `armedEraser`). Cell mode, value mode: the key of the selected
   *  cell's current value — what the cell holds, echoed on the pad. Cell
   *  mode, notes mode: a candidate slot the player has marked (`true`
   *  written or `false` struck — both are marks; `null` is blank). Check
   *  mode: the scan's guess, echoed from the CELL's own value — not the arm
   *  (the pad mirrors the clue, not the board mode's selection). Hint mode:
   *  the suggested digit — the pad's answer, and nothing else is marked.
   *  Plain — never filled — with no selection. */
  protected isKeypadKeyFilled(value: CellValue): boolean {
    if (this.hintMode) {
      return this.hintSuggestion?.value === value;
    }
    if (this.checkMode) {
      return this.selectedCell?.value === value;
    }
    if (this.boardMode) {
      return !this.armedEraser && this.selectedValue === value;
    }
    const cell = this.selectedCell;
    if (!cell) {
      return false;
    }
    if (this.inputMode === 'POSSIBLE_VALUES') {
      return cell.possibleValues[value] !== null;
    }
    return cell.value === value;
  }

  /** Whether a keypad key wears the dashed runner-up border: in check mode,
   *  a digit the recognizer recorded as the closest competitor (the
   *  suggestions behind the flag) that is NOT the cell's current guess —
   *  a hint, not the answer (the guess itself wears the filled look). In
   *  hint mode, the suggested digit — the dashed border PLUS the filled look
   *  is the hint's answer cue (the hint channel carries the colour).
   *  Never outside check or hint mode. */
  protected isKeypadKeySuggested(value: CellValue): boolean {
    if (this.hintMode) {
      return this.hintSuggestion?.value === value;
    }
    if (!this.checkMode) {
      return false;
    }
    const cell = this.selectedCell;
    return (
      cell !== null && value !== cell.value && (cell.checkCandidates?.includes(value) ?? false)
    );
  }

  /** The digit key's aria-label: in check mode the pad's keys say what they
   *  do — "keep 4" for the guess, the runner-up named as such, every other
   *  digit "enter 4" (the check surface is a different semantic surface from
   *  the pad's plain digits). In hint mode the suggested key says what it
   *  does — "place 4" — and every other key is inert and dimmed, keeping the
   *  plain digit text. Null outside check/hint mode, where the key's own
   *  text is the label. */
  protected keypadKeyAria(value: CellValue): string | null {
    if (this.hintMode) {
      return this.hintSuggestion?.value === value ? `place ${value}` : null;
    }
    if (!this.checkMode) {
      return null;
    }
    if (this.isKeypadKeyFilled(value)) {
      return `keep ${value}`;
    }
    if (this.isKeypadKeySuggested(value)) {
      return `${value}, runner-up`;
    }
    return `enter ${value}`;
  }

  /** Whether a keypad key wears the diagonal strike-through: the notes-mode
   *  struck candidate (`false`) — highlighted (see {@link
   *  isKeypadKeyFilled}) and crossed out, the paper cycle's middle state.
   *  Board mode never strikes: there is no target cell to mirror a struck
   *  candidate from (the arm is a digit, not a cell's state). Neither does
   *  hint mode: the pad answers the hint, it never mirrors the selection. */
  protected isKeypadKeyStruck(value: CellValue): boolean {
    if (this.hintMode || this.boardMode) {
      return false;
    }
    const cell = this.selectedCell;
    return (
      cell !== null && this.inputMode === 'POSSIBLE_VALUES' && cell.possibleValues[value] === false
    );
  }

  /** Whether a keypad key is dulled as a done digit: one whose nine cells are
   *  all filled (value mode only — notes mode mirrors candidate state
   *  instead). Dulled, never disabled: the board's state is the player's to
   *  correct, so the key still presses. Hint mode never dulls: the pad
   *  answers the hint, and its own channel carries the state. */
  protected isKeypadKeyDone(value: CellValue): boolean {
    return !this.hintMode && this.inputMode === 'VALUE' && this.doneDigits().has(value);
  }

  /** A cell's placed value changed (tap, key, or the check-mode keypad): revalidate
   *  the whole board and let consumers know (see `edited`). In cell mode the
   *  selected value follows the new value too (see `followCellValue`) — a
   *  value that just landed becomes the selected value. */
  protected cellEdited(cell: ISudokuCell): void {
    this.followCellValue(cell);
    this.revalidate();
    this.edited.emit();
  }

  /** Both live marks re-run together: every trigger (a placed-value edit, a
   *  wholesale replacement, an input change — the settings toggle arriving
   *  mid-session) re-evaluates conflicts and wrong entries in one pass. The
   *  keypad's done-digit set rides the same pass (it is derived state too,
   *  and the keypad shows on the solve view, where `validate` is off — so its
   *  recompute is unconditional, unlike the two marks above). */
  private revalidate(): void {
    this.revalidateConflicts();
    this.revalidateWrong();
    this.revalidateDone();
  }

  /** The digits whose nine cells are all filled (every occurrence placed on
   *  the board): the keypad's value keys for them render dulled — but stay
   *  pressable, the board's state is the player's to correct. One counting
   *  pass over the board; a digit reaching nine is done, and only ever grows
   *  from there (an edit that empties a cell drops it back out). */
  private revalidateDone(): void {
    const counts = new Map<CellValue, number>();
    for (const row of this.cells) {
      for (const cell of row) {
        if (cell.value != null) {
          counts.set(cell.value, (counts.get(cell.value) ?? 0) + 1);
        }
      }
    }
    const done = new Set<CellValue>();
    for (const [value, count] of counts) {
      if (count >= 9) {
        done.add(value);
      }
    }
    this.doneDigits.set(done);
  }

  private revalidateConflicts(): void {
    if (!this.validate || this.cells.length === 0) {
      this.conflicts.set(new Map());
      return;
    }
    const byCell = new Map<ISudokuCell, CellConflicts>();
    for (const [index, units] of this.validator.findConflicts(this.cells)) {
      byCell.set(this.cells[Math.floor(index / 9)][index % 9], units);
    }
    this.conflicts.set(byCell);
  }

  /** The wrong entries: placed values that differ from the cell's stored
   *  solution. Cheap enough to run on every trigger — a read per cell, no
   *  search (the solution was computed once, when the puzzle was saved).
   *  Off, or a board with no stored solutions, marks nothing. */
  private revalidateWrong(): void {
    if (!this.markWrong || this.cells.length === 0) {
      this.wrong.set(new Set());
      return;
    }
    const byCell = new Set<ISudokuCell>();
    for (const row of this.cells) {
      for (const cell of row) {
        if (isWrongEntry(cell)) {
          byCell.add(cell);
        }
      }
    }
    this.wrong.set(byCell);
  }

  /** Turns the active step(s) into overlay shapes (rings, unit shades,
   *  elimination lines/dots, placement digits). Recomputed on every
   *  `hint`/`hintChain`/`hintSelected`/`cells` change — cheap, and the hint is
   *  transient by design. A whole chain (`hintChain`) renders at once: every
   *  step's shapes together, the selected step (`hintSelected`, clamped into
   *  the chain) at full strength and the rest faded back. A single `hint`
   *  renders as one selected overlay — the step card and the one-step
   *  degraded card keep that path. */
  private rebuildHint(): void {
    const chain = this.hintChain;
    if (chain && chain.length > 0) {
      const selected = Math.max(0, Math.min(chain.length - 1, this.hintSelected ?? 0));
      this.overlay.set(
        chain.map((step, index) => {
          const overlay = this.buildStepOverlay(step);
          return {
            ...overlay,
            selected: index === selected,
            // The step that places a digit is the chain's payoff — exempt from
            // the dimming, drawn at full strength whether it is selected or not.
            payoff: overlay.placements.length > 0,
          };
        }),
      );
      return;
    }
    // A falsy step covers both `undefined` (the default) and the `null` a
    // template's `activeOption?.step` binding produces when no hint is active.
    const step = this.hint;
    if (!step) {
      this.overlay.set(null);
      return;
    }
    // The single-hint path always selects its one step, so it is never dimmed
    // and the payoff exemption is moot.
    this.overlay.set([{ ...this.buildStepOverlay(step), selected: true, payoff: false }]);
  }

  /** Builds one step's overlay shapes — the geometry every rendering path
   *  (single `hint`, whole chain) shares. The naked single's candidate
   *  picture takes its cell over completely; a locked-candidates step's digit
   *  spotlight consults the *current* board's placed values (the chain's
   *  steps carry intermediate states, but the spotlight is drawn on the page
   *  the player is looking at). */
  private buildStepOverlay(step: TechniqueStep): HintOverlay {
    const context = step.context ?? {};
    // The naked single's candidate picture takes its cell over completely:
    // the grid *is* the focus, so the cell gets neither the placement
    // treatment (disc + digit) nor a pattern ring.
    const candidateContext = context.candidates;
    const candidateCell = candidateContext?.index ?? -1;
    const placements: HintOverlay['placements'] = (step.placements ?? [])
      .filter((placement) => placement.index !== candidateCell)
      .map((placement) => ({
        ...centreOf(placement.index),
        digit: placement.digit,
      }));
    // The digit spotlight of a locked-candidates technique (pointing,
    // claiming): the reasoned digit drawn on every empty cell *inside the
    // units the technique reasons about* — the digit's whole candidate
    // picture within the claim's scope. The cells the step itself eliminates
    // (its eliminations carrying the digit) are crossed out — a red circle
    // with a red slash, replacing the elimination bar they would otherwise
    // sit under (see `lines` below). The other dead cells — the digit is not
    // a live candidate there, a placed peer rules it out — keep the
    // pencil-mark strike-through; an unmarked digit is a live candidate the
    // step leaves alone. Derived purely from the solver's data — the
    // player's own pencil marks play no part. Outside the units, and on
    // cells with a placed value (the value owns the cell), nothing is drawn.
    const digit = context.digit;
    const digitMarks: HintOverlay['digitMarks'] = [];
    // The locked-candidates spotlight: the reasoned digit on every empty cell
    // of the units it reasons about (see `digitMarks` below).
    const spotlight = digit !== undefined && context.digitCells !== undefined;
    // The cells the spotlight draws on — their own circles carry the story,
    // so a pattern ring under one would only clutter it (see `ring` below).
    const spotlit = new Set<number>();
    if (spotlight) {
      const inUnits = new Set((context.units ?? []).flat());
      const footprint = new Set(context.digitCells);
      const crossed = new Set(
        (step.eliminations ?? [])
          .filter((elimination) => elimination.digits.includes(digit))
          .map((elimination) => elimination.index),
      );
      for (let index = 0; index < 81; index++) {
        if (!inUnits.has(index)) continue;
        const cell = this.cells[Math.floor(index / 9)][index % 9];
        if (cell.value != null) continue;
        const isCrossed = crossed.has(index);
        const isPointer = !isCrossed && footprint.has(index);
        spotlit.add(index);
        digitMarks.push({
          ...centreOf(index),
          digit,
          pointer: isPointer,
          struck: !isCrossed && !isPointer,
          crossed: isCrossed,
        });
      }
    }

    // A placement cell gets the placement treatment (shade + ring + digit in
    // the placement colour) instead of a pattern ring — even when the step
    // lists it among its pattern cells (both single techniques do).
    const placedAt = new Set((step.placements ?? []).map((placement) => placement.index));
    const rings: HintOverlay['rings'] = [];
    const ringed = new Set<number>();
    const ring = (index: number): void => {
      if (ringed.has(index) || placedAt.has(index) || index === candidateCell) return;
      if (spotlit.has(index)) return;
      ringed.add(index);
      rings.push(centreOf(index));
    };
    for (const index of context.cells ?? []) ring(index);

    // The elimination bar/dot of a locked-candidates technique would sit
    // under the red circle + slash its digit spotlight already draws on
    // those cells — the circle replaces the bar, so a digit step draws
    // neither.
    const lines: HintOverlay['lines'] = [];
    const dots: HintOverlay['dots'] = [];
    if (digit === undefined) {
      for (const [from, to] of context.lines ?? []) {
        if (from === to) {
          // a single-cell run: a dot on the eliminated cell
          dots.push(centreOf(from));
        } else {
          const a = centreOf(from);
          const b = centreOf(to);
          lines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
        }
      }
    }

    const arrows: HintOverlay['arrows'] = [];
    const crosses: HintOverlay['crosses'] = [];
    const crossed = new Set<number>();
    for (const [from, to] of context.arrows ?? []) {
      const a = centreOf(from);
      const b = centreOf(to);
      // the tip stops short of the cell centre so the arrowhead floats above
      // the cross instead of touching it; the line ends a head-length further
      // back, so the head (anchored by its base) carries the tip and the
      // stroke's end never pokes past the point
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      arrows.push({
        x1: a.x,
        y1: a.y,
        x2: b.x - (dx * (ARROW_TIP_SETBACK + ARROW_HEAD)) / length,
        y2: b.y - (dy * (ARROW_TIP_SETBACK + ARROW_HEAD)) / length,
      });
      // the arrow's target is a ruled-out cell: cross it out, once however
      // many arrows point at it
      if (!crossed.has(to)) {
        crossed.add(to);
        crosses.push({ x: b.x, y: b.y, arm: 0.5 - CROSS_INSET });
      }
    }

    // The naked single's candidate picture: the nine candidates as a 3×3 grid
    // inside the cell, plus one reasoning link per (blocker, eliminated digit)
    // pair — the hidden single's arrow shape, but stopping at the target
    // cell's boundary instead of short of its centre: the grid lives inside
    // the cell, so the links point at the cell rather than into it.
    let candidates: HintOverlay['candidates'];
    if (candidateContext) {
      const target = centreOf(candidateContext.index);
      const struck = new Set(candidateContext.eliminated.map((entry) => entry.digit));
      const cells: NonNullable<HintOverlay['candidates']>['cells'] = [];
      for (let digit = 1; digit <= 9; digit++) {
        cells.push({
          digit,
          kept: digit === candidateContext.kept,
          struck: struck.has(digit),
        });
      }
      for (const entry of candidateContext.eliminated) {
        for (const blocker of entry.blockers) {
          const a = centreOf(blocker);
          const dx = target.x - a.x;
          const dy = target.y - a.y;
          const length = Math.hypot(dx, dy);
          const ux = dx / length;
          const uy = dy / length;
          // The tip stops AT the cell's boundary along the line's direction —
          // 0.5 / max(|ux|, |uy|) from the centre, an edge midpoint for
          // straight links and the corner for diagonals — so the head touches
          // the cell's side without reaching inside towards a candidate. The
          // line ends a head-length further back; the head (anchored by its
          // base) carries the tip to the boundary.
          const toEdge = 0.5 / Math.max(Math.abs(ux), Math.abs(uy));
          arrows.push({
            x1: a.x,
            y1: a.y,
            x2: target.x - ux * (toEdge + ARROW_HEAD),
            y2: target.y - uy * (toEdge + ARROW_HEAD),
          });
        }
      }
      candidates = {
        row: Math.floor(candidateContext.index / 9),
        col: candidateContext.index % 9,
        cells,
      };
    }

    // The cells the step places into. Green belongs to a placement alone: a
    // unit holding one wears the placement green (the digit lands there); a
    // unit shaded for eliminations stays the hint blue — the claim's scope,
    // the reasoning's trail (a pair's row and column, pointing's box,
    // claiming's line). Green marks the destination, blue the deduction.
    const changedCells = new Set<number>(
      (step.placements ?? []).map((placement) => placement.index),
    );

    return {
      rings,
      units: (context.units ?? []).map((unit) => ({
        ...this.unitRect(unit),
        changed: unit.some((index) => changedCells.has(index)),
      })),
      lines,
      arrows,
      crosses,
      dots,
      placements,
      digitMarks,
      candidates,
    };
  }

  /** The bounding rect of a unit's cells, inset so the shade sits inside the
   *  grid lines. Grid units: cell (row, col) spans [col, col + 1] ×
   *  [row, row + 1], so a row unit is a wide flat rect and a box a square one.
   *  Geometry only — the caller decides whether the change lands in the unit
   *  (see the `units` field). */
  private unitRect(cells: number[]): Omit<HintOverlay['units'][number], 'changed'> {
    let minRow = 9;
    let maxRow = -1;
    let minCol = 9;
    let maxCol = -1;
    for (const index of cells) {
      const row = Math.floor(index / 9);
      const col = index % 9;
      minRow = Math.min(minRow, row);
      maxRow = Math.max(maxRow, row);
      minCol = Math.min(minCol, col);
      maxCol = Math.max(maxCol, col);
    }
    const inset = 0.09;
    return {
      x: minCol + inset,
      y: minRow + inset,
      width: maxCol - minCol + 1 - 2 * inset,
      height: maxRow - minRow + 1 - 2 * inset,
    };
  }

  /**
   * Sizes the board from the host's measured size (replaces the former
   * container-query formula min(100cqw, calc((100cqh - 16px) * 0.9)));
   * cqw/cqh were the host's content-box size, i.e. clientWidth/clientHeight minus padding.
   */
  private updateBoardSide(): void {
    const style = getComputedStyle(this.host);
    const padH = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const padV = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const widthLimit = this.host.clientWidth - padH;
    const available = this.host.clientHeight - padV;
    // The keypad bar is taller than the old key-bar's thin profile: the
    // board and the bar must TOGETHER fit the host, which clips overflow (the
    // ResizeObserver-loop guard). The bar's height is KEYPAD_HEIGHT_FACTOR of
    // the board's side plus its top margin, so the side has to leave room for
    // both: side * (1 + factor) + margin <= available. The keypad is the
    // board's only input surface now, so this reservation is unconditional.
    const heightLimit = (available - KEYPAD_MARGIN) / (1 + KEYPAD_HEIGHT_FACTOR);
    const side = Math.max(0, Math.min(widthLimit, heightLimit));
    if (side === this.lastBoardSide) {
      // a height-only change can leave the side untouched; rewriting the
      // same value would just invalidate layout
      return;
    }
    this.lastBoardSide = side;
    this.host.style.setProperty('--boardSide', `${side}px`);
  }
}
