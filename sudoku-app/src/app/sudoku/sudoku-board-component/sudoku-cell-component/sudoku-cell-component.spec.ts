import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SudokuCellComponent } from './sudoku-cell-component';
import { CellValue, IPossibleValues } from '../../models/sudoku-models';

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

describe('SudokuCellComponent', () => {
  let component: SudokuCellComponent;
  let fixture: ComponentFixture<SudokuCellComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SudokuCellComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SudokuCellComponent);
    component = fixture.componentInstance;

    // the template reads cell.value / cell.possibleValues on the first render, so
    // the inputs must be set before change detection runs
    fixture.componentRef.setInput('cell', {
      value: null,
      possibleValues: noMarks(),
      readonly: false,
    });
    fixture.componentRef.setInput('selectedValue', '1' as CellValue);
    fixture.componentRef.setInput('inputMode', 'VALUE');
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('keeps a scanned given readonly in play mode', () => {
    const cell = { value: '5' as CellValue, possibleValues: noMarks(), readonly: true };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('selectedValue', '7' as CellValue);
    fixture.componentRef.setInput('inputMode', 'VALUE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();

    expect(cell.value).toBe('5');
    expect(cell.readonly).toBe(true);
  });

  it('lets a scanned given be corrected in puzzle mode', () => {
    const cell = { value: '5' as CellValue, possibleValues: noMarks(), readonly: true };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('selectedValue', '7' as CellValue);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();

    expect(cell.value).toBe('7');
    expect(cell.readonly).toBe(true);
  });

  it('clears a scanned given when its own number is pressed again in puzzle mode', () => {
    const cell = { value: '5' as CellValue, possibleValues: noMarks(), readonly: true };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('selectedValue', '5' as CellValue);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();

    expect(cell.value).toBeNull();
    expect(cell.readonly).toBe(false);
  });

  it('marks a needs-check clue in puzzle mode, and only in puzzle mode', () => {
    const cell = {
      value: '4' as CellValue,
      possibleValues: noMarks(),
      readonly: true,
      needsCheck: true,
    };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.classList.contains('needs-check')).toBe(true);

    // the same cell in play mode carries no marker: the flag is about the
    // scan's confidence while entering clues, not about playing
    fixture.componentRef.setInput('inputMode', 'VALUE');
    fixture.detectChanges();
    expect(button.classList.contains('needs-check')).toBe(false);
  });

  it('clears the needs-check flag when the user edits the clue in puzzle mode', () => {
    const cell = {
      value: '4' as CellValue,
      possibleValues: noMarks(),
      readonly: true,
      needsCheck: true,
    };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('selectedValue', '7' as CellValue);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();

    expect(cell.value).toBe('7');
    expect(cell.needsCheck).toBe(false);
  });
});
