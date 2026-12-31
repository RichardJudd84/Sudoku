import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { SudokuPlayComponent } from './sudoku-play';
import { SudokuDataProvider } from '../../core/services/sudoku-data-provider';
import { SudokuBuilder } from '../../core/services/sudoku-builder';
import { AppSettings } from '../../core/services/app-settings';
import { CellValue, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { StrategyTier } from '../../sudoku/models/strategy';
import { settle } from '../../testing/settle';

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

  it('clears the player\'s pencil marks through a reset — a fresh page', () => {
    // the player wrote a candidate outside every unit of the given (r8c8)
    puzzle[8][8].possibleValues['3'] = true;

    (fixture.nativeElement.querySelector('app-reset-control button') as HTMLButtonElement).click();
    fixture.detectChanges();

    // reset blanks every candidate grid — written marks and strikes alike,
    // exactly like starting from a blank puzzle sheet ...
    expect(puzzle[8][8].possibleValues['3']).toBeNull();
    // ... while the given (and its rating) remain
    expect(puzzle[0][0].value).toBe('5');
    expect(chip()?.textContent).toBe('Intermediate');
  });

  it('new game navigates to the new-puzzle view', () => {
    (fixture.nativeElement.querySelector('app-new-control button') as HTMLButtonElement).click();

    expect(router.navigate).toHaveBeenCalledWith(['new']);
  });

  /**
   * The hint flow: the lightbulb button assesses the current board —
   * completion first, then validity, then the hint for the notes setting:
   * notes OFF (the default — the page is closed) carries the chain of
   * techniques to the next digit; notes ON shows the next single step. The
   * card closes via ✕, Escape, a touch of the board, a board edit, a reset,
   * or the button again.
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

    /** A synthetic multi-step board (the cyclic grid with most clues removed —
     *  not uniqueness-verified; the hint engine needs only that the technique
     *  set makes progress). Neither a hidden nor a naked single fires on the
     *  position, so the notes-off chain walks an elimination-only technique
     *  before the first placement. The tier-capped search's shortest path is a
     *  Naked Pair elimination (r9c9 loses 1 and 2) unlocking the Hidden Single
     *  that places 2 at r7c9 — two steps, where the driver's own greedy trace
     *  walked six (Pointing ×2 → Claiming ×2 → Naked Pair → Hidden Single). */
    function multiStepChainPuzzle(): SudokuPuzzle {
      const grid = [
        [0, 0, 3, 0, 0, 0, 0, 0, 9],
        [4, 0, 0, 0, 0, 0, 0, 0, 3],
        [7, 0, 9, 0, 0, 0, 0, 0, 6],
        [2, 3, 4, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 4],
        [0, 0, 0, 0, 0, 4, 0, 0, 7],
        [0, 4, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 8, 0, 1, 2, 0, 0, 5],
        [9, 0, 0, 0, 0, 5, 6, 7, 0],
      ];
      const board = new SudokuBuilder().getNewPuzzle();
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          if (grid[r][c] !== 0) {
            board[r][c].value = String(grid[r][c]) as CellValue;
            board[r][c].readonly = true;
          }
        }
      }
      return board;
    }

    /** A mid-trace position of the curated 'Platinum Blonde' Beyond Expert
     *  pattern: unique, but the technique set fires exactly one technique (an
     *  ALS-XZ elimination) and exhausts without placing a digit — the
     *  no-payoff chain fixture, and the sharpest one that exists (measured: no
     *  unique no-payoff position with a longer chain). One step is the point:
     *  the chain card still renders — the one-step degradation applies only to
     *  chains that end in a placement. */
    function noPayoffPuzzle(): SudokuPuzzle {
      const grid = [
        [0, 0, 0, 0, 0, 0, 0, 1, 2],
        [0, 0, 0, 0, 0, 0, 0, 0, 3],
        [0, 0, 2, 3, 0, 0, 4, 0, 0],
        [0, 0, 1, 8, 0, 0, 0, 0, 5],
        [0, 6, 0, 0, 7, 0, 8, 0, 0],
        [0, 0, 0, 0, 0, 9, 0, 0, 0],
        [0, 0, 8, 5, 0, 0, 0, 0, 0],
        [9, 0, 0, 0, 4, 0, 5, 0, 0],
        [4, 7, 5, 0, 0, 6, 0, 0, 0],
      ];
      const board = new SudokuBuilder().getNewPuzzle();
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          if (grid[r][c] !== 0) {
            board[r][c].value = String(grid[r][c]) as CellValue;
            board[r][c].readonly = true;
          }
        }
      }
      return board;
    }

    function chainLines(): NodeListOf<Element> {
      return fixture.nativeElement.querySelectorAll('.hint__chain-line');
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

    it('with notes off, a one-step chain degrades to the single-step card', async () => {
      // the default settings are notes-off — and the hole is one technique
      // away: there is no path to show, so the chain card falls back to the
      // step card (the tests above run through exactly this fallback)
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();
      expect(fixture.nativeElement.querySelector('.hint__chain')).toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__name')?.textContent).toBe('Hidden Single');
    });

    it('with notes off, shows the chain to the next digit — the page is closed', async () => {
      await rebuildWith(multiStepChainPuzzle());
      pressHint();

      // the chain card: a "Next digit" head, the numbered path, and the
      // chevron to the selected line's description (collapsed) — no technique
      // name, no conclusion paragraph, no alternatives strip
      expect(fixture.nativeElement.querySelector('.hint__name')?.textContent).toBe('Next digit');
      expect(fixture.nativeElement.querySelector('.hint__conclusion')).toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__toggle')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__description')).toBeNull();

      const lines = chainLines();
      expect(lines).toHaveLength(2);
      expect(Array.from(lines, (line) => line.querySelector('.hint__chain-number')?.textContent)).toEqual(
        ['1', '2'],
      );
      expect(
        Array.from(lines, (line) => line.querySelector('.hint__chain-technique')?.textContent),
      ).toEqual(['Naked Pair', 'Hidden Single']);

      // every line carries its technique's difficulty pill — the same tier
      // vocabulary as the difficulty row above the board
      expect(
        Array.from(lines, (line) =>
          line.querySelector('.hint__chain-title .difficulty-chip')?.textContent?.trim(),
        ),
      ).toEqual(['Intermediate', 'Novice']);

      // the payoff — the placement the chain leads to — is the last line,
      // and the card opens on it
      const payoff = lines[1];
      expect(payoff.classList.contains('payoff')).toBe(true);
      expect(payoff.classList.contains('selected')).toBe(true);
      expect(payoff.querySelector('.hint__chain-conclusion')?.textContent).toContain(
        'Place 2 at r7c9',
      );
      // the first line is the elimination that unlocks it — no payoff
      expect(lines[0].classList.contains('payoff')).toBe(false);
      expect(lines[0].querySelector('.hint__chain-conclusion')?.textContent).toContain(
        'Remove candidate 1 from r9c9',
      );

      // the board draws the WHOLE chain at once: both steps' shapes together,
      // the selected step (the payoff) at full strength and the other faded
      // back — here the Naked Pair's rings + dot dimmed behind the Hidden
      // Single's placement. No locked-candidates spotlight (that is the
      // elimination steps' picture).
      const steps = fixture.nativeElement.querySelectorAll('.hint__step');
      expect(steps).toHaveLength(2);
      expect(steps[0].classList.contains('dimmed')).toBe(true);
      expect(steps[1].classList.contains('dimmed')).toBe(false);
      expect(steps[0].querySelectorAll('.hint__ring')).toHaveLength(2);
      expect(steps[0].querySelector('.hint__dot')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__place')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__digit')?.textContent).toBe('2');
      expect(fixture.nativeElement.querySelector('.hint__mark')).toBeNull();
    });

    it('tapping a chain line selects it — the board swaps which step is at full strength', async () => {
      await rebuildWith(multiStepChainPuzzle());
      pressHint();

      // the card opens on the payoff — the board draws the whole chain with
      // the Hidden Single (the last step) at full strength
      expect(fixture.nativeElement.querySelector('.hint__place')).not.toBeNull();
      let steps = fixture.nativeElement.querySelectorAll('.hint__step');
      expect(steps[0].classList.contains('dimmed')).toBe(true);
      expect(steps[1].classList.contains('dimmed')).toBe(false);

      // the first line: the Naked Pair — tapping selects it (the elimination
      // technique's picture comes to full strength; the placement fades back
      // but stays on the board — the whole chain never disappears)
      (chainLines()[0] as HTMLButtonElement).click();
      fixture.detectChanges();

      const lines = chainLines();
      expect(lines[0].classList.contains('selected')).toBe(true);
      expect(lines[1].classList.contains('selected')).toBe(false);
      // the payoff marker stays — it is a fact about the chain, not the selection
      expect(lines[1].classList.contains('payoff')).toBe(true);

      steps = fixture.nativeElement.querySelectorAll('.hint__step');
      // the Naked Pair's picture is now at full strength: rings on the pair's
      // two cells, a dot on the eliminated cell, the reasoned row shaded
      expect(steps[0].classList.contains('dimmed')).toBe(false);
      expect(steps[0].querySelectorAll('.hint__ring')).toHaveLength(2);
      expect(steps[0].querySelector('.hint__dot')).not.toBeNull();
      expect(steps[0].querySelector('.hint__unit')).not.toBeNull();
      // the Hidden Single's placement stays at full strength too — it is the
      // chain's payoff, exempt from the dimming — and still drawn
      expect(steps[1].classList.contains('dimmed')).toBe(false);
      expect(steps[1].querySelector('.hint__place')).not.toBeNull();
    });

    it('the chain card\'s chevron expands the selected line\'s description', async () => {
      await rebuildWith(multiStepChainPuzzle());
      pressHint();

      // collapsed to start: the numbered list IS the card's content — the
      // description only exists once the chevron opens the body
      expect(fixture.nativeElement.querySelector('.hint__description')).toBeNull();

      // the chevron reveals the SELECTED line's description — the payoff, the
      // Hidden Single, by default
      expandHint();
      expect(fixture.nativeElement.querySelector('.hint__body')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__description')?.textContent).toBe(
        'A digit that can go in only one cell of a unit (row, column, or box), even though that cell holds other candidates as well. The digit must go there, and the cell\'s other candidates can be removed.',
      );
      // no alternatives strip — the chain's own lines are the alternatives
      expect(fixture.nativeElement.querySelector('.hint__alternative')).toBeNull();
      // the list stays on screen while the body floats over the board
      expect(chainLines()).toHaveLength(2);

      // tapping another line selects it WITHOUT closing the body — and the
      // body swaps to that line's description
      (chainLines()[0] as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.hint__body')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__description')?.textContent).toBe(
        'Two cells in the same unit share exactly the same two candidates. Those two digits must occupy those two cells, so both candidates can be removed from every other cell in the unit.',
      );

      // the chevron collapses again
      expandHint();
      expect(fixture.nativeElement.querySelector('.hint__description')).toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__body')).toBeNull();
    });

    it('with notes off, shows the whole chain and explains it leads to no digit', async () => {
      // The Platinum Blonde mid-trace fixture: the technique set fires exactly
      // one elimination and exhausts without placing — the card carries the
      // step, the explanatory message under an honest head, and no payoff.
      // One step is the point: the chain card still renders — the one-step
      // degradation applies only to chains that end in a placement.
      await rebuildWith(noPayoffPuzzle());
      pressHint();

      expect(fixture.nativeElement.querySelector('.hint__name')?.textContent).toBe(
        'Deduction chain',
      );
      expect(fixture.nativeElement.querySelector('.hint__message')?.textContent).toContain(
        'leads to no digit',
      );

      const lines = chainLines();
      expect(lines).toHaveLength(1);
      // numbered, so the player can see where they are in the chain
      expect(
        (lines[0] as HTMLElement).querySelector('.hint__chain-number')?.textContent,
      ).toBe('1');
      // the dead-end step wears its tier pill too — ALS-XZ is Expert
      expect(
        (lines[0] as HTMLElement)
          .querySelector('.hint__chain-title .difficulty-chip')
          ?.textContent?.trim(),
      ).toBe('Expert');
      // no line wears the payoff — there is no placement to highlight
      for (const line of Array.from(lines)) {
        expect(line.classList.contains('payoff')).toBe(false);
      }

      // the card opens on the first line — the story reads top-down — and the
      // board draws the whole (one-step) trace, the selected step at full
      // strength
      expect((lines[0] as HTMLElement).classList.contains('selected')).toBe(true);
      expect(fixture.nativeElement.querySelector('.hint__overlay')).not.toBeNull();
      const steps = fixture.nativeElement.querySelectorAll('.hint__step');
      expect(steps).toHaveLength(1);
      expect(steps[0].classList.contains('dimmed')).toBe(false);
    });

    it('with notes on, the hint is the next single step — not the chain', async () => {
      // gotcha 22: the settings are read once at construction, so the save is
      // seeded before the component is created
      localStorage.setItem('app_settings', JSON.stringify({ notesActive: true, autoEliminate: false }));
      await rebuildWith(multiStepChainPuzzle());
      pressHint();

      // the step card on the same board that showed a chain with notes off:
      // the first technique that fires (Pointing, registry order), with its
      // tier chip, its conclusion, and the chevron to expand
      expect(fixture.nativeElement.querySelector('.hint__chain')).toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__name')?.textContent).toBe('Pointing');
      const cardChip = fixture.nativeElement.querySelector('.hint__card .difficulty-chip');
      expect(cardChip?.textContent.replace(/\s+/g, ' ').trim()).toBe('Intermediate · 2.6');
      expect(fixture.nativeElement.querySelector('.hint__conclusion')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__toggle')).not.toBeNull();

      // and the board visualizes that single step
      expect(fixture.nativeElement.querySelector('.hint__overlay')).not.toBeNull();
    });

    it('closes the card when notes toggle mid-hint — the shape follows the setting', async () => {
      // the notes-on tests above seeded a save; start from the defaults
      // (notes off) so the card opens as the chain card
      localStorage.clear();
      await rebuildWith(multiStepChainPuzzle());
      pressHint();
      expect(fixture.nativeElement.querySelector('.hint__chain')).not.toBeNull();

      // the player flips notes on (the settings menu's switch): the card's
      // shape follows the notes setting, so the chain card computed under the
      // old setting is stale — the effect closes it
      TestBed.inject(AppSettings).update({ notesActive: true });
      await settle(fixture);
      expect(fixture.nativeElement.querySelector('.hint__card')).toBeNull();

      // an unrelated settings write does not close the card — only the notes
      // transition does (re-open, flip autoEliminate, the card stays). The
      // re-opened card is the step card now (notes on), so the chain list is
      // gone but the technique name is the same (Pointing fires first either
      // way — the driver is the same).
      pressHint();
      expect(fixture.nativeElement.querySelector('.hint__chain')).toBeNull();
      expect(fixture.componentInstance.hint!.chain).toBeUndefined();
      expect(fixture.nativeElement.querySelector('.hint__name')?.textContent).toBe('Pointing');
      TestBed.inject(AppSettings).update({ autoEliminate: true });
      await settle(fixture);
      expect(fixture.nativeElement.querySelector('.hint__card')).not.toBeNull();
    });

    it('with notes on, the card confirms the player\'s own naked single', async () => {
      // gotcha 22: seed the settings before the component is created
      localStorage.setItem('app_settings', JSON.stringify({ notesActive: true, autoEliminate: false }));
      const board = nearlySolvedPuzzle();
      // the player's own shortlist on the hole (r5c5): 9, and only 9 — the
      // technique that fires places exactly that, so the card confirms it
      board[4][4].possibleValues['9'] = true;
      await rebuildWith(board);
      pressHint();

      const annotations = fixture.nativeElement.querySelectorAll('.hint__annotation');
      expect(annotations).toHaveLength(1);
      expect((annotations[0] as HTMLElement).getAttribute('data-kind')).toBe('confirmed');
      expect(annotations[0].textContent).toContain('Confirmed');
      expect(annotations[0].textContent).toContain('r5c5');

      // the placement is still stated — the confirmation sits under it
      expect(fixture.nativeElement.querySelector('.hint__conclusion')?.textContent).toContain(
        'Place 9 at r5c5',
      );
    });

    it('with notes on, the card surfaces a clash when the player struck the digit the technique places', async () => {
      localStorage.setItem('app_settings', JSON.stringify({ notesActive: true, autoEliminate: false }));
      const board = nearlySolvedPuzzle();
      // the player struck 9 on the hole — the technique places it there: a
      // discrepancy the card names instead of silently contradicting
      board[4][4].possibleValues['9'] = false;
      await rebuildWith(board);
      pressHint();

      const annotations = fixture.nativeElement.querySelectorAll('.hint__annotation');
      expect(annotations).toHaveLength(1);
      expect((annotations[0] as HTMLElement).getAttribute('data-kind')).toBe('discrepancy');
      expect(annotations[0].textContent).toContain('You struck 9 at r5c5');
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
