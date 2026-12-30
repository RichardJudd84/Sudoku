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

  describe('validation wiring', () => {
    /** The board revalidates on `edited`; every path that changes a placed
     *  value must announce it, and pencil marks must not. */
    let edited: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      edited = vi.fn();
      component.edited.subscribe(edited);
    });

    function clickCell() {
      (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    }

    it('announces a value change in play mode, set and clear alike', () => {
      // the default fixture cell is empty, editable, with '1' selected
      clickCell();
      expect(component.cell.value).toBe('1');
      expect(edited).toHaveBeenCalledTimes(1);

      // pressing the same digit clears it — also an edit the board must see
      clickCell();
      expect(component.cell.value).toBeNull();
      expect(edited).toHaveBeenCalledTimes(2);
    });

    it('stays silent on a readonly cell in play mode', () => {
      fixture.componentRef.setInput('cell', {
        value: '5' as CellValue,
        possibleValues: noMarks(),
        readonly: true,
      });
      fixture.detectChanges();

      clickCell();

      expect(component.cell.value).toBe('5');
      expect(edited).not.toHaveBeenCalled();
    });

    it('stays silent while toggling pencil marks', () => {
      fixture.componentRef.setInput('inputMode', 'POSSIBLE_VALUES');
      fixture.detectChanges();

      clickCell();

      // a candidate is a suggestion, not a claim: never validated, never
      // announced
      expect(component.cell.possibleValues['1']).toBe(true);
      expect(edited).not.toHaveBeenCalled();
    });

    it('announces clue edits in puzzle mode', () => {
      fixture.componentRef.setInput('inputMode', 'PUZZLE');
      fixture.componentRef.setInput('selectedValue', '3' as CellValue);
      fixture.detectChanges();

      clickCell();

      expect(component.cell.value).toBe('3');
      expect(edited).toHaveBeenCalledTimes(1);
    });

    it('announces a typed digit', () => {
      const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      button.dispatchEvent(new KeyboardEvent('keydown', { key: '6' }));

      expect(component.cell.value).toBe('6');
      expect(edited).toHaveBeenCalledTimes(1);
    });

    it('announces a check-picker choice, digit or empty', () => {
      // a fresh flagged cell per choice: the picker spends the flag on the
      // cell in place, so the second half needs a new object to be flagged
      const flaggedCell = () => ({
        value: '4' as CellValue,
        possibleValues: noMarks(),
        readonly: true,
        needsCheck: true,
        checkCandidates: ['4', '7'] as CellValue[],
      });
      fixture.componentRef.setInput('cell', flaggedCell());
      fixture.componentRef.setInput('inputMode', 'PUZZLE');
      fixture.detectChanges();

      // choosing a digit in the picker edits the clue
      clickCell();
      fixture.detectChanges();
      (
        fixture.nativeElement.querySelector('.check_picker__digit.suggested') as HTMLButtonElement
      ).click();
      expect(component.cell.value).toBe('7');
      expect(edited).toHaveBeenCalledTimes(1);

      // declaring a flagged cell empty does too
      fixture.componentRef.setInput('cell', flaggedCell());
      fixture.detectChanges();
      clickCell();
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('.check_picker__empty') as HTMLButtonElement).click();
      expect(component.cell.value).toBeNull();
      expect(edited).toHaveBeenCalledTimes(2);
    });

    it('marks a conflicting cell', () => {
      fixture.componentRef.setInput('inputMode', 'PUZZLE');
      fixture.componentRef.setInput('conflicting', true);
      fixture.detectChanges();

      const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      expect(button.classList.contains('conflicting')).toBe(true);
    });
  });

  /**
   * The hint's strike-throughs: the board feeds each cell the digits its
   * active hint eliminates, and a matching *set* pencil mark draws a diagonal
   * through it. Unmarked digits have nothing to strike — the eliminations are
   * suggestions about the player's own notes.
   */
  describe('hint strike-throughs', () => {
    /** The possible_value div for `digit` — the keyvalue pipe renders the
     *  marks in 1..9 order, so the index is the digit minus one. */
    function mark(digit: string): HTMLElement {
      const marks = fixture.nativeElement.querySelectorAll('.possible_value');
      return marks[Number(digit) - 1] as HTMLElement;
    }

    function setMarks(possibleValues: IPossibleValues, eliminated?: ReadonlySet<number>) {
      fixture.componentRef.setInput('cell', {
        value: null,
        possibleValues,
        readonly: false,
      });
      fixture.componentRef.setInput('eliminated', eliminated);
      fixture.detectChanges();
    }

    it('strikes through a pencil mark the hint eliminates', () => {
      const marks = noMarks();
      marks['3'] = true;
      setMarks(marks, new Set([3]));

      expect(mark('3').classList.contains('struck')).toBe(true);
      expect(mark('3').textContent).toContain('3');
    });

    it('strikes nothing the hint does not eliminate', () => {
      const marks = noMarks();
      marks['3'] = true;
      setMarks(marks, new Set([5]));

      expect(mark('3').classList.contains('struck')).toBe(false);
    });

    it('does not strike a digit the player never marked', () => {
      setMarks(noMarks(), new Set([3]));

      expect(fixture.nativeElement.querySelectorAll('.possible_value.struck')).toHaveLength(0);
    });

    it('strikes nothing without an eliminated input', () => {
      const marks = noMarks();
      marks['3'] = true;
      setMarks(marks, undefined);

      expect(mark('3').classList.contains('struck')).toBe(false);
    });
  });
});
