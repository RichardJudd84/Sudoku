import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { SudokuPlayComponent } from './sudoku-play';
import { SudokuDataProvider } from '../../core/services/sudoku-data-provider';
import { SudokuBuilder } from '../../core/services/sudoku-builder';
import { CellValue, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { StrategyTier } from '../../sudoku/models/strategy';

/**
 * The solve view's difficulty contract: it never runs the solver — the tier is
 * rated when the puzzle is created (new-puzzle view) and stored with it — so
 * the view reads the stored tier once, shows it above the board, and passes it
 * back on every autosave so it survives the round trip.
 */
describe('SudokuPlayComponent', () => {
  let fixture: ComponentFixture<SudokuPlayComponent>;
  let puzzle: SudokuPuzzle;
  let savePuzzle: ReturnType<typeof vi.fn>;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    puzzle = new SudokuBuilder().getNewPuzzle();
    puzzle[0][0].value = '5';
    puzzle[0][0].readonly = true;
    savePuzzle = vi.fn();

    await configureWith('Intermediate');

    router = TestBed.inject(Router);
    // a spy calls through by default: stub navigation so the test never
    // actually routes (empty routes would fail the navigation)
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(SudokuPlayComponent);
    fixture.detectChanges();
  });

  /** Builds the TestBed with a saved puzzle carrying `tier` (undefined = a
   *  save without one, e.g. from before the field existed). */
  async function configureWith(tier: StrategyTier | undefined) {
    await TestBed.configureTestingModule({
      imports: [SudokuPlayComponent],
      providers: [
        provideRouter([]),
        {
          provide: SudokuDataProvider,
          useValue: {
            getPuzzle: () => puzzle,
            getTier: () => tier,
            savePuzzle,
          },
        },
      ],
    }).compileComponents();
  }

  function chip(): HTMLElement | null {
    return fixture.nativeElement.querySelector('.difficulty-chip');
  }

  it("shows the saved puzzle's difficulty tier above the board", () => {
    expect(chip()?.textContent).toBe('Intermediate');
    expect(chip()?.getAttribute('data-tier')).toBe('Intermediate');
    expect(fixture.nativeElement.querySelector('.difficulty__label')?.textContent).toContain(
      'Difficulty',
    );
  });

  it('shows no tier for a save without one', async () => {
    // a legacy save (or a puzzle the technique set could not rate): nothing is
    // claimed, and the row is not rendered at all — the solve view's rating is
    // static (read once from the save), so an empty reserved row would just be
    // dead space between the controls and the board
    await TestBed.resetTestingModule();
    await configureWith(undefined);
    fixture = TestBed.createComponent(SudokuPlayComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.tier).toBeUndefined();
    expect(chip()).toBeNull();
    expect(fixture.nativeElement.querySelector('.difficulty__container')).toBeNull();
  });

  it('passes the tier back on save so it survives autosaves', () => {
    // beforeunload and the leave guard both autosave: the rating must ride
    // along, or the next load would show a puzzle with no tier
    fixture.componentInstance.saveGame();

    expect(savePuzzle).toHaveBeenCalledWith(puzzle, 'Intermediate');
  });

  it('keeps the tier through a reset — the clues it rated are untouched', () => {
    (fixture.nativeElement.querySelector('app-reset-control button') as HTMLButtonElement).click();
    fixture.detectChanges();

    // reset clears the player's entries; the givens (and their rating) remain
    expect(chip()?.textContent).toBe('Intermediate');
  });

  it('re-eliminates the givens through a reset — the restored candidates lose the placed digits again', () => {
    (fixture.nativeElement.querySelector('app-reset-control button') as HTMLButtonElement).click();
    fixture.detectChanges();

    // the given at r0c0 remains ...
    expect(puzzle[0][0].value).toBe('5');
    // ... and its digit is ruled out of its units again: a reset restores
    // every candidate to alive, so the board's wholesale pass must re-run —
    // without it the given's digit would linger as a live candidate
    expect(puzzle[0][4].possibleValues['5']).toBe(false);
    expect(puzzle[8][8].possibleValues['5']).toBe(true);
  });

  it('new game navigates to the new-puzzle view', () => {
    (fixture.nativeElement.querySelector('app-new-control button') as HTMLButtonElement).click();

    expect(router.navigate).toHaveBeenCalledWith(['new']);
  });

  /**
   * The hint flow: the lightbulb button assesses the current board —
   * completion first, then validity, then every technique that can fire —
   * and opens the card; the card closes via ✕, Escape, a touch of the board,
   * a board edit, a reset, or the button again.
   */
  describe('hint flow', () => {
    /** A valid completed grid (the cyclic pattern), every cell a readonly given. */
    function cyclicPuzzle(): SudokuPuzzle {
      const board = new SudokuBuilder().getNewPuzzle();
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          board[r][c].value = String((3 * (r % 3) + Math.floor(r / 3) + c) % 9 + 1) as CellValue;
          board[r][c].readonly = true;
        }
      }
      return board;
    }

    /** The completed grid minus cell 40 (r5c5, digit 9): valid, unfinished,
     *  and the hole is editable — a placed-value edit is a real user action
     *  the hint reacts to. The solver ignores readonly-ness, so the hint
     *  content is the same as an all-givens board. */
    function nearlySolvedPuzzle(): SudokuPuzzle {
      const board = cyclicPuzzle();
      board[4][4].value = null;
      board[4][4].readonly = false;
      return board;
    }

    /** Rebuilds the fixture around a different saved puzzle. */
    async function rebuildWith(newPuzzle: SudokuPuzzle) {
      await TestBed.resetTestingModule();
      puzzle = newPuzzle;
      await configureWith('Intermediate');
      fixture = TestBed.createComponent(SudokuPlayComponent);
      fixture.detectChanges();
    }

    function pressHint() {
      (fixture.nativeElement.querySelector('app-hint-control button') as HTMLButtonElement).click();
      fixture.detectChanges();
    }

    function card(): HTMLElement | null {
      return fixture.nativeElement.querySelector('.hint__card');
    }

    /** Expands the card's body via the chevron. */
    function expandHint() {
      (fixture.nativeElement.querySelector('.hint__toggle') as HTMLButtonElement).click();
      fixture.detectChanges();
    }

    it('tells a board with nothing firing that no technique applies', () => {
      // the default fixture (one lone 5) is consistent and unfinished, but no
      // technique can fire on it — the stuck message, not a technique
      pressHint();
      expect(card()).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__message')?.textContent).toContain(
        'No technique',
      );
    });

    it('shows the next technique — name, tier chip, conclusion — and visualizes it', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();

      // the first firing technique in registry order: hidden single
      expect(fixture.nativeElement.querySelector('.hint__name')?.textContent).toBe('Hidden Single');
      const cardChip = fixture.nativeElement.querySelector('.hint__card .difficulty-chip');
      expect(cardChip?.textContent.replace(/\s+/g, ' ').trim()).toBe('Novice · 1.5');
      expect(fixture.nativeElement.querySelector('.hint__conclusion')?.textContent).toContain(
        'Place 9 at r5c5',
      );

      // the board visualizes the step: the placement cell is ringed
      expect(fixture.nativeElement.querySelector('.hint__overlay')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__ring')).not.toBeNull();
    });

    it('starts collapsed — the head and the conclusion, not the body', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();

      // collapsed: the player acts on the head + conclusion alone
      expect(fixture.nativeElement.querySelector('.hint__name')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__conclusion')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__description')).toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__alternative')).toBeNull();
    });

    it('expands on the head and collapses again on the chevron', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();

      // tapping the head reveals the reading material
      (fixture.nativeElement.querySelector('.hint__head') as HTMLElement).click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.hint__description')).not.toBeNull();
      expect(
        fixture.nativeElement.querySelectorAll('.hint__alternative').length,
      ).toBeGreaterThanOrEqual(2);

      // the chevron collapses it again
      expandHint();
      expect(fixture.nativeElement.querySelector('.hint__description')).toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__alternative')).toBeNull();
    });

    it('lets the player pick another firing technique', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();
      expandHint();

      const alternatives = fixture.nativeElement.querySelectorAll('.hint__alternative');
      expect(alternatives.length).toBeGreaterThanOrEqual(2);
      expect(alternatives[0].classList.contains('selected')).toBe(true);

      (alternatives[1] as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.hint__name')?.textContent).toBe('Naked Single');
      expect(alternatives[0].classList.contains('selected')).toBe(false);
      expect(alternatives[1].classList.contains('selected')).toBe(true);
    });

    it('says a full board is already solved', async () => {
      await rebuildWith(cyclicPuzzle());
      pressHint();
      expect(fixture.nativeElement.querySelector('.hint__message')?.textContent).toContain(
        'already solved',
      );
      expect(card()).not.toBeNull();
    });

    it('withholds hints on a conflicting board and says how many cells conflict', async () => {
      const board = new SudokuBuilder().getNewPuzzle();
      board[0][0].value = '5';
      board[0][0].readonly = true;
      board[0][1].value = '5';
      board[0][1].readonly = true;
      await rebuildWith(board);
      pressHint();
      expect(fixture.nativeElement.querySelector('.hint__message')?.textContent).toContain(
        '2 conflicting',
      );
    });

    it('closes via the ✕ button', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();
      (fixture.nativeElement.querySelector('.hint__close') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(card()).toBeNull();
    });

    it('closes on Escape', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(card()).toBeNull();
    });

    it('closes on a board edit — the techniques that fire have changed', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();
      expect(card()).not.toBeNull();

      // a real tap on the editable hole (gotcha 18: drive edits through events)
      const cells = fixture.nativeElement.querySelectorAll('app-sudoku-cell');
      (cells[40].querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(card()).toBeNull();
    });

    it('closes on a touch of the board — even a tap that edits nothing', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();
      expect(card()).not.toBeNull();

      // a tap on a readonly given: no value changes and no `edited` fires —
      // but the player is touching the puzzle, so the card gets out of the way
      const cells = fixture.nativeElement.querySelectorAll('app-sudoku-cell');
      (cells[0].querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(card()).toBeNull();
    });

    it('closes on reset', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();
      (fixture.nativeElement.querySelector('app-reset-control button') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(card()).toBeNull();
    });

    it('the hint button toggles the card closed', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();
      expect(card()).not.toBeNull();
      pressHint();
      expect(card()).toBeNull();
    });
  });
});
