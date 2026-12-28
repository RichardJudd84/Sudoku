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

  it('opens the check picker on a flagged cell without touching the clue', () => {
    const cell = {
      value: '4' as CellValue,
      possibleValues: noMarks(),
      readonly: true,
      needsCheck: true,
      checkCandidates: ['4', '7'] as CellValue[],
    };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('selectedValue', '7' as CellValue);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();

    // the tap that used to overwrite the guess with the pad's number now only
    // opens the picker: the clue, the flag and the suggestions are untouched
    expect(cell.value).toBe('4');
    expect(cell.readonly).toBe(true);
    expect(cell.needsCheck).toBe(true);

    const picker = fixture.nativeElement.querySelector('.check_picker') as HTMLElement;
    expect(picker).not.toBeNull();
    expect(picker.querySelectorAll('.check_picker__digit')).toHaveLength(9);
    // the scan's guess is highlighted (tapping it keeps the clue) ...
    expect(picker.querySelector('.check_picker__digit.current')?.textContent).toContain('4');
    // ... and the runner-up is marked as a suggestion
    expect(picker.querySelector('.check_picker__digit.suggested')?.textContent).toContain('7');

    // a second tap on the cell closes the picker again, still without changes
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.check_picker')).toBeNull();
    expect(cell.needsCheck).toBe(true);
  });

  it('choosing a digit in the picker sets the clue and clears the flag', () => {
    const cell = {
      value: '4' as CellValue,
      possibleValues: noMarks(),
      readonly: true,
      needsCheck: true,
      checkCandidates: ['4', '7'] as CellValue[],
    };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    const digits = fixture.nativeElement.querySelectorAll('.check_picker__digit');
    (digits[6] as HTMLButtonElement).click(); // '7'
    fixture.detectChanges();

    expect(cell.value).toBe('7');
    expect(cell.readonly).toBe(true);
    expect(cell.needsCheck).toBe(false);
    expect(cell.checkCandidates).toBeUndefined();
    expect(fixture.nativeElement.querySelector('.check_picker')).toBeNull();
  });

  it('keeping the guess in the picker confirms the clue and clears the flag', () => {
    const cell = {
      value: '4' as CellValue,
      possibleValues: noMarks(),
      readonly: true,
      needsCheck: true,
      checkCandidates: ['4', '7'] as CellValue[],
    };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('.check_picker__digit.current') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    expect(cell.value).toBe('4');
    expect(cell.readonly).toBe(true);
    expect(cell.needsCheck).toBe(false);
    expect(fixture.nativeElement.querySelector('.check_picker')).toBeNull();
  });

  it('declares a flagged cell empty from the picker', () => {
    const cell = {
      value: '4' as CellValue,
      possibleValues: noMarks(),
      readonly: true,
      needsCheck: true,
      checkCandidates: ['4', '7'] as CellValue[],
    };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.check_picker__empty') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(cell.value).toBeNull();
    expect(cell.readonly).toBe(false);
    expect(cell.needsCheck).toBe(false);
    expect(fixture.nativeElement.querySelector('.check_picker')).toBeNull();
  });

  it('closes the picker on a tap outside without changing the clue', () => {
    const cell = {
      value: '4' as CellValue,
      possibleValues: noMarks(),
      readonly: true,
      needsCheck: true,
      checkCandidates: ['4', '7'] as CellValue[],
    };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.check_picker')).not.toBeNull();

    document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.check_picker')).toBeNull();
    expect(cell.value).toBe('4');
    expect(cell.needsCheck).toBe(true);
  });

  it('edits a flagged cell directly when a digit is typed on it', () => {
    const cell = {
      value: '4' as CellValue,
      possibleValues: noMarks(),
      readonly: true,
      needsCheck: true,
      checkCandidates: ['4', '7'] as CellValue[],
    };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    button.dispatchEvent(new KeyboardEvent('keydown', { key: '7' }));
    fixture.detectChanges();

    // typing is an explicit answer, so it goes straight through — no picker
    expect(cell.value).toBe('7');
    expect(cell.readonly).toBe(true);
    expect(cell.needsCheck).toBe(false);
    expect(cell.checkCandidates).toBeUndefined();
    expect(fixture.nativeElement.querySelector('.check_picker')).toBeNull();
  });

  it('still offers the full picker for a flagged cell saved without candidates', () => {
    // saved games from before checkCandidates existed flag cells without
    // suggestions: the picker must still work, showing the current guess
    const cell = {
      value: '4' as CellValue,
      possibleValues: noMarks(),
      readonly: true,
      needsCheck: true,
    };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();

    const picker = fixture.nativeElement.querySelector('.check_picker') as HTMLElement;
    expect(picker).not.toBeNull();
    expect(picker.querySelector('.check_picker__digit.current')?.textContent).toContain('4');
    expect(picker.querySelector('.check_picker__digit.suggested')).toBeNull();
  });
});
