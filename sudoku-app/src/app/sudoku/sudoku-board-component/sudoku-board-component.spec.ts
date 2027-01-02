import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { SudokuBoardComponent } from './sudoku-board-component';
import { SudokuCellComponent } from './sudoku-cell-component/sudoku-cell-component';
import {
  CellValue,
  InputMode,
  ISudokuCell,
  IPossibleValues,
  SudokuPuzzle,
} from '../models/sudoku-models';
import { BOXES, COLS, ROWS, TechniqueStep } from '../domain/solver/board';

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

/** One wrong entry: r1c1 holds a 5 where the stored solution says 4. Every
 *  other cell carries no solution — nothing to compare against, nothing ever
 *  marked (a save the solve view could not derive). */
function wrongEntryPuzzle(): SudokuPuzzle {
  const puzzle = puzzleWith({ '0,0': '5' });
  puzzle[0][0].solution = '4';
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

describe('SudokuBoardComponent wrong-entry marking', () => {
  let fixture: ComponentFixture<SudokuBoardComponent>;

  beforeEach(async () => {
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

  function markedCells(): NodeListOf<Element> {
    return fixture.nativeElement.querySelectorAll('.conflicting');
  }

  it('marks wrong entries when markWrong is on', () => {
    fixture.componentRef.setInput('cells', wrongEntryPuzzle());
    fixture.componentRef.setInput('inputMode', 'VALUE');
    fixture.componentRef.setInput('markWrong', true);
    fixture.detectChanges();

    // the 5 where the solution says 4 wears the conflict tint (the cell
    // template binds `conflicting || wrong`)
    expect(markedCells()).toHaveLength(1);
    expect(cellComponents()[0].wrong).toBe(true);
    // every other cell carries no stored solution — nothing to compare
    // against, so nothing is ever marked
    expect(cellComponents()[80].wrong).toBe(false);
  });

  it('leaves the board unmarked when markWrong is off (the default)', () => {
    fixture.componentRef.setInput('cells', wrongEntryPuzzle());
    fixture.componentRef.setInput('inputMode', 'VALUE');
    // `markWrong` defaults to false: solving stays paper-like until the
    // player asks for the check
    fixture.detectChanges();

    expect(markedCells()).toHaveLength(0);
    expect(cellComponents().every((cell) => !cell.wrong)).toBe(true);
  });

  it('marks wrong entries the moment the input turns on mid-session', () => {
    // the settings toggle arriving while the board is on screen: no edit and
    // no wholesale replacement — the input change alone must revalidate
    fixture.componentRef.setInput('cells', wrongEntryPuzzle());
    fixture.componentRef.setInput('inputMode', 'VALUE');
    fixture.detectChanges();
    expect(markedCells()).toHaveLength(0);

    fixture.componentRef.setInput('markWrong', true);
    fixture.detectChanges();

    expect(markedCells()).toHaveLength(1);
  });

  it('revalidates when a cell reports an edit', () => {
    const puzzle = wrongEntryPuzzle();
    fixture.componentRef.setInput('cells', puzzle);
    fixture.componentRef.setInput('inputMode', 'VALUE');
    fixture.componentRef.setInput('markWrong', true);
    fixture.detectChanges();
    expect(markedCells()).toHaveLength(1);

    // the player corrects the entry to the solution: the mark must lift
    puzzle[0][0].value = '4';
    cellComponents()[0].edited.emit();
    fixture.detectChanges();

    expect(markedCells()).toHaveLength(0);

    // ... and a new wrong entry lands immediately (in-place mutation + the
    // edited emit — the same idiom the conflict tests use)
    puzzle[4][4].solution = '7';
    puzzle[4][4].value = '3';
    cellComponents()[40].edited.emit();
    fixture.detectChanges();

    expect(markedCells()).toHaveLength(1);
  });

  it('revalidates when the cells input is replaced wholesale (a reset)', () => {
    fixture.componentRef.setInput('cells', wrongEntryPuzzle());
    fixture.componentRef.setInput('inputMode', 'VALUE');
    fixture.componentRef.setInput('markWrong', true);
    fixture.detectChanges();
    expect(markedCells()).toHaveLength(1);

    // reset clears the player's entries (and every candidate grid): the wrong
    // mark goes with them
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();

    expect(markedCells()).toHaveLength(0);
  });
});

describe('SudokuBoardComponent edit events', () => {
  let fixture: ComponentFixture<SudokuBoardComponent>;

  beforeEach(async () => {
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
    await TestBed.configureTestingModule({
      imports: [SudokuBoardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SudokuBoardComponent);
  });

  it('draws nothing without a hint', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.hint__overlay')).toBeNull();
    expect(fixture.nativeElement.querySelector('.hint-target')).toBeNull();
  });

  it('draws rings, the unit shade, elimination lines, reasoning arrows and crosses, dots, and the hinted cell itself', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.componentRef.setInput('hint', visualizationStep());
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;

    // the pattern ring on cell 0 — the placement cell (4) is excluded from
    // the pattern rings even though the step lists it among them (both
    // single techniques do), and the placement's own filled ring is gone:
    // the keypad's suggested key is the answer surface now, and the cell
    // itself wears the target marker (the ring + ghost digit below) — the
    // overlay draws the reasoning art alone
    const rings = root.querySelectorAll('circle.hint__ring');
    expect(rings).toHaveLength(1);
    expect(rings[0].getAttribute('cx')).toBe('0.5');
    expect(rings[0].getAttribute('cy')).toBe('0.5');
    expect(rings[0].getAttribute('r')).toBe('0.4');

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

    // the placement's own ring and digit are gone — the overlay carries the
    // reasoning art alone
    expect(root.querySelector('.hint__place')).toBeNull();
    expect(root.querySelector('.hint__digit')).toBeNull();

    // ...and the hinted cell itself wears the target marker: the ring in the
    // hint channel (`.hint-target`) with the suggested value inside as a
    // ghost placeholder — the move the chain leads to, marked before the
    // player makes it. No other cell is marked.
    const targets = root.querySelectorAll('.hint-target');
    expect(targets).toHaveLength(1);
    expect(targets[0]).toBe(cellButtons(fixture)[4]);
    expect(targets[0].querySelector('.cell__hint')?.textContent).toBe('7');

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
    // the single-hint path draws the reasoning art alone too — no placement
    // ring or digit; the target marker lives on the cell itself
    expect(steps[0].querySelector('.hint__place')).toBeNull();
    const target = root.querySelector('.hint-target');
    expect(target).not.toBeNull();
    expect(target?.querySelector('.cell__hint')?.textContent).toBe('7');
  });
});

/**
 * The hint mode: while a hint that places a digit is on the board, the
 * keypad turns into the hint's answer surface — the suggested digit wears
 * the filled look PLUS the dashed border in the royalblue hint channel,
 * every other key is inert and dimmed, and pressing the suggested key
 * places the value on the hinted cell and emits `hintPlaced` (the solve
 * view advances the walkthrough from there). The pad returns to the
 * player's own surface the moment the hint closes or the chain leads to no
 * digit — and the hinted cell itself wears the target marker (the ring +
 * ghost digit), driven by the same suggestion the keypad answers from.
 */
describe('SudokuBoardComponent hint mode', () => {
  let fixture: ComponentFixture<SudokuBoardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SudokuBoardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SudokuBoardComponent);
  });

  /** The board with the hint up: a two-step chain whose payoff places 7 at
   *  cell 4 (r1c5) — the marker and the answer surface both follow it. */
  function withHintingBoard(): SudokuPuzzle {
    const puzzle = puzzleWith({});
    fixture.componentRef.setInput('cells', puzzle);
    fixture.componentRef.setInput('inputMode', 'VALUE');
    fixture.componentRef.setInput('hintChain', [chainStepB(), visualizationStep()]);
    fixture.detectChanges();
    return puzzle;
  }

  function keypad(): HTMLElement {
    return fixture.nativeElement.querySelector('.keypad__container') as HTMLElement;
  }

  function digitKey(value: CellValue): HTMLButtonElement {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.keypad__key'),
    ).find((key) => key.textContent?.trim() === value) as HTMLButtonElement;
  }

  it("turns the pad into the hint's answer surface only while a hint places a digit", () => {
    // no hint: the pad is the player's own surface
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();
    expect(keypad().classList.contains('hinting')).toBe(false);

    // a chain that places: the hinting channel is up, the suggested digit
    // wears the answer cue — filled PLUS the dashed border — in the hint
    // channel, and says what it does
    withHintingBoard();
    expect(keypad().classList.contains('hinting')).toBe(true);
    const suggested = digitKey('7');
    expect(suggested.classList.contains('suggested')).toBe(true);
    expect(suggested.classList.contains('filled')).toBe(true);
    expect(suggested.getAttribute('aria-label')).toBe('place 7');
    // nothing else on the pad is marked
    for (const key of Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.keypad__key'),
    )) {
      if (key !== suggested) {
        expect(key.classList.contains('suggested')).toBe(false);
        expect(key.classList.contains('filled')).toBe(false);
      }
    }

    // a chain that leads to no digit: the pad stays the player's own
    fixture.componentRef.setInput('hintChain', [chainStepB()]);
    fixture.detectChanges();
    expect(keypad().classList.contains('hinting')).toBe(false);
  });

  it('places the suggested digit on the hinted cell and advances — the plain edit path stays silent', () => {
    const puzzle = withHintingBoard();
    let placed = 0;
    let edited = 0;
    fixture.componentInstance.hintPlaced.subscribe(() => placed++);
    fixture.componentInstance.edited.subscribe(() => edited++);

    digitKey('7').click();
    fixture.detectChanges();

    // the value lands on the hinted cell — cell 4, r1c5 — through the
    // normal edit path (revalidation rides along)
    expect(puzzle[0][4].value).toBe('7');
    // and the hint's own emit rides: the solve view ADVANCES the walkthrough
    // from it. `edited` deliberately stays silent — the card's dismissal
    // listens to that, and an advancing hint must not close itself.
    expect(placed).toBe(1);
    expect(edited).toBe(0);
  });

  it('keeps every other key inert — digits, the eraser, and both toggles', () => {
    const puzzle = puzzleWith({});
    // an editable cell holding a value, far from the hint's target: the
    // eraser's would-be victim
    puzzle[0][0].value = '3';
    puzzle[0][0].readonly = false;
    fixture.componentRef.setInput('cells', puzzle);
    fixture.componentRef.setInput('inputMode', 'VALUE');
    fixture.componentRef.setInput('hintChain', [chainStepB(), visualizationStep()]);
    fixture.detectChanges();

    let placed = 0;
    fixture.componentInstance.hintPlaced.subscribe(() => placed++);

    // select the valued cell (cell mode: a tap only selects)
    cellButtons(fixture)[0].click();
    fixture.detectChanges();

    // a digit that is not the suggestion: inert
    digitKey('5').click();
    fixture.detectChanges();
    expect(puzzle[0][0].value).toBe('3');
    expect(puzzle[0][4].value).toBeNull();

    // the eraser: inert — the selected cell keeps its value
    (fixture.nativeElement.querySelector('.keypad__eraser') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(puzzle[0][0].value).toBe('3');

    // the Value/Notes toggle: inert — the pad stays in value mode
    (fixture.nativeElement.querySelector('.keypad__mode') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(keypad().classList.contains('notes')).toBe(false);

    // the Board/Cell toggle: inert — the session's mode is untouched
    (fixture.nativeElement.querySelector('.keypad__toggle') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(
      (fixture.nativeElement.querySelector('.keypad__toggle') as HTMLButtonElement).getAttribute(
        'aria-label',
      ),
    ).toBe('switch to board mode');

    expect(placed).toBe(0);
  });

  it('never overwrites the target — a cell that already holds a value stays as it is', () => {
    // the defensive guard: the suggestion targets an empty, editable cell —
    // a board that changed under the hint (the player filled the cell
    // themselves) is never overwritten
    const puzzle = puzzleWith({ '0,4': '3' });
    fixture.componentRef.setInput('cells', puzzle);
    fixture.componentRef.setInput('hint', visualizationStep()); // places 7 at cell 4
    fixture.detectChanges();

    let placed = 0;
    fixture.componentInstance.hintPlaced.subscribe(() => placed++);

    digitKey('7').click();
    fixture.detectChanges();

    expect(puzzle[0][4].value).toBe('3');
    expect(placed).toBe(0);
  });

  it('marks the hinted cell with the ring and the ghost — and only it, and only while the hint is up', () => {
    withHintingBoard();
    const root = fixture.nativeElement as HTMLElement;

    // exactly one target: the chain's payoff cell, ring + ghost digit
    const targets = root.querySelectorAll('.hint-target');
    expect(targets).toHaveLength(1);
    expect(targets[0]).toBe(cellButtons(fixture)[4]);
    expect(targets[0].querySelector('.cell__hint')?.textContent).toBe('7');

    // the hint closes: the marker goes with it — the pad back to the player
    fixture.componentRef.setInput('hintChain', []);
    fixture.componentRef.setInput('hint', null);
    fixture.detectChanges();
    expect(root.querySelectorAll('.hint-target')).toHaveLength(0);
    expect(root.querySelector('.cell__hint')).toBeNull();
  });

  it('rings the target without a ghost when the cell already holds a value', () => {
    const puzzle = puzzleWith({ '0,4': '3' });
    fixture.componentRef.setInput('cells', puzzle);
    fixture.componentRef.setInput('hint', visualizationStep());
    fixture.detectChanges();

    // the ring still marks the cell (the marker follows the suggestion), but
    // the ghost never renders over a placed value — the template's guard
    const target = fixture.nativeElement.querySelector('.hint-target');
    expect(target).not.toBeNull();
    expect(target.querySelector('.cell__hint')).toBeNull();
    expect(target.textContent).toContain('3');
  });
});

/**
 * The pencil-mark (notes) behaviour: notes are always on — every empty cell
 * carries its mark grid, the Value/Notes toggle lives on the keypad and is
 * always reachable, and the board NEVER touches the marks itself (no
 * auto-removal: writing a candidate and striking it through are the player's
 * explicit pencil acts). The one state that hides the marks is a hint on
 * screen — the overlay's own shapes represent every elimination independently
 * — and the one that hides the toggle is clue entry (puzzle mode).
 */
describe('SudokuBoardComponent pencil marks', () => {
  let fixture: ComponentFixture<SudokuBoardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SudokuBoardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SudokuBoardComponent);
  });

  /** Clicks the cell at `index` (row-major) — the real tap path. Cell mode
   *  (the default): the tap only selects, nothing is applied. */
  function tapCell(index: number): void {
    cellButtons(fixture)[index].click();
    fixture.detectChanges();
  }

  /** The keypad's digit key for `value` — the first nine `.keypad__key`s in
   *  DOM order. */
  function digitKey(value: CellValue): HTMLButtonElement {
    const keys = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      '.keypad__key',
    );
    return keys[Number(value) - 1];
  }

  it('shows the pencil marks and keeps the Value/Notes toggle live — notes are always on', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();

    // every empty cell carries its blank mark grid — nine slots, ready for
    // the player's pencil
    const containers = fixture.nativeElement.querySelectorAll('.possible_value__container');
    expect(containers).toHaveLength(81);
    // and the Value/Notes toggle lives on the keypad, enabled — the only
    // state that hides it is clue entry (see the puzzle-mode test below)
    const toggle = fixture.nativeElement.querySelector('.keypad__mode') as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.disabled).toBe(false);
  });

  it('the toggle switches to notes mode — a keypad digit key cycles the marks', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();

    // flip to notes mode through the toggle's real click path
    const toggle = fixture.nativeElement.querySelector('.keypad__mode') as HTMLButtonElement;
    toggle.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.inputMode).toBe('POSSIBLE_VALUES');

    // cell mode: select the cell, then the digit key writes the selected
    // digit's candidate — the paper cycle's first step; the cell's value
    // stays empty
    const puzzle = fixture.componentInstance.cells;
    tapCell(40);
    digitKey('1').click();
    fixture.detectChanges();
    expect(puzzle[4][4].value).toBeNull();
    expect(puzzle[4][4].possibleValues['1']).toBe(true);
  });

  it('hides the Value/Notes toggle while entering clues (puzzle mode)', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    // a puzzle is constructed, not solved: there is nothing to take notes on
    // — the template hides the toggle entirely
    expect(fixture.nativeElement.querySelector('.keypad__mode')).toBeNull();
  });

  it('hides the players pencil marks while a hint is up, and shows them again when it closes', () => {
    // every empty cell renders its mark grid — the struck marks are baked
    // into a freshly constructed puzzle, before the cells ever render
    // (gotcha 18)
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

/**
 * The keypad: the board's ONLY input surface (the key-bar is gone). Cell mode
 * (the default): a cell tap only selects (the ring) and the keys act on the
 * selected cell. Board mode: a key ARMS an action — a digit or the eraser —
 * and the next cell tap performs it. The Board/Cell toggle (`.keypad__toggle`)
 * flips between them; the Value/Notes toggle (`.keypad__mode`) hides while
 * entering clues (PUZZLE mode).
 */
describe('SudokuBoardComponent keypad', () => {
  let fixture: ComponentFixture<SudokuBoardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SudokuBoardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SudokuBoardComponent);
  });

  /** Sets up the board in the given input mode — the keypad always shows
   *  (it is the board's only input surface now). */
  function showKeypad(puzzle: SudokuPuzzle = puzzleWith({}), inputMode: InputMode = 'VALUE'): void {
    fixture.componentRef.setInput('cells', puzzle);
    fixture.componentRef.setInput('inputMode', inputMode);
    fixture.detectChanges();
  }

  /** Clicks the cell at `index` (row-major) — the real tap path, never a
   *  mutation (gotcha 18). Cell mode (the default): a select-only tap. */
  function tapCell(index: number): void {
    cellButtons(fixture)[index].click();
    fixture.detectChanges();
  }

  function cellButton(index: number): HTMLButtonElement {
    return cellButtons(fixture)[index];
  }

  /** The keypad's keys in DOM order: the 9 digit keys, the eraser, the
   *  Value/Notes mode toggle (hidden in PUZZLE mode), and the Board/Cell
   *  toggle — all wear `.keypad__key`. */
  function keys(): HTMLButtonElement[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.keypad__key'),
    );
  }

  function digitKey(value: CellValue): HTMLButtonElement {
    return keys()[Number(value) - 1];
  }

  function eraserKey(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('.keypad__eraser') as HTMLButtonElement;
  }

  function modeKey(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('.keypad__mode') as HTMLButtonElement;
  }

  function toggleKey(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('.keypad__toggle') as HTMLButtonElement;
  }

  /** Flips the board into board mode through the toggle's real click path. */
  function enableBoardMode(): void {
    toggleKey().click();
    fixture.detectChanges();
  }

  it('the keypad is the board\'s only input surface — the key-bar is gone', () => {
    showKeypad();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.keypad__container')).not.toBeNull();
    // the classic key-bar — the digits plus the pencil toggle — is gone for
    // good: the keypad is the only input surface, in every mode
    expect(root.querySelector('.value_selector__container')).toBeNull();
  });

  it('carries 12 keys in value mode — 9 digits, the eraser, Value/Notes, Board/Cell', () => {
    showKeypad();
    expect(keys()).toHaveLength(12);
  });

  it('hides the Value/Notes toggle in puzzle mode — 11 keys', () => {
    // a puzzle is constructed, not solved: there is nothing to take notes on,
    // so the mode toggle hides and the actions redistribute
    showKeypad(puzzleWith({}), 'PUZZLE');
    expect(fixture.nativeElement.querySelector('.keypad__mode')).toBeNull();
    expect(keys()).toHaveLength(11);
  });

  // — cell mode (the default): a tap only selects, the keys act — —

  it('a tap only selects — the ring follows the tap, nothing is applied', () => {
    showKeypad();
    const edited = vi.fn();
    const clicked = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);
    fixture.componentInstance.clicked.subscribe(clicked);

    tapCell(40);

    // the ring marks the selected cell — and only it
    expect(cellButton(40).classList.contains('focused')).toBe(true);
    expect(cellButton(41).classList.contains('focused')).toBe(false);
    // the tap applied nothing: in cell mode the cells are select-only — the
    // keypad keys are the only input path
    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
    expect(edited).not.toHaveBeenCalled();
    // the touch itself is announced (the solve view closes its hint card
    // on it — a cell-mode tap counts as a touch of the puzzle)
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('tapping another cell moves the ring', () => {
    showKeypad();
    tapCell(40);
    tapCell(9);
    expect(cellButton(40).classList.contains('focused')).toBe(false);
    expect(cellButton(9).classList.contains('focused')).toBe(true);
  });

  it('the digit key places the selected cell\'s digit — and announces the edit', () => {
    showKeypad();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);
    digitKey('5').click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBe('5');
    // the same revalidation + emit path a key-bar tap produces
    expect(edited).toHaveBeenCalledTimes(1);
    // the key mirrors the cell's value — the filled look
    expect(digitKey('5').classList.contains('filled')).toBe(true);
  });

  it('pressing the cell\'s own digit again toggles it off', () => {
    showKeypad();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);
    digitKey('5').click();
    fixture.detectChanges();
    digitKey('5').click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
    expect(edited).toHaveBeenCalledTimes(2);
    expect(digitKey('5').classList.contains('filled')).toBe(false);
  });

  it('the eraser clears the selected cell\'s value', () => {
    // an editable cell carrying a value — the player's own entry, baked in
    // before the cells ever render (gotcha 18)
    const puzzle = puzzleWith({});
    puzzle[4][4].value = '5';
    showKeypad(puzzle);
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);
    eraserKey().click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
    expect(edited).toHaveBeenCalledTimes(1);
  });

  it('the eraser on an empty cell is silent', () => {
    showKeypad();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);
    eraserKey().click();
    fixture.detectChanges();

    expect(edited).not.toHaveBeenCalled();
  });

  it('the key of the selected cell\'s value wears the filled look', () => {
    showKeypad(puzzleWith({ '4,4': '7' }));
    tapCell(40);
    expect(digitKey('7').classList.contains('filled')).toBe(true);
    expect(digitKey('3').classList.contains('filled')).toBe(false);
  });

  it('the keys are inert without a selection', () => {
    showKeypad();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    digitKey('5').click();
    eraserKey().click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
    expect(edited).not.toHaveBeenCalled();
  });

  it('the keys are inert on a given — a readonly cell is not the player\'s to edit', () => {
    showKeypad(puzzleWith({ '4,4': '7' }));
    // the tap still selects (and rings) a given — it just applies nothing
    tapCell(40);
    expect(cellButton(40).classList.contains('focused')).toBe(true);

    digitKey('3').click();
    eraserKey().click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBe('7');
  });

  it('the keypad\'s mode toggle drives the board\'s input mode', () => {
    showKeypad();

    modeKey().click();
    fixture.detectChanges();
    expect(fixture.componentInstance.inputMode).toBe('POSSIBLE_VALUES');
    const container = fixture.nativeElement.querySelector('.keypad__container');
    expect(container.classList.contains('notes')).toBe(true);

    modeKey().click();
    fixture.detectChanges();
    expect(fixture.componentInstance.inputMode).toBe('VALUE');
  });

  it('notes mode: the digit keys walk the paper cycle — and emit nothing', () => {
    showKeypad();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);
    modeKey().click();
    fixture.detectChanges();

    const mark = (): boolean | null => fixture.componentInstance.cells[4][4].possibleValues['3'];

    // write
    digitKey('3').click();
    fixture.detectChanges();
    expect(mark()).toBe(true);
    expect(digitKey('3').classList.contains('filled')).toBe(true);
    expect(digitKey('3').classList.contains('struck')).toBe(false);

    // strike
    digitKey('3').click();
    fixture.detectChanges();
    expect(mark()).toBe(false);
    expect(digitKey('3').classList.contains('filled')).toBe(true);
    expect(digitKey('3').classList.contains('struck')).toBe(true);

    // erase
    digitKey('3').click();
    fixture.detectChanges();
    expect(mark()).toBeNull();
    expect(digitKey('3').classList.contains('filled')).toBe(false);
    expect(digitKey('3').classList.contains('struck')).toBe(false);

    // candidates are never validated: no edit is announced at any step
    expect(edited).not.toHaveBeenCalled();
  });

  it('notes mode: the eraser blanks every one of the cell\'s candidates', () => {
    // the cell's pencil work baked in before it ever renders (gotcha 18):
    // 3 written, 5 struck
    const puzzle = puzzleWith({});
    puzzle[4][4].possibleValues['3'] = true;
    puzzle[4][4].possibleValues['5'] = false;
    showKeypad(puzzle);
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);
    modeKey().click();
    fixture.detectChanges();

    eraserKey().click();
    fixture.detectChanges();

    for (const value of ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as CellValue[]) {
      expect(fixture.componentInstance.cells[4][4].possibleValues[value]).toBeNull();
    }
    // and no key wears a mark look any more
    expect(digitKey('3').classList.contains('filled')).toBe(false);
    expect(digitKey('5').classList.contains('struck')).toBe(false);
    // blanking candidates is a pencil act: no edit is announced
    expect(edited).not.toHaveBeenCalled();
  });

  it('a done digit renders dulled — but stays pressable', () => {
    // all nine 5s placed on the board (row 0, baked in before render —
    // gotcha 18): the keypad's 5 key is done
    const puzzle = puzzleWith({});
    for (let col = 0; col < 9; col++) {
      puzzle[0][col].value = '5';
    }
    showKeypad(puzzle);

    const five = digitKey('5');
    expect(five.classList.contains('done')).toBe(true);
    expect(digitKey('3').classList.contains('done')).toBe(false);
    // dulled, never disabled: the board's state is the player's to correct
    expect(five.disabled).toBe(false);

    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);
    tapCell(40);
    five.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBe('5');
    expect(edited).toHaveBeenCalledTimes(1);
  });

  it('the done set refreshes on a wholesale replacement', () => {
    // eight 5s: not done yet
    const eight = puzzleWith({});
    for (let col = 0; col < 8; col++) {
      eight[0][col].value = '5';
    }
    showKeypad(eight);
    expect(digitKey('5').classList.contains('done')).toBe(false);

    // the ninth lands: the key turns done — the recompute rides the input
    // change, the same pass every other wholesale replacement triggers
    const nine = puzzleWith({});
    for (let col = 0; col < 9; col++) {
      nine[0][col].value = '5';
    }
    fixture.componentRef.setInput('cells', nine);
    fixture.detectChanges();
    expect(digitKey('5').classList.contains('done')).toBe(true);
  });

  // — the selected value follows the cell (cell mode): a valued cell makes
  //   its value the selected value, the board's bold idiom following — —

  it('cell mode: tapping a valued cell makes its value the selected value — the bold idiom follows', () => {
    // two 7s in different rows, columns, and boxes — no conflict between
    // them, so both simply wear the idiom once the value is selected
    const puzzle = puzzleWith({ '4,4': '7', '2,1': '7', '0,0': '3' });
    showKeypad(puzzle);

    tapCell(40);

    // every cell holding the selected value wears the bold `.selected`
    // idiom — the tapped cell and its twin; a different value's cell does not
    expect(cellButton(40).classList.contains('selected')).toBe(true);
    expect(cellButton(19).classList.contains('selected')).toBe(true);
    expect(cellButton(0).classList.contains('selected')).toBe(false);
  });

  it('highlightNumbers off: the value-match echo goes quiet — the ring, the keypad\'s filled look, and the value itself stay', () => {
    const puzzle = puzzleWith({ '4,4': '7', '2,1': '7' });
    fixture.componentRef.setInput('highlightNumbers', false);
    showKeypad(puzzle);

    tapCell(40);

    // the echo is off: no cell wears the bold idiom…
    expect(cellButton(40).classList.contains('selected')).toBe(false);
    expect(cellButton(19).classList.contains('selected')).toBe(false);
    // …but the selection ring still follows the tap…
    expect(cellButton(40).classList.contains('focused')).toBe(true);
    // …and the keypad's filled look still mirrors the selection — a separate
    // surface, whatever the flag says
    expect(digitKey('7').classList.contains('filled')).toBe(true);

    // the selected value is still functional: keys act on the selection as
    // usual — an empty cell takes the digit it's given
    tapCell(80);
    digitKey('5').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.cells[8][8].value).toBe('5');

    // the flag is a live input: turning it back on brings the echo back —
    // the placed 5 is the selected value now, and its cell wears the idiom
    fixture.componentRef.setInput('highlightNumbers', true);
    fixture.detectChanges();
    expect(cellButton(80).classList.contains('selected')).toBe(true);
  });

  it('cell mode: a value placed with the keypad becomes the selected value', () => {
    // the player's own 5, baked in before the cells ever render (gotcha 18)
    const puzzle = puzzleWith({});
    puzzle[0][0].value = '5';
    showKeypad(puzzle);

    tapCell(40);
    digitKey('5').click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBe('5');
    // the digit that just landed is the selected value — both cells holding
    // it wear the bold idiom
    expect(cellButton(40).classList.contains('selected')).toBe(true);
    expect(cellButton(0).classList.contains('selected')).toBe(true);
  });

  it('cell mode: toggling a value off leaves the selected value where it was', () => {
    const puzzle = puzzleWith({});
    puzzle[0][0].value = '5';
    showKeypad(puzzle);

    tapCell(40);
    digitKey('5').click();
    fixture.detectChanges();
    digitKey('5').click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
    // the toggle-off cleared the cell's bold — but a clear is not a set: the
    // selected value is still 5, and the twin cell keeps the idiom
    expect(cellButton(40).classList.contains('selected')).toBe(false);
    expect(cellButton(0).classList.contains('selected')).toBe(true);
  });

  it('puzzle mode: tapping a given clue makes its digit the selected value', () => {
    showKeypad(puzzleWith({ '4,4': '7', '2,1': '7' }), 'PUZZLE');

    tapCell(40);

    expect(cellButton(40).classList.contains('selected')).toBe(true);
    expect(cellButton(19).classList.contains('selected')).toBe(true);
  });

  // — board mode: a key ARMS an action, the next cell tap performs it — —

  it('the Board/Cell toggle flips the mode and announces it — icon-only, no on-look', () => {
    showKeypad();
    const changes: boolean[] = [];
    fixture.componentInstance.boardModeChange.subscribe((value) => changes.push(value));

    expect(fixture.componentInstance.boardMode).toBe(false);
    const iconBefore = toggleKey().innerHTML;

    toggleKey().click();
    fixture.detectChanges();
    expect(fixture.componentInstance.boardMode).toBe(true);
    expect(changes).toEqual([true]);
    // the toggle carries no on-state class of its own — the icon swap
    // (table-cells ↔ crosshairs) is what signals board mode — and says
    // what the next press does
    expect(toggleKey().innerHTML).not.toBe(iconBefore);
    expect(toggleKey().getAttribute('aria-label')).toBe('switch to cell mode');

    toggleKey().click();
    fixture.detectChanges();
    expect(fixture.componentInstance.boardMode).toBe(false);
    expect(changes).toEqual([true, false]);
    expect(toggleKey().innerHTML).toBe(iconBefore);
  });

  it('a digit key arms the digit — the key mirrors it, nothing is applied yet', () => {
    showKeypad();
    enableBoardMode();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    // the default arm is the digit 1 — the pad echoes it from the first render
    expect(digitKey('1').classList.contains('filled')).toBe(true);

    digitKey('5').click();
    fixture.detectChanges();

    // the arm moved to 5 — the pad echoes the ARMED digit, not a cell's state
    expect(digitKey('5').classList.contains('filled')).toBe(true);
    expect(digitKey('1').classList.contains('filled')).toBe(false);

    // no cell changed, no edit announced — the arm waits for a tap
    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
    expect(edited).not.toHaveBeenCalled();
  });

  it('a cell tap performs the armed action — and rings the cell', () => {
    showKeypad();
    enableBoardMode();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    digitKey('5').click();
    fixture.detectChanges();
    tapCell(40);

    expect(fixture.componentInstance.cells[4][4].value).toBe('5');
    // the same revalidation + emit path a cell-mode edit produces
    expect(edited).toHaveBeenCalledTimes(1);
    // the tap rings the cell too — selection follows every tap, both modes
    expect(cellButton(40).classList.contains('focused')).toBe(true);
  });

  it('board mode: tapping a valued cell does not move the arm', () => {
    // a readonly given carrying a 3, far from the tap target
    const puzzle = puzzleWith({ '1,1': '3' });
    showKeypad(puzzle);
    enableBoardMode();
    digitKey('7').click();
    fixture.detectChanges();

    tapCell(10); // the given 3 — readonly, the tap applies nothing

    // the pad still echoes the ARMED digit: a tap selects and rings, but in
    // board mode the selected value is the arm, and only the keypad moves it
    expect(digitKey('7').classList.contains('filled')).toBe(true);
    expect(digitKey('3').classList.contains('filled')).toBe(false);
    expect(cellButton(10).classList.contains('focused')).toBe(true);
  });

  it('the arm persists across taps — every cell takes the armed digit', () => {
    showKeypad();
    enableBoardMode();
    digitKey('7').click();
    fixture.detectChanges();

    tapCell(40);
    tapCell(9);

    expect(fixture.componentInstance.cells[4][4].value).toBe('7');
    expect(fixture.componentInstance.cells[1][0].value).toBe('7');
    // the ring moved to the last tapped cell
    expect(cellButton(9).classList.contains('focused')).toBe(true);
  });

  it('the eraser arms and disarms — and a digit key disarms it', () => {
    showKeypad();
    enableBoardMode();

    eraserKey().click();
    fixture.detectChanges();
    expect(eraserKey().classList.contains('armed')).toBe(true);
    // the armed digit steps aside with it: no key is filled while the
    // eraser holds the arm — the default digit arm (1) is suspended
    expect(digitKey('1').classList.contains('filled')).toBe(false);

    // pressing it again disarms — back to the digit
    eraserKey().click();
    fixture.detectChanges();
    expect(eraserKey().classList.contains('armed')).toBe(false);
    // the digit arm comes back — suspended, not erased
    expect(digitKey('1').classList.contains('filled')).toBe(true);

    // arm it again, then a digit key: the two never hold together
    eraserKey().click();
    fixture.detectChanges();
    digitKey('5').click();
    fixture.detectChanges();
    expect(eraserKey().classList.contains('armed')).toBe(false);
    expect(digitKey('5').classList.contains('filled')).toBe(true);
  });

  it('board mode: the armed eraser suspends the digit arm — no key is filled', () => {
    showKeypad();
    enableBoardMode();
    digitKey('7').click();
    fixture.detectChanges();
    expect(digitKey('7').classList.contains('filled')).toBe(true);

    eraserKey().click();
    fixture.detectChanges();
    // the digit arm is suspended while the eraser holds it: the pad shows
    // no filled key, and the eraser itself wears its thicker border
    expect(eraserKey().classList.contains('armed')).toBe(true);
    expect(digitKey('7').classList.contains('filled')).toBe(false);

    // disarming brings the arm back — suspended, not erased
    eraserKey().click();
    fixture.detectChanges();
    expect(digitKey('7').classList.contains('filled')).toBe(true);
  });

  it('the armed eraser erases the tapped cell\'s value — and announces the edit', () => {
    // an editable cell carrying a value — the player's own entry, baked in
    // before the cells ever render (gotcha 18)
    const puzzle = puzzleWith({});
    puzzle[4][4].value = '5';
    showKeypad(puzzle);
    enableBoardMode();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    eraserKey().click();
    fixture.detectChanges();
    tapCell(40);

    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
    expect(edited).toHaveBeenCalledTimes(1);
  });

  it('board mode, notes: the armed eraser blanks the tapped cell\'s candidates — silently', () => {
    // the cell's pencil work baked in before it ever renders (gotcha 18):
    // 3 written, 5 struck
    const puzzle = puzzleWith({});
    puzzle[4][4].possibleValues['3'] = true;
    puzzle[4][4].possibleValues['5'] = false;
    showKeypad(puzzle);
    enableBoardMode();
    modeKey().click();
    fixture.detectChanges();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    eraserKey().click();
    fixture.detectChanges();
    tapCell(40);

    for (const value of ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as CellValue[]) {
      expect(fixture.componentInstance.cells[4][4].possibleValues[value]).toBeNull();
    }
    // blanking candidates is a pencil act: no edit is announced
    expect(edited).not.toHaveBeenCalled();
  });

  it('board mode, notes: the armed digit cycles the tapped cell\'s candidates', () => {
    showKeypad();
    enableBoardMode();
    modeKey().click();
    fixture.detectChanges();

    digitKey('3').click();
    fixture.detectChanges();

    const mark = (): boolean | null => fixture.componentInstance.cells[4][4].possibleValues['3'];
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    // write, strike, erase — the paper cycle, one tap per step
    tapCell(40);
    expect(mark()).toBe(true);
    tapCell(40);
    expect(mark()).toBe(false);
    tapCell(40);
    expect(mark()).toBeNull();

    // candidates are never validated: no edit is announced at any step
    expect(edited).not.toHaveBeenCalled();
  });

  it('board mode never strikes a key — the arm is a digit, not a cell\'s state', () => {
    // r4c4's 5 is struck (baked in before render — gotcha 18), but there is
    // no target cell to mirror a strike from: the pad mirrors the ARM alone
    const puzzle = markedOff(puzzleWith({}), 5, [40]);
    showKeypad(puzzle);
    enableBoardMode();
    modeKey().click();
    fixture.detectChanges();

    digitKey('3').click();
    fixture.detectChanges();

    expect(digitKey('3').classList.contains('filled')).toBe(true);
    expect(digitKey('5').classList.contains('struck')).toBe(false);
  });

  it('board mode: a given is still protected — the armed digit cannot overwrite it', () => {
    showKeypad(puzzleWith({ '4,4': '7' }));
    enableBoardMode();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    digitKey('3').click();
    fixture.detectChanges();
    tapCell(40);

    expect(fixture.componentInstance.cells[4][4].value).toBe('7');
    expect(edited).not.toHaveBeenCalled();
  });

  it('the Board/Cell toggle flip clears a stale arm', () => {
    showKeypad();
    enableBoardMode();
    eraserKey().click();
    fixture.detectChanges();
    expect(eraserKey().classList.contains('armed')).toBe(true);

    // flip back to cell mode: the eraser's arm never survives the round trip
    toggleKey().click();
    fixture.detectChanges();
    expect(fixture.componentInstance.boardMode).toBe(false);
    expect(eraserKey().classList.contains('armed')).toBe(false);
  });

  // — puzzle mode: clue entry through the same keypad — —

  it('a digit key enters the clue — readonly bookkeeping, toggle-off un-gives', () => {
    showKeypad(puzzleWith({}), 'PUZZLE');
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);
    digitKey('5').click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBe('5');
    // a placed digit IS a given — the entry state
    expect(fixture.componentInstance.cells[4][4].readonly).toBe(true);
    expect(edited).toHaveBeenCalledTimes(1);

    // the cell's own digit again toggles it off — the un-give
    digitKey('5').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
    expect(fixture.componentInstance.cells[4][4].readonly).toBe(false);
    expect(edited).toHaveBeenCalledTimes(2);
  });

  it('the eraser clears the clue and un-readonlys it', () => {
    showKeypad(puzzleWith({ '4,4': '7' }), 'PUZZLE');
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);
    eraserKey().click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
    // the leave-empty bookkeeping: a cleared clue is no longer a given
    expect(fixture.componentInstance.cells[4][4].readonly).toBe(false);
    expect(edited).toHaveBeenCalledTimes(1);
  });

  it('board mode: the armed digit lands as a clue on the tapped cell', () => {
    showKeypad(puzzleWith({}), 'PUZZLE');
    enableBoardMode();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    digitKey('5').click();
    fixture.detectChanges();
    tapCell(40);

    expect(fixture.componentInstance.cells[4][4].value).toBe('5');
    // the tap's PUZZLE path makes the placed digit a given, exactly like the
    // keypad's own cell-mode entry
    expect(fixture.componentInstance.cells[4][4].readonly).toBe(true);
    expect(edited).toHaveBeenCalledTimes(1);
  });

  it('board mode: the armed eraser un-gives the tapped clue', () => {
    showKeypad(puzzleWith({ '4,4': '7' }), 'PUZZLE');
    enableBoardMode();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    eraserKey().click();
    fixture.detectChanges();
    tapCell(40);

    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
    expect(fixture.componentInstance.cells[4][4].readonly).toBe(false);
    expect(edited).toHaveBeenCalledTimes(1);
  });

  // — check mode: the keypad IS a flagged clue's check surface (gotcha 16) — —

  /** A flagged clue on the clue-entry board: r4c4's 7 weakly read, the
   *  runner-up 3 recorded behind it. */
  function flaggedPuzzle(): SudokuPuzzle {
    const puzzle = puzzleWith({ '4,4': '7' });
    puzzle[4][4].needsCheck = true;
    puzzle[4][4].checkCandidates = ['7', '3'];
    return puzzle;
  }

  function keypadContainer(): HTMLElement {
    return fixture.nativeElement.querySelector('.keypad__container') as HTMLElement;
  }

  it('a bare tap on a flagged clue only selects it — the pad turns into its check surface', () => {
    showKeypad(flaggedPuzzle(), 'PUZZLE');
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);

    // the old floating picker is gone: the keypad container turns into the
    // check surface (`checking`), and the tap itself is select-only — the
    // guess, the flag and the suggestions all stand (a wrong readonly clue
    // is the worst scan failure)
    expect(keypadContainer().classList.contains('checking')).toBe(true);
    expect(fixture.componentInstance.cells[4][4].value).toBe('7');
    expect(fixture.componentInstance.cells[4][4].readonly).toBe(true);
    expect(fixture.componentInstance.cells[4][4].needsCheck).toBe(true);
    expect(edited).not.toHaveBeenCalled();

    // the guess key wears the filled look — mirrored from the CELL's own
    // value, not the arm — and the runner-up the dashed border
    expect(digitKey('7').classList.contains('filled')).toBe(true);
    expect(digitKey('3').classList.contains('suggested')).toBe(true);
    expect(digitKey('5').classList.contains('filled')).toBe(false);
    expect(digitKey('5').classList.contains('suggested')).toBe(false);

    // the unconfirmed guess never drives the value-match echo: the cell's
    // value is not the selected value, so no cell echoes it bold
    expect(cellButton(40).classList.contains('selected')).toBe(false);

    // the keys say what they do on the check surface
    expect(digitKey('7').getAttribute('aria-label')).toBe('keep 7');
    expect(digitKey('3').getAttribute('aria-label')).toBe('3, runner-up');
    expect(digitKey('5').getAttribute('aria-label')).toBe('enter 5');
    expect(eraserKey().getAttribute('aria-label')).toBe('leave the cell empty');
  });

  it('a check-mode digit key is an explicit answer — it lands as a given and spends the flag', () => {
    showKeypad(flaggedPuzzle(), 'PUZZLE');
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);
    digitKey('3').click(); // the runner-up — a correction
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBe('3');
    expect(fixture.componentInstance.cells[4][4].readonly).toBe(true);
    // the flag and its suggestions are spent with the answer — and check
    // mode dissolves with them
    expect(fixture.componentInstance.cells[4][4].needsCheck).toBe(false);
    expect(fixture.componentInstance.cells[4][4].checkCandidates).toBeUndefined();
    expect(keypadContainer().classList.contains('checking')).toBe(false);
    expect(edited).toHaveBeenCalledTimes(1);
  });

  it('keeping the scan\'s guess is an answer too — the flag is spent, the clue stands', () => {
    showKeypad(flaggedPuzzle(), 'PUZZLE');
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);
    digitKey('7').click(); // the guess itself — keep it
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBe('7');
    expect(fixture.componentInstance.cells[4][4].readonly).toBe(true);
    expect(fixture.componentInstance.cells[4][4].needsCheck).toBe(false);
    expect(edited).toHaveBeenCalledTimes(1);
  });

  it('the check-mode eraser is the single Empty button — the cell lands empty, un-given', () => {
    showKeypad(flaggedPuzzle(), 'PUZZLE');
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    tapCell(40);
    eraserKey().click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
    expect(fixture.componentInstance.cells[4][4].readonly).toBe(false);
    expect(fixture.componentInstance.cells[4][4].needsCheck).toBe(false);
    expect(fixture.componentInstance.cells[4][4].checkCandidates).toBeUndefined();
    expect(edited).toHaveBeenCalledTimes(1);
  });

  it('board mode: armed actions never reach a flagged clue — the keypad answers in its place', () => {
    showKeypad(flaggedPuzzle(), 'PUZZLE');
    enableBoardMode();
    const edited = vi.fn();
    fixture.componentInstance.edited.subscribe(edited);

    // arm the eraser, then tap the flagged clue: the tap only selects — the
    // armed action never executes on a flagged cell (gotcha 16), and the
    // eraser's arm is visually suspended while the pad checks
    eraserKey().click();
    fixture.detectChanges();
    tapCell(40);
    expect(fixture.componentInstance.cells[4][4].value).toBe('7');
    expect(fixture.componentInstance.cells[4][4].needsCheck).toBe(true);
    expect(edited).not.toHaveBeenCalled();
    expect(eraserKey().classList.contains('armed')).toBe(false);

    // a digit key on the check surface is an ANSWER, not an arm — it lands
    // on the selected flagged cell right away, in board mode as well
    digitKey('3').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.cells[4][4].value).toBe('3');
    expect(fixture.componentInstance.cells[4][4].needsCheck).toBe(false);
    expect(edited).toHaveBeenCalledTimes(1);
  });

  it('check mode dissolves when the selection moves — the pad is the pad again', () => {
    showKeypad(flaggedPuzzle(), 'PUZZLE');

    tapCell(40);
    expect(keypadContainer().classList.contains('checking')).toBe(true);

    // the selection moves to an unflagged neighbour: the pad drops the check
    // channel — no filled guess, no dashed runner-up, the plain labels back
    tapCell(41);
    expect(keypadContainer().classList.contains('checking')).toBe(false);
    expect(digitKey('7').classList.contains('filled')).toBe(false);
    expect(digitKey('3').classList.contains('suggested')).toBe(false);
    expect(digitKey('7').getAttribute('aria-label')).toBeNull();
    expect(eraserKey().getAttribute('aria-label')).toBe('erase');
  });

  it('a flagged cell with no guess — ink but unreadable — has no filled key; the runner-up still suggests', () => {
    // the recognizer saw ink it could not read: no guess to echo, only the
    // runner-up behind the flag (the cell component's own picker-free spec
    // covers the tap; here the pad's shapes)
    const puzzle = puzzleWith({});
    puzzle[4][4].needsCheck = true;
    puzzle[4][4].checkCandidates = ['3'];
    showKeypad(puzzle, 'PUZZLE');

    tapCell(40);

    expect(digitKey('3').classList.contains('suggested')).toBe(true);
    expect(digitKey('3').getAttribute('aria-label')).toBe('3, runner-up');
    // no key echoes a guess — the cell holds none
    for (const value of ['1', '2', '4', '5', '6', '7', '8', '9'] as CellValue[]) {
      expect(digitKey(value).classList.contains('filled')).toBe(false);
    }

    // Empty still spends the flag: the cell was already empty, but the
    // leave-empty bookkeeping runs and the flag goes with it
    eraserKey().click();
    fixture.detectChanges();
    expect(fixture.componentInstance.cells[4][4].needsCheck).toBe(false);
    expect(fixture.componentInstance.cells[4][4].value).toBeNull();
  });

  it('a legacy flagged save (no suggestions) still checks — the guess echoes, every key is an answer', () => {
    // saved games from before checkCandidates existed flag cells without
    // suggestions: the guess still echoes (the cell's own value) and every
    // key is a plain answer
    const puzzle = puzzleWith({ '4,4': '7' });
    puzzle[4][4].needsCheck = true;
    showKeypad(puzzle, 'PUZZLE');

    tapCell(40);

    expect(digitKey('7').classList.contains('filled')).toBe(true);
    expect(digitKey('7').getAttribute('aria-label')).toBe('keep 7');
    expect(digitKey('3').classList.contains('suggested')).toBe(false);
    expect(digitKey('3').getAttribute('aria-label')).toBe('enter 3');

    digitKey('5').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.cells[4][4].value).toBe('5');
    expect(fixture.componentInstance.cells[4][4].needsCheck).toBe(false);
  });
});
