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
import { faPencil, faPen } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { SudokuValidator } from '../../core/services/sudoku-validator';
import { CellConflicts, isWrongEntry } from '../domain/validation';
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
  faPen = faPen;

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

  /** Re-emits the cells' placed-value edits (tap, key, or check-picker choice —
   *  never pencil-mark toggles, which emit nothing) so a consumer can react to
   *  board changes. The new-puzzle view uses this to re-rate the puzzle's
   *  difficulty live. Wholesale replacements (a scan, a reset) change the `cells`
   *  input instead and do not fire this — those consumers drive their own
   *  recompute. */
  @Output() edited = new EventEmitter<void>();

  /** Re-emits the cells' taps — any mode, editing or not (see the cell's
   *  `clicked`) — so a consumer can react to the player touching the board
   *  itself, not just to its changes. The solve view uses this to close its
   *  hint card on the first tap of the puzzle. */
  @Output() clicked = new EventEmitter<void>();

  protected selectedValue: CellValue = '1';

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

  protected selectValue(value: CellValue) {
    this.selectedValue = value;
  }

  protected inputModeControlClicked() {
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

  /** A cell's placed value changed (tap, key, or the check picker): revalidate
   *  the whole board and let consumers know (see `edited`). */
  protected cellEdited(cell: ISudokuCell): void {
    this.revalidate();
    this.edited.emit();
  }

  /** Both live marks re-run together: every trigger (a placed-value edit, a
   *  wholesale replacement, an input change — the settings toggle arriving
   *  mid-session) re-evaluates conflicts and wrong entries in one pass. */
  private revalidate(): void {
    this.revalidateConflicts();
    this.revalidateWrong();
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
    const heightLimit = (this.host.clientHeight - padV - 16) * 0.9;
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
