import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { SudokuBoardComponent } from './sudoku-board-component';
import { SudokuCellComponent } from './sudoku-cell-component/sudoku-cell-component';
import { CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../models/sudoku-models';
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
 * The pencil-mark (notes) behaviour: notes are always on — every empty cell
 * carries its mark grid, the value/notes toggle is always reachable, and the
 * board NEVER touches the marks itself (no auto-removal: writing a candidate
 * and striking it through are the player's explicit pencil acts). The one
 * state that hides the marks is a hint on screen — the overlay's own shapes
 * represent every elimination independently — and the one that disables the
 * toggle is clue entry (puzzle mode).
 */
describe('SudokuBoardComponent pencil marks', () => {
  let fixture: ComponentFixture<SudokuBoardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SudokuBoardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SudokuBoardComponent);
  });

  /** Clicks the cell at `index` (row-major) — its real tap path: in value
   *  mode with the default selected digit ('1'), that places a 1. */
  function tapCell(index: number): void {
    cellButtons(fixture)[index].click();
    fixture.detectChanges();
  }

  it('shows the pencil marks and enables the mode toggle — notes are always on', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();

    // every empty cell carries its blank mark grid — nine slots, ready for
    // the player's pencil
    const containers = fixture.nativeElement.querySelectorAll('.possible_value__container');
    expect(containers).toHaveLength(81);
    // and the value/notes toggle is live — the only state that disables it
    // is clue entry (see the puzzle-mode test below)
    const toggle = fixture.nativeElement.querySelector(
      '.value_selector__button:last-child',
    ) as HTMLButtonElement;
    expect(toggle.disabled).toBe(false);
  });

  it('places a digit in value mode', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();

    tapCell(40); // r4c4 with the default selected digit ('1')
    expect(fixture.componentInstance.cells[4][4].value).toBe('1');
  });

  it('the toggle switches to pencil mode — a tap cycles the marks, not the digit', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();

    // flip to notes mode through the toggle's real click path
    const toggle = fixture.nativeElement.querySelector(
      '.value_selector__button:last-child',
    ) as HTMLButtonElement;
    toggle.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.inputMode).toBe('POSSIBLE_VALUES');

    // a tap in pencil mode writes the selected digit's candidate — the paper
    // cycle's first step — the cell's value stays empty
    const puzzle = fixture.componentInstance.cells;
    tapCell(40);
    expect(puzzle[4][4].value).toBeNull();
    expect(puzzle[4][4].possibleValues['1']).toBe(true);
  });

  it('disables the mode toggle while entering clues (puzzle mode)', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    // a puzzle is constructed, not solved: there is nothing to take notes on
    const toggle = fixture.nativeElement.querySelector(
      '.value_selector__button:last-child',
    ) as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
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
