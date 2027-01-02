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

  it('a bare tap on a flagged cell never edits it — the tap only selects', () => {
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

    // the guess, the flag and the suggestions all stand: the cell's tap is
    // select-only, and the board's keypad turns into the check surface where
    // every key is an explicit answer (gotcha 16 — a wrong readonly clue is
    // the worst scan failure)
    expect(cell.value).toBe('4');
    expect(cell.readonly).toBe(true);
    expect(cell.needsCheck).toBe(true);
    expect(cell.checkCandidates).toEqual(['4', '7']);

    // the old floating picker is gone — the keypad IS the check surface now
    expect(fixture.nativeElement.querySelector('.check_picker')).toBeNull();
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

    // typing is an explicit answer, so it goes straight through — the flag
    // and its suggestions are spent with the edit
    expect(cell.value).toBe('7');
    expect(cell.readonly).toBe(true);
    expect(cell.needsCheck).toBe(false);
    expect(cell.checkCandidates).toBeUndefined();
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

    it('announces a typed digit on a flagged cell — the spend rides the edit', () => {
      // the typed-digit path spends the flag in place (the cell's PUZZLE
      // bookkeeping) and announces the edit like any other value change —
      // the board's revalidation and the consumers' reacts ride along
      fixture.componentRef.setInput('cell', {
        value: '4' as CellValue,
        possibleValues: freshCandidates(),
        readonly: true,
        needsCheck: true,
        checkCandidates: ['4', '7'] as CellValue[],
      });
      fixture.componentRef.setInput('inputMode', 'PUZZLE');
      fixture.detectChanges();

      const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      button.dispatchEvent(new KeyboardEvent('keydown', { key: '7' }));

      expect(component.cell.value).toBe('7');
      expect(component.cell.needsCheck).toBe(false);
      expect(edited).toHaveBeenCalledTimes(1);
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
   * The keypad's selection ring and the two tap behaviors: cell mode
   * (`selectOnly`) — a tap only selects the cell (the board rings it), the
   * keypad keys are the only input path, so a tap must not also apply the
   * selected digit; board mode (the default here, `selectOnly` off) — a tap
   * performs the armed action: the selected digit, or the eraser while it
   * holds the arm (see the armed-eraser describe below).
   */
  describe('keypad selection', () => {
    let clicked: ReturnType<typeof vi.fn>;
    let edited: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      clicked = vi.fn();
      edited = vi.fn();
      component.clicked.subscribe(clicked);
      component.edited.subscribe(edited);
    });

    function clickCell() {
      (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    }

    function cellButton(): HTMLButtonElement {
      return fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    }

    it('rings the focused cell — the keypad\'s selection target', () => {
      fixture.componentRef.setInput('focused', true);
      fixture.detectChanges();

      expect(cellButton().classList.contains('focused')).toBe(true);

      fixture.componentRef.setInput('focused', false);
      fixture.detectChanges();
      expect(cellButton().classList.contains('focused')).toBe(false);
    });

    it('a select-only tap only selects — it applies nothing and emits the tap', () => {
      fixture.componentRef.setInput('selectOnly', true);
      fixture.detectChanges();

      clickCell();

      // the tap announced itself (the board rings the cell on it), but nothing
      // was applied: the value stayed empty, no edit was announced
      expect(clicked).toHaveBeenCalledTimes(1);
      expect(component.cell.value).toBeNull();
      expect(edited).not.toHaveBeenCalled();
    });

    it('a select-only tap on a pencil-mode cell cycles nothing either', () => {
      fixture.componentRef.setInput('inputMode', 'POSSIBLE_VALUES');
      fixture.componentRef.setInput('selectOnly', true);
      fixture.detectChanges();

      clickCell();

      expect(clicked).toHaveBeenCalledTimes(1);
      expect(component.cell.possibleValues['1']).toBeNull();
      expect(edited).not.toHaveBeenCalled();
    });

    it('board mode keeps tap-to-apply — selectOnly is off by default', () => {
      // the default fixture: selectOnly false, value mode, '1' selected
      clickCell();

      expect(component.cell.value).toBe('1');
      expect(edited).toHaveBeenCalledTimes(1);
      expect(clicked).toHaveBeenCalledTimes(1);
    });
  });

  /**
   * Board mode with the eraser armed (`armedEraser`): the next tap on the
   * cell ERASES it — the placed value in value mode, every candidate in notes
   * mode (silent: candidates are never validated), the clue's bookkeeping in
   * PUZZLE mode — instead of placing the armed digit. A flagged clue's tap
   * only selects it — the armed action never reaches it (gotcha 16 — a wrong
   * readonly clue is the worst scan failure); the board's keypad turns into
   * its check surface instead. The arm also silences the value-match echo:
   * the suspended digit stops echoing its bold on the cells and candidates.
   */
  describe('armed eraser', () => {
    let clicked: ReturnType<typeof vi.fn>;
    let edited: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      clicked = vi.fn();
      edited = vi.fn();
      component.clicked.subscribe(clicked);
      component.edited.subscribe(edited);
    });

    function clickCell() {
      (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    }

    it('erases the placed value — and announces the edit', () => {
      fixture.componentRef.setInput('cell', {
        value: '5' as CellValue,
        possibleValues: freshCandidates(),
        readonly: false,
      });
      fixture.componentRef.setInput('armedEraser', true);
      fixture.detectChanges();

      clickCell();

      expect(component.cell.value).toBeNull();
      expect(edited).toHaveBeenCalledTimes(1);
      expect(clicked).toHaveBeenCalledTimes(1);
    });

    it('is silent on a readonly cell in play mode — a given is not the player\'s to erase', () => {
      fixture.componentRef.setInput('cell', {
        value: '5' as CellValue,
        possibleValues: freshCandidates(),
        readonly: true,
      });
      fixture.componentRef.setInput('armedEraser', true);
      fixture.detectChanges();

      clickCell();

      expect(component.cell.value).toBe('5');
      expect(edited).not.toHaveBeenCalled();
    });

    it('blanks every candidate in notes mode — silently', () => {
      const marks = freshCandidates();
      marks['3'] = true;
      marks['7'] = false;
      fixture.componentRef.setInput('cell', {
        value: null,
        possibleValues: marks,
        readonly: false,
      });
      fixture.componentRef.setInput('inputMode', 'POSSIBLE_VALUES');
      fixture.componentRef.setInput('armedEraser', true);
      fixture.detectChanges();

      clickCell();

      for (const value of ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as CellValue[]) {
        expect(component.cell.possibleValues[value]).toBeNull();
      }
      // blanking candidates is a pencil act: no edit is announced
      expect(edited).not.toHaveBeenCalled();
      expect(clicked).toHaveBeenCalledTimes(1);
    });

    it('un-gives the clue in puzzle mode — value and readonly bookkeeping', () => {
      fixture.componentRef.setInput('cell', {
        value: '5' as CellValue,
        possibleValues: freshCandidates(),
        readonly: true,
      });
      fixture.componentRef.setInput('inputMode', 'PUZZLE');
      fixture.componentRef.setInput('armedEraser', true);
      fixture.detectChanges();

      clickCell();

      expect(component.cell.value).toBeNull();
      // the leave-empty bookkeeping: a cleared clue is no longer a given
      expect(component.cell.readonly).toBe(false);
      expect(edited).toHaveBeenCalledTimes(1);
    });

    it('the armed eraser never reaches a flagged clue — the tap only selects it', () => {
      fixture.componentRef.setInput('cell', {
        value: '4' as CellValue,
        possibleValues: freshCandidates(),
        readonly: true,
        needsCheck: true,
        checkCandidates: ['4', '7'] as CellValue[],
      });
      fixture.componentRef.setInput('inputMode', 'PUZZLE');
      fixture.componentRef.setInput('armedEraser', true);
      fixture.detectChanges();

      clickCell();

      // the flag comes before the armed action (gotcha 16): the guess stands
      // untouched, nothing is announced — the board's keypad is the flagged
      // clue's check surface, where the Empty answer lives instead
      expect(component.cell.value).toBe('4');
      expect(component.cell.needsCheck).toBe(true);
      expect(edited).not.toHaveBeenCalled();
      expect(clicked).toHaveBeenCalledTimes(1);
    });

    it('silences the value-match echo — the suspended digit stops echoing', () => {
      // the cell carries the selected digit ('1' — the fixture default): it
      // echoes the bold while the digit arm holds
      fixture.componentRef.setInput('cell', {
        value: '1' as CellValue,
        possibleValues: freshCandidates(),
        readonly: false,
      });
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      expect(button.classList.contains('selected')).toBe(true);

      // the eraser takes the arm: the digit is suspended, and its echo goes
      // quiet with it
      fixture.componentRef.setInput('armedEraser', true);
      fixture.detectChanges();
      expect(button.classList.contains('selected')).toBe(false);

      // disarming brings the echo back — suspended, not erased
      fixture.componentRef.setInput('armedEraser', false);
      fixture.detectChanges();
      expect(button.classList.contains('selected')).toBe(true);
    });

    it('silences the candidate echo in notes mode too', () => {
      const marks = freshCandidates();
      marks['1'] = true;
      fixture.componentRef.setInput('cell', {
        value: null,
        possibleValues: marks,
        readonly: false,
      });
      fixture.componentRef.setInput('inputMode', 'POSSIBLE_VALUES');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.possible_value.selected')).not.toBeNull();

      fixture.componentRef.setInput('armedEraser', true);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.possible_value.selected')).toBeNull();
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

  /**
   * The number highlighting: the value-match echo — every cell holding the
   * selected value wears the bold digit (and the matching candidate
   * highlights in notes mode). Driven by the settings menu's Highlight
   * numbers toggle through the board; a dumb display flag like `hideNotes` —
   * the cell never learns why, and the selected value itself is untouched
   * (the selection ring is a separate channel, and the keypad's filled look
   * lives on the board).
   */
  describe('highlightNumbers', () => {
    function setCell(value: CellValue | null, possibleValues: IPossibleValues) {
      fixture.componentRef.setInput('cell', {
        value,
        possibleValues,
        readonly: false,
      });
      fixture.detectChanges();
    }

    it('echoes the selected value by default', () => {
      // the fixture's selected value is '1': a cell holding it wears the
      // bold, and the marking candidate highlights in notes mode
      setCell('1' as CellValue, freshCandidates());
      const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      expect(button.classList.contains('selected')).toBe(true);
    });

    it('quiets the digit echo when the flag is off — the ring stays', () => {
      setCell('1' as CellValue, freshCandidates());
      fixture.componentRef.setInput('focused', true);
      fixture.componentRef.setInput('highlightNumbers', false);
      fixture.detectChanges();

      const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      // the value-match echo goes quiet…
      expect(button.classList.contains('selected')).toBe(false);
      // …but the selection ring is its own channel and keeps ringing
      expect(button.classList.contains('focused')).toBe(true);
    });

    it('quiets the candidate echo in notes mode too', () => {
      const marks = freshCandidates();
      marks['1'] = true;
      fixture.componentRef.setInput('inputMode', 'POSSIBLE_VALUES');
      setCell(null, marks);
      expect(fixture.nativeElement.querySelector('.possible_value.selected')).not.toBeNull();

      fixture.componentRef.setInput('highlightNumbers', false);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.possible_value.selected')).toBeNull();
    });

    it('brings the echo back when the flag returns', () => {
      setCell('1' as CellValue, freshCandidates());
      fixture.componentRef.setInput('highlightNumbers', false);
      fixture.detectChanges();
      expect(
        (fixture.nativeElement.querySelector('button') as HTMLButtonElement).classList.contains(
          'selected',
        ),
      ).toBe(false);

      fixture.componentRef.setInput('highlightNumbers', true);
      fixture.detectChanges();
      expect(
        (fixture.nativeElement.querySelector('button') as HTMLButtonElement).classList.contains(
          'selected',
        ),
      ).toBe(true);
    });
  });
});
