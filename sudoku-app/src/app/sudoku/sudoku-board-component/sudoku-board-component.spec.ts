import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { SudokuBoardComponent } from './sudoku-board-component';
import { SudokuCellComponent } from './sudoku-cell-component/sudoku-cell-component';
import { CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../models/sudoku-models';
import { ROWS, TechniqueStep } from '../domain/solver/board';

const noMarks = (): IPossibleValues => ({
  1: false,
  2: false,
  3: false,
  4: false,
  5: false,
  6: false,
  7: false,
  8: false,
  9: false,
});

function puzzleWith(digits: Record<string, CellValue>): SudokuPuzzle {
  const puzzle: SudokuPuzzle = [];
  for (let row = 0; row < 9; row++) {
    const cells: ISudokuCell[] = [];
    for (let col = 0; col < 9; col++) {
      const value = digits[`${row},${col}`] ?? null;
      cells.push({ value, readonly: value !== null, possibleValues: noMarks() });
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
 * reasoning arrows, crosses on the ruled-out cells and placements — plus
 * strike-throughs on the pencil marks its eliminations remove, fed to the
 * cells.
 */
describe('SudokuBoardComponent hint overlay', () => {
  let fixture: ComponentFixture<SudokuBoardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SudokuBoardComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SudokuBoardComponent);
  });

  /** A step exercising every shape the overlay draws: pattern cells, a unit
   *  border, a multi-cell elimination run, a single-cell elimination dot, a
   *  reasoning arrow, a placement, and eliminations on two cells (one marked,
   *  one not). */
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

  it('draws nothing without a hint', () => {
    fixture.componentRef.setInput('cells', puzzleWith({}));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.hint__overlay')).toBeNull();
    expect(fixture.nativeElement.querySelector('.hint__digit')).toBeNull();
  });

  it('draws rings, the unit border, elimination lines, reasoning arrows and crosses, dots, and the placement ring and digit', () => {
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
    // 0.4: the placement ring fills the cell, overlapping the dashed unit
    // border by design — the green reads as its own layer over the blue
    expect(rings[1].getAttribute('r')).toBe('0.4');
    expect(rings[1].classList.contains('hint__place')).toBe(true);

    // the unit border: row 0 — a wide flat rect inset inside the grid lines
    const unit = root.querySelector('rect.hint__unit')!;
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
    // so their ends never touch the dashed unit border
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

  it('strikes through only the pencil marks the hint eliminates', () => {
    // cell 80 has a 3 marked, cell 0 does not — the step removes 3 from both
    const puzzle = puzzleWith({});
    puzzle[8][8].possibleValues['3'] = true;
    fixture.componentRef.setInput('cells', puzzle);
    fixture.componentRef.setInput('hint', visualizationStep());
    fixture.detectChanges();

    const cell80 = fixture.nativeElement.querySelectorAll('app-sudoku-cell')[80];
    const struck = cell80.querySelector('.possible_value.struck');
    expect(struck).not.toBeNull();
    expect(struck!.textContent).toContain('3');

    // cell 0 keeps no 3 marked, so there is nothing to strike through there
    const cell0 = fixture.nativeElement.querySelectorAll('app-sudoku-cell')[0];
    expect(cell0.querySelector('.possible_value.struck')).toBeNull();
  });
});
