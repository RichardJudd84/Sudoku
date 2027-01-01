import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SudokuCellComponent } from './sudoku-cell-component';
import { CellValue, IPossibleValues } from '../../models/sudoku-models';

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
      possibleValues: freshCandidates(),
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
    const cell = { value: '5' as CellValue, possibleValues: freshCandidates(), readonly: true };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('selectedValue', '7' as CellValue);
    fixture.componentRef.setInput('inputMode', 'VALUE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();

    expect(cell.value).toBe('5');
    expect(cell.readonly).toBe(true);
  });

  it('lets a scanned given be corrected in puzzle mode', () => {
    const cell = { value: '5' as CellValue, possibleValues: freshCandidates(), readonly: true };
    fixture.componentRef.setInput('cell', cell);
    fixture.componentRef.setInput('selectedValue', '7' as CellValue);
    fixture.componentRef.setInput('inputMode', 'PUZZLE');
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();

    expect(cell.value).toBe('7');
    expect(cell.readonly).toBe(true);
  });

  it('clears a scanned given when its own number is pressed again in puzzle mode', () => {
    const cell = { value: '5' as CellValue, possibleValues: freshCandidates(), readonly: true };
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
      possibleValues: freshCandidates(),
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
      possibleValues: freshCandidates(),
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
      possibleValues: freshCandidates(),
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
      possibleValues: freshCandidates(),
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
      possibleValues: freshCandidates(),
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
      possibleValues: freshCandidates(),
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
      possibleValues: freshCandidates(),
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
      possibleValues: freshCandidates(),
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
        possibleValues: freshCandidates(),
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

      // the tap writes the selected digit as a candidate — a blank slot takes
      // it on (`null → true`)
      expect(component.cell.possibleValues['1']).toBe(true);
      // a candidate is a suggestion, not a claim: never validated, never
      // announced
      expect(edited).not.toHaveBeenCalled();
    });

    it('walks the paper cycle — write, strike, erase', () => {
      fixture.componentRef.setInput('inputMode', 'POSSIBLE_VALUES');
      fixture.detectChanges();

      clickCell();
      expect(component.cell.possibleValues['1']).toBe(true);

      // the second tap strikes the written candidate through
      clickCell();
      expect(component.cell.possibleValues['1']).toBe(false);

      // the third erases it back to blank — and a fourth writes it again
      clickCell();
      expect(component.cell.possibleValues['1']).toBeNull();

      clickCell();
      expect(component.cell.possibleValues['1']).toBe(true);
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
        possibleValues: freshCandidates(),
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

    it('marks a wrong entry with the same tint as a conflict', () => {
      // wrong entries wear the conflict styling — the template binds
      // `conflicting || wrong`, so the solve view's marking (driven by the
      // board's `markWrong` input) reads like every other problem
      fixture.componentRef.setInput('inputMode', 'VALUE');
      fixture.componentRef.setInput('wrong', true);
      fixture.detectChanges();

      const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      expect(button.classList.contains('conflicting')).toBe(true);
    });
  });

  describe('tap wiring', () => {
    /** Any tap is a touch of the puzzle — the solve view closes its hint card
     *  on the first one, so every tap path announces it, editing or not. */
    let clicked: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      clicked = vi.fn();
      component.clicked.subscribe(clicked);
    });

    function clickCell() {
      (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    }

    it('announces a tap that edits the cell', () => {
      clickCell();

      expect(component.cell.value).toBe('1');
      expect(clicked).toHaveBeenCalledTimes(1);
    });

    it('announces a tap on a readonly cell — it edits nothing', () => {
      fixture.componentRef.setInput('cell', {
        value: '5' as CellValue,
        possibleValues: freshCandidates(),
        readonly: true,
      });
      fixture.detectChanges();

      clickCell();

      expect(component.cell.value).toBe('5');
      expect(clicked).toHaveBeenCalledTimes(1);
    });

    it('announces a pencil-mark tap — it emits no edit', () => {
      fixture.componentRef.setInput('inputMode', 'POSSIBLE_VALUES');
      fixture.detectChanges();

      clickCell();

      // the tap wrote the selected digit as a candidate — still no edit
      expect(component.cell.possibleValues['1']).toBe(true);
      expect(clicked).toHaveBeenCalledTimes(1);
    });

    it('stays silent on a typed digit — `clicked` is the tap wiring', () => {
      const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      button.dispatchEvent(new KeyboardEvent('keydown', { key: '6' }));

      expect(component.cell.value).toBe('6');
      // the keystroke path sets the value directly (and announces it through
      // `edited`, which closes the hint card on its own): no tap happened, so
      // `clicked` stays silent
      expect(clicked).not.toHaveBeenCalled();
    });
  });

  /**
   * Hiding the notes: while a hint is on screen the board hides the player's
   * pencil marks — a dumb display flag, so the cell never learns what a hint
   * is, and the marks themselves are never touched (the hint overlay
   * represents every elimination independently). They render again the moment
   * the flag is false.
   */
  describe('hideNotes', () => {
    function setCell(possibleValues: IPossibleValues, hideNotes: boolean) {
      fixture.componentRef.setInput('cell', {
        value: null,
        possibleValues,
        readonly: false,
      });
      fixture.componentRef.setInput('hideNotes', hideNotes);
      fixture.detectChanges();
    }

    it('renders the pencil marks by default', () => {
      // a written candidate renders its digit; a struck one renders the digit
      // with the strike class; an untouched slot renders nothing — a blank page
      const marks = freshCandidates();
      marks['3'] = true;
      marks['7'] = false;
      setCell(marks, false);

      // the keyvalue pipe renders the marks in 1..9 order, so index 2 is 3
      const digits = fixture.nativeElement.querySelectorAll('.possible_value');
      expect(digits[2].textContent).toContain('3');
      expect(digits[2].classList.contains('struck')).toBe(false);
      // index 6 is 7 — struck, so the digit renders with the strike class
      expect(digits[6].textContent).toContain('7');
      expect(digits[6].classList.contains('struck')).toBe(true);
      // index 0 is 1 — untouched, so its slot renders no digit
      expect(digits[0].textContent).not.toContain('1');
    });

    it('hides the pencil marks when the board hides them', () => {
      const marks = freshCandidates();
      marks['5'] = true;
      setCell(marks, true);

      expect(fixture.nativeElement.querySelector('.possible_value__container')).toBeNull();
    });

    it('shows the pencil marks again when the flag goes false', () => {
      const marks = freshCandidates();
      marks['3'] = true;
      setCell(marks, true);
      setCell(marks, false);

      const marks3 = fixture.nativeElement.querySelectorAll('.possible_value')[2];
      expect(marks3.textContent).toContain('3');
    });
  });
});
