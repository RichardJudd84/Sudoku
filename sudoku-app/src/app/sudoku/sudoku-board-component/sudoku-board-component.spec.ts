import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { SudokuBoardComponent } from './sudoku-board-component';
import { SudokuCellComponent } from './sudoku-cell-component/sudoku-cell-component';
import { CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../models/sudoku-models';
import { BOXES, COLS, ROWS, TechniqueStep } from '../domain/solver/board';
import { AppSettings } from '../../core/services/app-settings';
import { settle } from '../../testing/settle';

/** A fresh cell's candidate grid: every slot blank (`null`) — the paper
 *  default, a fresh page. Writing a candidate (`true`) and striking it
 *  through (`false`) are the player's explicit acts. */
const freshCandidates = (): IPossibleValues => ({
  1: null,
  2: null,
  3: null,
  4: null,
  5: null,
  6: null,
  7: null,
  8: null,
  9: null,
});

function puzzleWith(digits: Record<string, CellValue>): SudokuPuzzle {
  const puzzle: SudokuPuzzle = [];
  for (let row = 0; row < 9; row++) {
    const cells: ISudokuCell[] = [];
    for (let col = 0; col < 9; col++) {
      const value = digits[`${row},${col}`] ?? null;
      cells.push({ value, readonly: value !== null, possibleValues: freshCandidates() });
    }
    puzzle.push(cells);
  }
  return puzzle;
}

/** The conflicting pair every test starts from: two 5s side by side in row 0
 *  (same row and box), plus one clean given far away. */
function conflictingPuzzle(): SudokuPuzzle {
  return puzzleWith({ '0,0': '5', '0,1': '5', '8,8': '7' });
}

/** Writes `digit` as a candidate (`true`) in the given cell indexes — the
 *  player's pencil mark that the digit IS a candidate there. Baked into a
 *  freshly constructed puzzle, before the cells ever render (gotcha 18:
 *  specs never mutate a live cell object). */
function written(puzzle: SudokuPuzzle, digit: number, indexes: number[]): SudokuPuzzle {
  for (const index of indexes) {
    puzzle[Math.floor(index / 9)][index % 9].possibleValues[String(digit) as CellValue] = true;
  }
  return puzzle;
}

/** Strikes `digit` through (`false`) in the given cell indexes — the player's
 *  pencil mark that the digit is NOT a candidate there (written, then crossed
 *  out). Baked into a freshly constructed puzzle, before the cells ever
 *  render (gotcha 18). */
function markedOff(puzzle: SudokuPuzzle, digit: number, indexes: number[]): SudokuPuzzle {
  for (const index of indexes) {
    puzzle[Math.floor(index / 9)][index % 9].possibleValues[String(digit) as CellValue] = false;
  }
  return puzzle;
}

/** Writes the app settings into localStorage **before** a fixture is created —
 *  `AppSettings` is `providedIn: 'root'` and reads the save once, at
 *  construction, so the board under test always sees a known settings state.
 *  An empty patch is the defaults (notes off, auto-elimination off). */
function useSettings(patch: Record<string, boolean> = {}): void {
  localStorage.clear();
  localStorage.setItem('app_settings', JSON.stringify(patch));
}

/** The rendered mark element for `digit` in a cell's mark grid (the slot
 *  renders its digit when written or struck), or null when the slot is
 *  untouched. Row-major cell index. */
function markOf(
  fixture: ComponentFixture<SudokuBoardComponent>,
  cellIndex: number,
  digit: number,
): HTMLElement | null {
  const root = fixture.nativeElement as HTMLElement;
  const host = root.querySelectorAll('app-sudoku-cell')[cellIndex] as Element;
  return (
    Array.from(host.querySelectorAll<HTMLElement>('.possible_value')).find(
      (el) => (el.textContent ?? '').trim() === String(digit),
    ) ?? null
  );
}

/** A step exercising every shape the overlay draws: pattern cells, a unit
 *  shade, a multi-cell elimination run, a single-cell elimination dot, a
 *  reasoning arrow, a placement, and eliminations on two cells (only digit
 *  spotlight steps read them — other techniques voice eliminations as the
 *  lines, dots and crosses above). */
function visualizationStep(): TechniqueStep {
  return {
    strategyId: 'hidden-single',
    context: {
      cells: [0, 4],
      units: [ROWS[0]],
      lines: [
        [0, 2], // r1c1 → r1c3: a horizontal run
        [7, 7], // r1c8: a single cell — a dot
      ],
      arrows: [[2, 6]], // r1c3 → r1c7: a reasoning arrow — r1c7 gets the cross
    },
    placements: [{ index: 4, digit: 7 }],
    eliminations: [
      { index: 80, digits: [3] },
      { index: 0, digits: [3] },
    ],
  };
}

/** A second chain step for the whole-chain rendering: a ring on cell 80 and
 *  an elimination dot on cell 72 — no placement, no unit — so the two steps'
 *  shapes are tellable apart in the DOM. */
function chainStepB(): TechniqueStep {
  return {
    strategyId: 'naked-pair',
    context: {
      cells: [80],
      lines: [[72, 72]], // r9c9: a single cell — a dot
    },
    eliminations: [{ index: 80, digits: [3] }],
  };
}

/** The 81 cell buttons in DOM order (row-major) — clicking one drives the
 *  cell through its real tap path (gotcha 18: never mutate a cell directly). */
function cellButtons(fixture: ComponentFixture<SudokuBoardComponent>): HTMLButtonElement[] {
  return Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      'button.cell__button',
    ),
  );
}

describe('SudokuBoardComponent validation', () => {
  let fixture: ComponentFixture<SudokuBoardComponent>;

  beforeEach(async () => {
    useSettings({}); // hermetic: the defaults (notes off) unless a test says otherwise
    await TestBed.configureTestingModule({
      imports: [SudokuBoardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SudokuBoardComponent);
  });

  /** The 81 cell components in DOM order (row-major). */
  function cellComponents(): SudokuCellComponent[] {
    return fixture.debugElement
      .queryAll(By.directive(SudokuCellComponent))
      .map((element) => element.componentInstance as SudokuCellComponent);
  }

  function conflictingCells(): NodeListOf<Element> {
    return fixture.nativeElement.querySelectorAll('.conflicting');
  }

  it('marks every cell of a conflict when validation is on', () => {
    fixture.componentRef.setInput('cells', conflictingPuzzle());
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.componentRef.setInput('validate', true);
    fixture.detectChanges();

    // both cells of the repeated 5 are marked — the user sees the whole
    // conflict, not just the digit placed last
    expect(conflictingCells()).toHaveLength(2);
    const cells = cellComponents();
    expect(cells[0].conflicting).toBe(true);
    expect(cells[1].conflicting).toBe(true);
    // the unrelated given stays clean
    expect(cells[80].conflicting).toBe(false);
  });

  it('leaves the board unmarked when validation is off (the solve view)', () => {
    fixture.componentRef.setInput('cells', conflictingPuzzle());
    fixture.componentRef.setInput('inputMode', 'VALUE');
    // `validate` defaults to false: solving stays paper-like
    fixture.detectChanges();

    expect(conflictingCells()).toHaveLength(0);
    expect(cellComponents().every((cell) => !cell.conflicting)).toBe(true);
  });

  it('revalidates when a cell reports an edit', () => {
    const puzzle = conflictingPuzzle();
    fixture.componentRef.setInput('cells', puzzle);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.componentRef.setInput('validate', true);
    fixture.detectChanges();
    expect(conflictingCells()).toHaveLength(2);

    // what a tap or a keystroke does: the cell mutates in place and emits
    puzzle[0][1].value = null;
    cellComponents()[1].edited.emit();
    fixture.detectChanges();

    expect(conflictingCells()).toHaveLength(0);
  });

  it('revalidates when the cells input is replaced (a scan or a reset)', () => {
    fixture.componentRef.setInput('cells', puzzleWith({ '0,0': '5' }));
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.componentRef.setInput('validate', true);
    fixture.detectChanges();
    expect(conflictingCells()).toHaveLength(0);

    // a scan swaps in a whole new board: the conflict must show without any
    // cell having emitted an edit
    fixture.componentRef.setInput('cells', conflictingPuzzle());
    fixture.detectChanges();

    expect(conflictingCells()).toHaveLength(2);
  });
});

describe('SudokuBoardComponent edit events', () => {
  let fixture: ComponentFixture<SudokuBoardComponent>;

  beforeEach(async () => {
    useSettings({}); // hermetic: the defaults (notes off) unless a test says otherwise
    await TestBed.configureTestingModule({
      imports: [SudokuBoardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SudokuBoardComponent);
  });

  it('re-emits a cell edit to the consumer', () => {
    // the new-puzzle view re-rates the puzzle's difficulty on every placed
    // value change, so the board must pass cell edits through — not just
    // consume them for its own revalidation
    fixture.componentRef.setInput('cells', puzzleWith({ '0,0': '5' }));
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    const emitted = vi.fn();
    fixture.componentInstance.edited.subscribe(emitted);

    cellComponents()[1].edited.emit();

    expect(emitted).toHaveBeenCalledTimes(1);
  });

  it('does not re-emit when the cells input is replaced wholesale', () => {
    // a scan or a reset changes the `cells` input instead: consumers drive
    // their own recompute from that, and a stray emit would double-fire it
    fixture.componentRef.setInput('cells', puzzleWith({ '0,0': '5' }));
    fixture.detectChanges();

    const emitted = vi.fn();
    fixture.componentInstance.edited.subscribe(emitted);

    fixture.componentRef.setInput('cells', puzzleWith({ '1,1': '7' }));
    fixture.detectChanges();

    expect(emitted).not.toHaveBeenCalled();
  });

  it('re-emits a cell tap to the consumer — editing or not', () => {
    // the solve view closes its hint card on the player's first touch of the
    // puzzle, so taps must pass through whether or not they change a value —
    // the cell decides what a tap means; the board only carries it
    fixture.componentRef.setInput('cells', puzzleWith({ '0,0': '5' }));
    fixture.componentRef.setInput('inputMode', 'VALUE');
    fixture.detectChanges();

    const emitted = vi.fn();
    fixture.componentInstance.clicked.subscribe(emitted);

    cellComponents()[1].clicked.emit();

    expect(emitted).toHaveBeenCalledTimes(1);
  });

  /** The 81 cell components in DOM order (row-major). */
  function cellComponents(): SudokuCellComponent[] {
    return fixture.debugElement
      .queryAll(By.directive(SudokuCellComponent))
      .map((element) => element.componentInstance as SudokuCellComponent);
  }
});

/**
 * The hint visualization (the solve view's hint feature): an SVG overlay in
 * board-grid units (viewBox 9×9, cell `index` centres at (col + 0.5, row +
 * 0.5)) drawing the technique's pattern cells, units, elimination runs,
 * reasoning arrows, crosses on the ruled-out cells and placements — while
 * the player's pencil marks hide (a hint's shapes represent every
 * elimination independently; the marks are never touched). A whole chain
 * (`hintChain`) draws every step at once, per-step groups: the selected step
 * (`hintSelected`) at full strength, every other faded back; a single `hint`
 * renders as one selected group.
 */
describe('SudokuBoardComponent hint overlay', () => {
  let fixture: ComponentFixture<SudokuBoardComponent>;

  beforeEach(async () => {
    useSettings({}); // hermetic: the defaults (notes off) unless a test says otherwise
    await TestBed.configureTestingModule({
      imports: [SudokuBoardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SudokuBoardComponent);
  });

  it('draws nothing without a hint', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.hint__overlay')).toBeNull();
    expect(fixture.nativeElement.querySelector('.hint__digit')).toBeNull();
  });

  it('draws rings, the unit shade, elimination lines, reasoning arrows and crosses, dots, and the placement ring and digit', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.componentRef.setInput('hint', visualizationStep());
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;

    // the pattern ring on cell 0, and the placement's own filled ring on
    // cell 4 — the placement cell is excluded from the pattern rings even
    // though the step lists it among them (both single techniques do)
    const rings = root.querySelectorAll('circle.hint__ring');
    expect(rings).toHaveLength(2);
    expect(rings[0].getAttribute('cx')).toBe('0.5');
    expect(rings[0].getAttribute('cy')).toBe('0.5');
    expect(rings[0].getAttribute('r')).toBe('0.4');
    expect(rings[1].getAttribute('cx')).toBe('4.5');
    expect(rings[1].getAttribute('cy')).toBe('0.5');
    // 0.4: the placement ring fills the cell, layering over its unit's sheer
    // wash by design — ring and digit read as their own layer on top
    expect(rings[1].getAttribute('r')).toBe('0.4');
    expect(rings[1].classList.contains('hint__place')).toBe(true);

    // the unit shade: row 0 — a wide flat rect inset inside the grid lines,
    // a sheer wash over the unit's cells (no border: a shade never competes
    // with the shapes drawn inside the cells). Changed: the step's placement
    // lands inside the row, so the shade wears the placement green instead of
    // the hint blue — the eliminations alone would not turn it green.
    const unit = root.querySelector('rect.hint__unit')!;
    expect(unit.classList.contains('changed')).toBe(true);
    expect(parseFloat(unit.getAttribute('x')!)).toBeCloseTo(0.09, 5);
    expect(parseFloat(unit.getAttribute('y')!)).toBeCloseTo(0.09, 5);
    expect(parseFloat(unit.getAttribute('width')!)).toBeCloseTo(8.82, 5);
    expect(parseFloat(unit.getAttribute('height')!)).toBeCloseTo(0.82, 5);

    // the elimination run r1c1 → r1c3: one horizontal line between centres
    const line = root.querySelector('line.hint__line')!;
    expect(line.getAttribute('x1')).toBe('0.5');
    expect(line.getAttribute('y1')).toBe('0.5');
    expect(line.getAttribute('x2')).toBe('2.5');
    expect(line.getAttribute('y2')).toBe('0.5');

    // the reasoning arrow r1c3 → r1c7: a line carrying the arrowhead marker
    // on its end — the head is anchored by its base, so the line stops a
    // head-length (0.3) short of the tip's resting place (6.5 − 0.125) and
    // the head carries the tip to it: the tip still floats ⅛ of a cell above
    // the cross, but the stroke's end never pokes past the point
    const arrow = root.querySelector('line.hint__arrow')!;
    expect(arrow.getAttribute('x1')).toBe('2.5');
    expect(arrow.getAttribute('y1')).toBe('0.5');
    expect(arrow.getAttribute('x2')).toBe('6.075');
    expect(arrow.getAttribute('y2')).toBe('0.5');
    expect(arrow.getAttribute('marker-end')).toBe('url(#hint-arrowhead)');

    // the arrow's target r1c7 is crossed out corner to corner, the diagonals
    // inset 3/16 of a cell from the corners (6.1875..6.8125 × 0.1875..0.8125)
    // so their ends never touch the unit's shaded edge
    const crosses = root.querySelectorAll('line.hint__cross');
    expect(crosses).toHaveLength(2);
    expect(crosses[0].getAttribute('x1')).toBe('6.1875');
    expect(crosses[0].getAttribute('y1')).toBe('0.1875');
    expect(crosses[0].getAttribute('x2')).toBe('6.8125');
    expect(crosses[0].getAttribute('y2')).toBe('0.8125');
    expect(crosses[1].getAttribute('x1')).toBe('6.8125');
    expect(crosses[1].getAttribute('y1')).toBe('0.1875');
    expect(crosses[1].getAttribute('x2')).toBe('6.1875');
    expect(crosses[1].getAttribute('y2')).toBe('0.8125');

    // the single-cell run [7, 7]: a dot on r1c8
    const dot = root.querySelector('circle.hint__dot')!;
    expect(dot.getAttribute('cx')).toBe('7.5');
    expect(dot.getAttribute('cy')).toBe('0.5');

    // the placement digit, inside its filled ring
    const digit = root.querySelector('.hint__digit')!;
    expect(digit.textContent).toContain('7');

    // no reasoned digit without one in the context (this step has none)
    expect(root.querySelector('.hint__mark')).toBeNull();
  });

  it('draws the candidate picture for a naked single — struck candidates, kept digit, blocker links', () => {
    // r0c1 takes 3; the 5 at r0c0 and the 7 at r1c0 (peers) rule those two
    // out, the other six eliminated digits have no blockers (mid-trace-style
    // eliminations — the overlay strikes them but links nothing).
    const step: TechniqueStep = {
      strategyId: 'naked-single',
      context: {
        cells: [1],
        candidates: {
          index: 1,
          kept: 3,
          eliminated: [
            { digit: 1, blockers: [] },
            { digit: 2, blockers: [] },
            { digit: 4, blockers: [] },
            { digit: 5, blockers: [0] },
            { digit: 6, blockers: [] },
            { digit: 7, blockers: [9] },
            { digit: 8, blockers: [] },
            { digit: 9, blockers: [] },
          ],
        },
      },
      placements: [{ index: 1, digit: 3 }],
    };
    fixture.componentRef.setInput('cells', puzzleWith({ '0,0': '5', '1,0': '7' }));
    fixture.componentRef.setInput('hint', step);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;

    // no placement disc, digit, or pattern ring: the candidate picture takes
    // the cell over completely
    expect(root.querySelector('.hint__place')).toBeNull();
    expect(root.querySelector('.hint__digit')).toBeNull();
    expect(root.querySelectorAll('circle.hint__ring')).toHaveLength(0);

    // the 3×3 candidate grid over r0c1: nine digits in reading order, 3 kept
    // (highlighted), the other eight struck
    const grid = root.querySelector('.hint__candidates');
    expect(grid).not.toBeNull();
    const candidates = grid!.querySelectorAll('.hint__candidate');
    expect(candidates).toHaveLength(9);
    expect(candidates[2].textContent).toContain('3');
    expect(candidates[2].classList.contains('kept')).toBe(true);
    expect(candidates[2].classList.contains('struck')).toBe(false);
    expect(grid!.querySelectorAll('.hint__candidate.struck')).toHaveLength(8);
    expect(candidates[4].textContent).toContain('5');
    expect(candidates[4].classList.contains('struck')).toBe(true);

    // one link per blocker, the head touching the target cell's boundary —
    // the line ends a head-length (0.3) short of the boundary, so the tip
    // lands exactly on it: r0c0 → r0c1 runs along the row, tip at x = 1
    const arrows = root.querySelectorAll('line.hint__arrow');
    expect(arrows).toHaveLength(2);
    expect(arrows[0].getAttribute('x1')).toBe('0.5');
    expect(arrows[0].getAttribute('y1')).toBe('0.5');
    expect(arrows[0].getAttribute('x2')).toBe('0.7');
    expect(arrows[0].getAttribute('y2')).toBe('0.5');
    // r1c0 (0.5, 1.5) → r0c1 (1.5, 0.5): the boundary along the direction is
    // the corner (1, 1) — 0.5√2 from the centre — so the tip sits there and
    // the line ends 0.3 short: centre − dir × (0.5√2 + 0.3)
    expect(parseFloat(arrows[1].getAttribute('x1')!)).toBeCloseTo(0.5, 5);
    expect(parseFloat(arrows[1].getAttribute('y1')!)).toBeCloseTo(1.5, 5);
    expect(parseFloat(arrows[1].getAttribute('x2')!)).toBeCloseTo(0.78787, 5);
    expect(parseFloat(arrows[1].getAttribute('y2')!)).toBeCloseTo(1.21213, 5);
  });

  it('spotlights the reasoned digit for a locked-candidates technique — the digit on every empty cell of the units it reasons about, the cells it eliminates circled and slashed in red, the other dead cells struck, never reading the pencil marks', () => {
    // Pointing: the 9s in box 0 are confined to r1c0/r2c0 (column 0); column
    // 0 outside the box loses 9 — r3c0 and r4c0, one run. The step reports
    // the pair it reasons about (the pattern's box and the claimed column)
    // and the digit's live footprint. The spotlight is the solver's picture
    // alone: every empty cell of the two units draws the 9; the live
    // candidates — the pointers — wear the green circle, the elimination
    // red's yes-twin; the two cells the step itself eliminates (r3c0, r4c0)
    // wear the red circle + slash — in place of the elimination bar the step
    // would draw along the run — while the other dead cells (a placed peer
    // rules the 9 out) wear the plain pencil-mark strike. The placed 9 at
    // r8c0 owns its cell (no mark); the marked-off 9s (r1c1, r2c2 inside the
    // box — struck by the solver data anyway — and r8c8 outside both units)
    // change nothing: the player's notes never feed the spotlight.
    const step: TechniqueStep = {
      strategyId: 'pointing',
      context: {
        cells: [9, 18],
        digit: 9,
        digitCells: [2, 9, 18, 27, 36, 80],
        units: [BOXES[0], COLS[0]],
        lines: [[27, 36]],
      },
      eliminations: [
        { index: 27, digits: [9] },
        { index: 36, digits: [9] },
      ],
    };
    fixture.componentRef.setInput('cells', markedOff(puzzleWith({ '8,0': '9' }), 9, [10, 20, 80]));
    fixture.componentRef.setInput('hint', step);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;

    // Fourteen pencil-mark digits — the reasoned one on every empty cell of
    // box 0 (r0c0 through r2c2) and column 0 below it (r3c0 through r7c0);
    // r8c0 holds a placed 9, so it draws nothing. The marked-off 9s add no
    // mark of their own and duplicate none.
    const marks = Array.from(root.querySelectorAll<HTMLElement>('.hint__mark'));
    expect(marks).toHaveLength(14);
    for (const mark of marks) {
      expect(mark.textContent).toContain('9');
    }

    // the pair it reasons about, both in the hint blue: the step places no
    // digit — its eliminations never turn a unit green — so the confinement
    // box and the claimed column stay the claim's scope, while the column's
    // own marks (the spotlight digits, the red circles and slashes, the
    // strikes) carry the eliminations. The whole picture of the claim on the
    // board.
    const units = Array.from(root.querySelectorAll('rect.hint__unit'));
    expect(units).toHaveLength(2);
    // the box (3×3 cells less the inset) and the column (1 cell wide), in the
    // order the step lists them
    expect(parseFloat(units[0].getAttribute('width')!)).toBeCloseTo(2.82, 5);
    expect(parseFloat(units[0].getAttribute('height')!)).toBeCloseTo(2.82, 5);
    expect(parseFloat(units[1].getAttribute('width')!)).toBeCloseTo(0.82, 5);
    expect(parseFloat(units[1].getAttribute('height')!)).toBeCloseTo(8.82, 5);
    // both blue: no placement lands in either unit — green is a placement's
    // alone
    expect(units[0].classList.contains('changed')).toBe(false);
    expect(units[1].classList.contains('changed')).toBe(false);

    /** The spotlight mark at a cell index, if any. */
    const markAt = (index: number): HTMLElement | undefined => {
      const left = (((index % 9) + 0.5) / 9) * 100;
      const top = ((Math.floor(index / 9) + 0.5) / 9) * 100;
      return marks.find(
        (mark) =>
          Math.abs(parseFloat(mark.style.left) - left) < 0.001 &&
          Math.abs(parseFloat(mark.style.top) - top) < 0.001,
      );
    };

    // Crossed: the cells the technique itself eliminates — the 9s the claim
    // strips from column 0 outside the box: r3c0 and r4c0. They wear the red
    // circle + slash, not the strike.
    for (const index of [27, 36]) {
      expect(markAt(index)?.classList.contains('crossed')).toBe(true);
      expect(markAt(index)?.classList.contains('struck')).toBe(false);
    }

    // Struck: the other dead cells — the box cells with no live 9 (a placed
    // peer rules it out): r0c0, r0c1, r1c1, r1c2, r2c1, r2c2; and the column
    // cells below the box with no live 9: r5c0 through r7c0.
    for (const index of [0, 1, 10, 11, 19, 20, 45, 54, 63]) {
      expect(markAt(index)?.classList.contains('struck')).toBe(true);
      expect(markAt(index)?.classList.contains('crossed')).toBe(false);
    }

    // Unstruck: the live candidates the step leaves alone — the pointers:
    // the untouched box cell r0c2, and the pattern cells r1c0, r2c0. They
    // wear the green circle, the elimination red's yes-twin.
    for (const index of [2, 9, 18]) {
      const mark = markAt(index)!;
      expect(mark.classList.contains('struck')).toBe(false);
      expect(mark.classList.contains('crossed')).toBe(false);
      expect(mark.classList.contains('pointer')).toBe(true);
    }

    // No green circle on the dead or crossed cells — the strike and the
    // red circle + slash are their treatments.
    for (const index of [0, 1, 10, 11, 19, 20, 45, 54, 63, 27, 36]) {
      expect(markAt(index)?.classList.contains('pointer')).toBe(false);
    }

    // No pattern rings: the step's pattern cells (r1c0, r2c0) are spotlit —
    // their green circles carry the story, so the blue pattern ring is
    // suppressed rather than drawn underneath.
    expect(root.querySelectorAll('circle.hint__ring')).toHaveLength(0);

    // No elimination bar: the step's run down column 0 would draw a blue
    // line, but the red circle replaces it — the spotlight draws no line.
    expect(root.querySelectorAll('line.hint__line')).toHaveLength(0);

    // No mark on the placed 9's cell (r8c0), and none outside the units —
    // including the marked-off r8c8 (a mark outside the units would mean the
    // pencil marks leaked into the spotlight).
    expect(markAt(72)).toBeUndefined();
    expect(markAt(8)).toBeUndefined();
    expect(markAt(80)).toBeUndefined();
  });

  it('clears the overlay when the hint goes away — undefined or null alike', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.componentRef.setInput('hint', visualizationStep());
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.hint__overlay')).not.toBeNull();

    // the play template's `activeOption?.step` binding yields null when the
    // card closes — both falsy forms must clear the visualization
    fixture.componentRef.setInput('hint', null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.hint__overlay')).toBeNull();

    fixture.componentRef.setInput('hint', visualizationStep());
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.hint__overlay')).not.toBeNull();

    fixture.componentRef.setInput('hint', undefined);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.hint__overlay')).toBeNull();
  });

  it('draws the whole chain at once — the selected step at full strength, every other faded back', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.componentRef.setInput('hintChain', [chainStepB(), chainStepB()]);
    fixture.componentRef.setInput('hintSelected', 1);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const steps = root.querySelectorAll('g.hint__step');
    expect(steps).toHaveLength(2);
    // the unselected first step fades back; the selected one stays at full
    // strength — and the HTML marks (digits, spotlights, candidate pictures)
    // dim with their SVG shapes in the per-step wrapper
    expect(steps[0].classList.contains('dimmed')).toBe(true);
    expect(steps[1].classList.contains('dimmed')).toBe(false);
    const wrappers = root.querySelectorAll('div.hint__html');
    expect(wrappers).toHaveLength(2);
    expect(wrappers[0].classList.contains('dimmed')).toBe(true);
    expect(wrappers[1].classList.contains('dimmed')).toBe(false);

    // every step's shapes draw together: the first step's ring + dot behind
    // the second step's ring and elimination dot — the whole trace is on the
    // board, not just the selected line
    expect(steps[0].querySelectorAll('circle.hint__ring')).toHaveLength(1);
    expect(steps[0].querySelector('circle.hint__dot')).not.toBeNull();
    expect(steps[1].querySelectorAll('circle.hint__ring')).toHaveLength(1);
    expect(steps[1].querySelector('circle.hint__dot')).not.toBeNull();
    expect(steps[0].querySelector('circle.hint__dot')).not.toBeNull();
    // the arrowhead definition is drawn once, outside the per-step loop
    expect(root.querySelectorAll('#hint-arrowhead')).toHaveLength(1);
  });

  it('keeps the payoff step at full strength whether selected or not — the chain\'s destination never fades', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.componentRef.setInput('hintChain', [chainStepB(), visualizationStep()]);
    fixture.componentRef.setInput('hintSelected', 0); // the payoff is NOT selected
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const steps = root.querySelectorAll('g.hint__step');
    expect(steps).toHaveLength(2);
    // the selected first step stays at full strength; the payoff (the step
    // that places the digit) stays at full strength too — the dark-green
    // badge reads whether it is selected or not — and its HTML wrapper (the
    // placement digit) with it
    expect(steps[0].classList.contains('dimmed')).toBe(false);
    expect(steps[1].classList.contains('dimmed')).toBe(false);
    const wrappers = root.querySelectorAll('div.hint__html');
    expect(wrappers[0].classList.contains('dimmed')).toBe(false);
    expect(wrappers[1].classList.contains('dimmed')).toBe(false);

    // select the payoff instead: it is selected AND the payoff — still full
    // strength, and the first step now fades
    fixture.componentRef.setInput('hintSelected', 1);
    fixture.detectChanges();
    const steps2 = root.querySelectorAll('g.hint__step');
    expect(steps2[0].classList.contains('dimmed')).toBe(true);
    expect(steps2[1].classList.contains('dimmed')).toBe(false);
  });

  it('selects the first chain step by default, clamps an out-of-range selection, and the chain outranks a single hint', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.componentRef.setInput('hintChain', [chainStepB(), chainStepB()]);
    // a single hint alongside the chain: the chain takes precedence while it
    // is non-empty
    fixture.componentRef.setInput('hint', visualizationStep());
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    let steps = root.querySelectorAll('g.hint__step');
    expect(steps).toHaveLength(2);
    // no hintSelected: the first step is the selected one
    expect(steps[0].classList.contains('dimmed')).toBe(false);
    expect(steps[1].classList.contains('dimmed')).toBe(true);

    // an out-of-range selection clamps into range — the last step
    fixture.componentRef.setInput('hintSelected', 9);
    fixture.detectChanges();
    steps = root.querySelectorAll('g.hint__step');
    expect(steps[1].classList.contains('dimmed')).toBe(false);

    // an empty chain falls through to the single `hint`: one overlay, drawn
    // as the selected step (the step card and the degraded card's path)
    fixture.componentRef.setInput('hintChain', []);
    fixture.detectChanges();
    steps = root.querySelectorAll('g.hint__step');
    expect(steps).toHaveLength(1);
    expect(steps[0].classList.contains('dimmed')).toBe(false);
    expect(steps[0].querySelector('.hint__place')).not.toBeNull();
  });
});

/**
 * The notes (pencil-mark) settings: `notesActive` decides whether the board
 * shows marks and offers pencil mode at all, and with notes off the page is
 * closed — the board never touches the marks (placing a digit strikes
 * nothing, and a wholesale replacement leaves them alone). With notes on the
 * `autoEliminate` setting decides whether placing a digit also strikes its
 * written marks out of its units. Under the tri-state model a strike only
 * ever touches a slot the player WROTE (`true` → `false`) — blank (`null`)
 * slots stay blank: you never cross out a candidate you never wrote.
 */
describe('SudokuBoardComponent notes settings', () => {
  let fixture: ComponentFixture<SudokuBoardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SudokuBoardComponent],
    }).compileComponents();
  });

  /** Writes the settings, then mounts the board — the service reads the save
   *  once at construction, so the settings must land before the first
   *  `createComponent` (each test gets a fresh TestBed, hence a fresh
   *  service). */
  function mount(settings: Record<string, boolean>): void {
    useSettings(settings);
    fixture = TestBed.createComponent(SudokuBoardComponent);
  }

  /** Clicks the cell at `index` (row-major) — its real tap path: in value
   *  mode with the default selected digit ('1'), that places a 1. */
  function tapCell(index: number): void {
    cellButtons(fixture)[index].click();
    fixture.detectChanges();
  }

  it('leaves the marks alone with notes off — the page is closed', () => {
    // notes off: the board never touches the marks. What the player wrote
    // before switching stays exactly as they left it — hidden but retained,
    // and the notes-off hint carries the reasoning as a chain instead, so no
    // hidden sets are needed.
    mount({});
    const puzzle = written(puzzleWith({}), 1, [40, 36, 4, 30, 8]);
    written(puzzle, 2, [36]); // a written 2 in the row — a different digit
    // r2c2 (index 20) stays blank — never written
    fixture.componentRef.setInput('cells', puzzle);
    fixture.detectChanges();

    tapCell(40); // r4c4: row 4, column 4, box r3–5 × c3–5

    expect(puzzle[4][4].value).toBe('1');
    // nothing is struck: the written 1s in the units stay written — the cell
    // itself, the row (r4c0), the column (r0c4), and the box (r3c3) ...
    expect(puzzle[4][4].possibleValues['1']).toBe(true);
    expect(puzzle[4][0].possibleValues['1']).toBe(true);
    expect(puzzle[0][4].possibleValues['1']).toBe(true);
    expect(puzzle[3][3].possibleValues['1']).toBe(true);
    // ... the written 2 is a different digit — it stays written too
    expect(puzzle[4][0].possibleValues['2']).toBe(true);
    // and a blank slot is never written into — r2c2 stays untouched
    expect(puzzle[2][2].possibleValues['1']).toBeNull();
  });

  it('strikes written marks with notes on when autoEliminate is on', () => {
    mount({ notesActive: true, autoEliminate: true });
    const puzzle = written(puzzleWith({}), 1, [36, 8]);
    fixture.componentRef.setInput('cells', puzzle);
    fixture.detectChanges();

    tapCell(40);

    expect(puzzle[4][4].value).toBe('1');
    // the written 1 in the row is struck; the one outside the units stays
    expect(puzzle[4][0].possibleValues['1']).toBe(false);
    expect(puzzle[0][8].possibleValues['1']).toBe(true);
  });

  it('leaves the written marks alone with notes on and autoEliminate off', () => {
    mount({ notesActive: true, autoEliminate: false });
    const puzzle = written(puzzleWith({}), 1, [36]);
    fixture.componentRef.setInput('cells', puzzle);
    fixture.detectChanges();

    tapCell(40);

    expect(puzzle[4][4].value).toBe('1');
    // the player maintains their own notes: nothing is struck for them
    expect(puzzle[4][0].possibleValues['1']).toBe(true);
  });

  it('cleans the sets retroactively when autoEliminate is switched on mid-game', async () => {
    mount({ notesActive: true, autoEliminate: false });
    const puzzle = written(puzzleWith({}), 1, [40, 36, 4, 30]);
    fixture.componentRef.setInput('cells', puzzle);
    fixture.detectChanges();

    tapCell(40); // place a 1 at r4c4 — the player's own notes: nothing struck
    expect(puzzle[4][0].possibleValues['1']).toBe(true);
    expect(markOf(fixture, 36, 1)?.classList.contains('struck')).toBe(false);

    // the player switches auto-removal on: the digit already placed never
    // fired an edit event, so the board re-runs the wholesale pass over it
    // (the constructor's effect). The settings write that triggered the
    // effect also dirtied this view — its template reads the settings — and
    // view effects run before the cell views refresh, so the cleaned sets
    // render in the same tick (no manual marking anywhere).
    TestBed.inject(AppSettings).update({ autoEliminate: true });
    await settle(fixture);

    // the written 1s in the units are struck: the cell itself, the row
    // (r4c0), the column (r0c4), and the box (r3c3) ...
    expect(puzzle[4][4].possibleValues['1']).toBe(false);
    expect(puzzle[4][0].possibleValues['1']).toBe(false);
    expect(puzzle[0][4].possibleValues['1']).toBe(false);
    expect(puzzle[3][3].possibleValues['1']).toBe(false);
    // ... and the re-render reached the screen: r4c0's written 1 now wears
    // the strike-through
    expect(markOf(fixture, 36, 1)?.classList.contains('struck')).toBe(true);
  });

  it('does not undo the removals when autoEliminate is switched off again', async () => {
    mount({ notesActive: true, autoEliminate: true });
    const puzzle = written(puzzleWith({}), 1, [36]);
    fixture.componentRef.setInput('cells', puzzle);
    fixture.detectChanges();

    tapCell(40); // notes on + auto-removal on: the written 1 leaves its units
    expect(puzzle[4][0].possibleValues['1']).toBe(false);

    TestBed.inject(AppSettings).update({ autoEliminate: false });
    await settle(fixture);

    // removals are deliberate and stay — switching the setting off only stops
    // future removals; the retroactive pass fires on off→on transitions only
    expect(puzzle[4][4].value).toBe('1');
    expect(puzzle[4][0].possibleValues['1']).toBe(false);
  });

  it('does not strike anything when a placed digit is cleared', () => {
    mount({ notesActive: true, autoEliminate: true });
    const puzzle = written(puzzleWith({}), 1, [36]);
    fixture.componentRef.setInput('cells', puzzle);
    fixture.detectChanges();

    tapCell(40); // place a 1 at r4c4 — its units' written 1s are struck
    tapCell(40); // press the same digit again: the value clears

    expect(puzzle[4][4].value).toBeNull();
    // the strikes were deliberate and stay: the 1 does not spring back
    expect(puzzle[4][0].possibleValues['1']).toBe(false);
  });

  it('does not auto-eliminate while entering clues (puzzle mode)', () => {
    mount({ notesActive: true, autoEliminate: true });
    const puzzle = written(puzzleWith({}), 1, [36]);
    fixture.componentRef.setInput('cells', puzzle);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    tapCell(40);

    expect(puzzle[4][4].value).toBe('1');
    // clue entry constructs a puzzle, it does not solve one: the marks stay
    expect(puzzle[4][0].possibleValues['1']).toBe(true);
  });

  it('strikes every placed digit\'s written marks when the board is replaced wholesale (a load)', () => {
    mount({ notesActive: true, autoEliminate: true });
    // the givens arrive with the player's written marks baked in: the 5 at
    // r0c0 was written in its own cell, its row (r0c4), its column (r4c0),
    // and its box (r2c2) — and, outside every unit, at r8c8
    const puzzle = written(puzzleWith({ '0,0': '5', '4,4': '7' }), 5, [0, 4, 36, 20, 80]);
    // the 7 at r4c4: written in its own cell and its box (r3c3); the 5's cell
    // keeps a written 7 (different row, column, and box)
    written(puzzle, 7, [40, 30, 0]);
    fixture.componentRef.setInput('cells', puzzle);
    fixture.detectChanges();

    // the givens never fire an edit event — the wholesale pass strikes their
    // digits' written marks in their units on the way in. The 5 at r0c0:
    // its own cell, its row, its column, and its box (r0–2 × c0–2) ...
    expect(puzzle[0][0].possibleValues['5']).toBe(false);
    expect(puzzle[0][4].possibleValues['5']).toBe(false);
    expect(puzzle[4][0].possibleValues['5']).toBe(false);
    expect(puzzle[2][2].possibleValues['5']).toBe(false);
    // ... and nothing outside them (r8c8: row 8, column 8, box 8)
    expect(puzzle[8][8].possibleValues['5']).toBe(true);
    // the 7 at r4c4: its own cell and its box (r3–5 × c3–5) ...
    expect(puzzle[4][4].possibleValues['7']).toBe(false);
    expect(puzzle[3][3].possibleValues['7']).toBe(false);
    // ... but the 5's cell keeps its written 7 (different row, column, and box)
    expect(puzzle[0][0].possibleValues['7']).toBe(true);
  });

  it('leaves the marks alone when the wholesale replacement happens in puzzle mode', () => {
    mount({ notesActive: true, autoEliminate: true });
    const puzzle = written(puzzleWith({ '0,0': '5' }), 5, [4]);
    fixture.componentRef.setInput('cells', puzzle);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    // clue entry constructs a puzzle, it does not solve one: the marks stay
    expect(puzzle[0][0].value).toBe('5');
    expect(puzzle[0][4].possibleValues['5']).toBe(true);
  });

  it('leaves the marks alone when the wholesale replacement happens with notes on and autoEliminate off', () => {
    mount({ notesActive: true, autoEliminate: false });
    const puzzle = written(puzzleWith({ '0,0': '5' }), 5, [4]);
    fixture.componentRef.setInput('cells', puzzle);
    fixture.detectChanges();

    // the player maintains their own notes: nothing is struck for them
    expect(puzzle[0][4].possibleValues['5']).toBe(true);
  });

  it('hides the pencil marks and disables the mode toggle with notes off', () => {
    mount({}); // the default
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();

    // no marks on screen: the board is paper-like
    expect(fixture.nativeElement.querySelector('.possible_value__container')).toBeNull();
    // and the value/notes toggle is dead — with a tooltip saying why
    const toggle = fixture.nativeElement.querySelector(
      '.value_selector__button:last-child',
    ) as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    expect(toggle.title).toContain('Notes are off');
  });

  it('shows the pencil marks and enables the toggle with notes on', () => {
    mount({ notesActive: true });
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();

    // every empty cell carries its blank mark grid — nine slots, ready for
    // the player's pencil
    const containers = fixture.nativeElement.querySelectorAll('.possible_value__container');
    expect(containers).toHaveLength(81);
    const toggle = fixture.nativeElement.querySelector(
      '.value_selector__button:last-child',
    ) as HTMLButtonElement;
    expect(toggle.disabled).toBe(false);
  });

  it('degrades a stale pencil-mode input to values while notes are off', () => {
    mount({}); // notes off
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.componentRef.setInput('inputMode', 'POSSIBLE_VALUES');
    fixture.detectChanges();

    // the cells behave in value mode: tapping places a digit, it does not
    // toggle a candidate (a pencil-mode tap would have left the value null)
    const puzzle = fixture.componentInstance.cells;
    tapCell(40);
    expect(puzzle[4][4].value).toBe('1');

    // and the mode toggle click is inert (belt to the disabled button's braces)
    const toggle = fixture.nativeElement.querySelector(
      '.value_selector__button:last-child',
    ) as HTMLButtonElement;
    toggle.click();
    fixture.detectChanges();
    expect(toggle.disabled).toBe(true);
  });

  it('hides the players pencil marks while a hint is up, and shows them again when it closes', () => {
    // every empty cell renders its mark grid — the struck marks are baked
    // into a freshly constructed puzzle, before the cells ever render
    // (gotcha 18). Notes must be active for the board to show them at all.
    mount({ notesActive: true });
    const puzzle = markedOff(puzzleWith({}), 5, [0, 4, 10]);
    fixture.componentRef.setInput('cells', puzzle);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.possible_value__container')).toHaveLength(81);

    // a hint on screen: the overlay draws, the marks hide
    fixture.componentRef.setInput('hint', visualizationStep());
    fixture.detectChanges();
    expect(root.querySelector('.hint__overlay')).not.toBeNull();
    expect(root.querySelectorAll('.possible_value__container')).toHaveLength(0);

    // the hint closes: the marks render again, untouched
    fixture.componentRef.setInput('hint', null);
    fixture.detectChanges();
    expect(root.querySelectorAll('.possible_value__container')).toHaveLength(81);
  });
});
