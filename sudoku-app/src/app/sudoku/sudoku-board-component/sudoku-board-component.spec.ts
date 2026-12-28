import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { SudokuBoardComponent } from './sudoku-board-component';
import { SudokuCellComponent } from './sudoku-cell-component/sudoku-cell-component';
import { CellValue, ISudokuCell, IPossibleValues, SudokuPuzzle } from '../models/sudoku-models';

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
