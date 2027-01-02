import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { SudokuPlayComponent } from './sudoku-play';
import { SudokuDataProvider } from '../../core/services/sudoku-data-provider';
import { SudokuBuilder } from '../../core/services/sudoku-builder';
import { AppSettings } from '../../core/services/app-settings';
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

  it("clears the player's pencil marks through a reset — a fresh page", () => {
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
   * completion first, then validity, then the chain of techniques to the next
   * digit (the shortest the saved tier allows; pencil marks are never
   * consulted). The card closes via ✕, Escape, a touch of the board, a board
   * edit, a reset, or the button again.
   */
  describe('hint flow', () => {
    /** A valid completed grid (the cyclic pattern), every cell a readonly given. */
    function cyclicPuzzle(): SudokuPuzzle {
      const board = new SudokuBuilder().getNewPuzzle();
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          board[r][c].value = String(((3 * (r % 3) + Math.floor(r / 3) + c) % 9) + 1) as CellValue;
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
     *  position, so the chain walks an elimination-only technique before the
     *  first placement. The tier-capped search's shortest path is a Naked Pair
     *  elimination (r9c9 loses 1 and 2) unlocking the Hidden Single that places
     *  2 at r7c9 — two steps, where the driver's own greedy trace walked six
     *  (Pointing ×2 → Claiming ×2 → Naked Pair → Hidden Single). */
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
     *  unique no-payoff position with a longer chain). The chain card still
     *  renders for a one-step chain that places nothing — the "Deduction
     *  chain" head and the explanatory message. */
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

    function chainChips(): NodeListOf<Element> {
      return fixture.nativeElement.querySelectorAll('.hint__chip');
    }

    function keypad(): HTMLElement {
      return fixture.nativeElement.querySelector('.keypad__container') as HTMLElement;
    }

    /** The keypad's suggested key — the hint's answer surface (hint mode). */
    function suggestedKey(): HTMLButtonElement {
      return fixture.nativeElement.querySelector('.keypad__key.suggested') as HTMLButtonElement;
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

    it('shows the one-step chain to the next digit — the payoff in the head, one chevron chip — and visualizes it', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();

      // the hole is one technique away: the chain is a single chip — the same
      // card shape as a longer chain, no degradation. The head carries the
      // chain's promise — the payoff's conclusion — in place of a static label
      expect(fixture.nativeElement.querySelector('.hint__name')?.textContent).toBe(
        'Place 9 at r5c5',
      );
      const chips = chainChips();
      expect(chips).toHaveLength(1);
      expect(chips[0].querySelector('.hint__chip-number')?.textContent).toBe('1');
      expect(chips[0].querySelector('.hint__chip-name')?.textContent).toBe('Hidden Single');
      // the chip wears its technique's difficulty tier as its background
      // colour — the same palette as the difficulty row above the board
      expect((chips[0] as HTMLElement).getAttribute('data-tier')).toBe('Novice');
      // the single chip is the payoff — the placement the chain leads to —
      // and the card opens on it
      expect(chips[0].classList.contains('payoff')).toBe(true);
      expect(chips[0].classList.contains('selected')).toBe(true);

      // the board visualizes the step: the reasoning art stays, but the
      // placement's own ring and digit are gone — the hinted cell itself
      // wears the ring and the ghost digit, and the keypad turns into the
      // hint's answer surface
      expect(fixture.nativeElement.querySelector('.hint__overlay')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__place')).toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__digit')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('.hint-target')).toHaveLength(1);
      expect(fixture.nativeElement.querySelector('.cell__hint')?.textContent).toBe('9');
      expect(keypad().classList.contains('hinting')).toBe(true);
    });

    it('shows the chain to the next digit — the tier-capped path, as chevron chips', async () => {
      await rebuildWith(multiStepChainPuzzle());
      pressHint();

      // the chain card: the payoff's promise in the head, the chevron chip
      // strip, and the chevron to the selected chip's details (collapsed) —
      // the chain's own chips are the card's content
      expect(fixture.nativeElement.querySelector('.hint__name')?.textContent).toBe(
        'Place 2 at r7c9',
      );
      expect(fixture.nativeElement.querySelector('.hint__toggle')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__description')).toBeNull();

      const chips = chainChips();
      expect(chips).toHaveLength(2);
      expect(
        Array.from(chips, (chip) => chip.querySelector('.hint__chip-number')?.textContent),
      ).toEqual(['1', '2']);
      expect(
        Array.from(chips, (chip) => chip.querySelector('.hint__chip-name')?.textContent),
      ).toEqual(['Naked Pair', 'Hidden Single']);

      // every chip wears its technique's difficulty tier as its background
      // colour — the same palette as the difficulty row above the board
      expect(Array.from(chips, (chip) => (chip as HTMLElement).getAttribute('data-tier'))).toEqual([
        'Intermediate',
        'Novice',
      ]);

      // the payoff — the placement the chain leads to — is the last chip,
      // and the card opens on it
      const payoff = chips[1];
      expect(payoff.classList.contains('payoff')).toBe(true);
      expect(payoff.classList.contains('selected')).toBe(true);
      // the first chip is the elimination that unlocks it — no payoff
      expect(chips[0].classList.contains('payoff')).toBe(false);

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
      // the placement's own ring and digit are gone — the hinted cell
      // (r7c9) wears the ring and the ghost digit instead
      expect(fixture.nativeElement.querySelector('.hint__place')).toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__digit')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('.hint-target')).toHaveLength(1);
      expect(fixture.nativeElement.querySelector('.cell__hint')?.textContent).toBe('2');
      expect(fixture.nativeElement.querySelector('.hint__mark')).toBeNull();
    });

    it('tapping a chain chip selects it — the board swaps which step is at full strength', async () => {
      await rebuildWith(multiStepChainPuzzle());
      pressHint();

      // the card opens on the payoff — the board draws the whole chain with
      // the Hidden Single (the last step) at full strength, and marks its
      // target cell with the ring + ghost digit
      expect(fixture.nativeElement.querySelectorAll('.hint-target')).toHaveLength(1);
      let steps = fixture.nativeElement.querySelectorAll('.hint__step');
      expect(steps[0].classList.contains('dimmed')).toBe(true);
      expect(steps[1].classList.contains('dimmed')).toBe(false);

      // the first chip: the Naked Pair — tapping selects it (the elimination
      // technique's picture comes to full strength; the placement fades back
      // but stays on the board — the whole chain never disappears)
      (chainChips()[0] as HTMLButtonElement).click();
      fixture.detectChanges();

      const chips = chainChips();
      expect(chips[0].classList.contains('selected')).toBe(true);
      expect(chips[1].classList.contains('selected')).toBe(false);
      // the payoff marker stays — it is a fact about the chain, not the selection
      expect(chips[1].classList.contains('payoff')).toBe(true);

      steps = fixture.nativeElement.querySelectorAll('.hint__step');
      // the Naked Pair's picture is now at full strength: rings on the pair's
      // two cells, a dot on the eliminated cell, the reasoned row shaded
      expect(steps[0].classList.contains('dimmed')).toBe(false);
      expect(steps[0].querySelectorAll('.hint__ring')).toHaveLength(2);
      expect(steps[0].querySelector('.hint__dot')).not.toBeNull();
      expect(steps[0].querySelector('.hint__unit')).not.toBeNull();
      // the Hidden Single's step stays at full strength too — it is the
      // chain's payoff, exempt from the dimming (the placement's own ring
      // and digit are gone; the target cell wears the ring + ghost wherever
      // the selection is)
      expect(steps[1].classList.contains('dimmed')).toBe(false);
      expect(fixture.nativeElement.querySelectorAll('.hint-target')).toHaveLength(1);
    });

    /**
     * The walkthrough: the keypad's suggested key is the hint's answer
     * surface — pressing it places the digit on the hinted cell through the
     * normal edit path, and the card ADVANCES to the next chain instead of
     * closing, so the player steps through the solve digit by digit. The
     * last digit landing hands the stage to the completion verdict.
     */
    it('places the suggested digit and advances the walkthrough — the card stays open', async () => {
      await rebuildWith(multiStepChainPuzzle());
      pressHint();

      // the keypad is the hint's answer surface: the suggested digit (2,
      // the chain's payoff) wears the cue, and the hinted cell (r7c9) is
      // marked with the ring + ghost digit
      expect(keypad().classList.contains('hinting')).toBe(true);
      expect(suggestedKey().textContent?.trim()).toBe('2');
      expect(fixture.nativeElement.querySelectorAll('.hint-target')).toHaveLength(1);
      expect(fixture.nativeElement.querySelector('.cell__hint')?.textContent).toBe('2');

      // press the suggested key: the digit lands on the hinted cell
      (suggestedKey() as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(puzzle[6][8].value).toBe('2');
      // the card ADVANCES instead of closing: a fresh assessment over the
      // board it just changed — the walkthrough continues
      expect(card()).not.toBeNull();
      // the old target's ghost is gone with the placement — the next
      // assessment marks the next move, if any (a different digit: 2 is
      // placed, and the solver never places the same digit twice)
      expect(fixture.nativeElement.querySelector('.cell__hint')?.textContent).not.toBe('2');
    });

    it('the last digit landing through the keypad hands the stage to the celebration', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();

      // one hole (r5c5, the 9): the chain is the placement itself, the
      // keypad wears the answer surface, and the hinted cell is marked
      expect(keypad().classList.contains('hinting')).toBe(true);
      expect(suggestedKey().textContent?.trim()).toBe('9');
      expect(fixture.nativeElement.querySelector('.cell__hint')?.textContent).toBe('9');

      (suggestedKey() as HTMLButtonElement).click();
      fixture.detectChanges();

      // the digit lands...
      expect(puzzle[4][4].value).toBe('9');
      // ...and the board completes: the verdict takes over — the card comes
      // down with the wave and the "Well done!" pill
      expect(card()).toBeNull();
      expect(fixture.nativeElement.querySelector('.completion__pill.solved')).not.toBeNull();
      expect(
        (fixture.nativeElement.querySelector('.board') as HTMLElement).classList.contains(
          'celebrating',
        ),
      ).toBe(true);
    });

    it("leaves the keypad the player's own when the chain leads to no digit", async () => {
      await rebuildWith(noPayoffPuzzle());
      pressHint();

      // the deduction-chain card — and no answer surface: the pad stays the
      // player's own, and no cell is marked as a target
      expect(card()).not.toBeNull();
      expect(keypad().classList.contains('hinting')).toBe(false);
      expect(fixture.nativeElement.querySelector('.keypad__key.suggested')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('.hint-target')).toHaveLength(0);
      expect(fixture.nativeElement.querySelector('.cell__hint')).toBeNull();
    });

    it("the chain card's chevron expands the selected chip's details and description", async () => {
      await rebuildWith(multiStepChainPuzzle());
      pressHint();

      // collapsed to start: the chip strip IS the card's content — the
      // details and description only exist once the chevron opens the body
      expect(fixture.nativeElement.querySelector('.hint__description')).toBeNull();

      // the chevron reveals the SELECTED chip's details — the payoff, the
      // Hidden Single, by default — name, tier pill, and conclusion, above
      // the rule behind it
      expandHint();
      expect(fixture.nativeElement.querySelector('.hint__body')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__detail-name')?.textContent).toBe(
        'Hidden Single',
      );
      expect(
        fixture.nativeElement.querySelector('.hint__body .difficulty-chip')?.textContent?.trim(),
      ).toBe('Novice');
      expect(
        fixture.nativeElement.querySelector('.hint__detail-conclusion')?.textContent,
      ).toContain('Place 2 at r7c9');
      expect(fixture.nativeElement.querySelector('.hint__description')?.textContent).toBe(
        "A digit that can go in only one cell of a unit (row, column, or box), even though that cell holds other candidates as well. The digit must go there, and the cell's other candidates can be removed.",
      );
      // no alternatives strip — the chain's own chips are the alternatives
      expect(fixture.nativeElement.querySelector('.hint__alternative')).toBeNull();
      // the chips stay on screen while the body floats over the board
      expect(chainChips()).toHaveLength(2);

      // tapping another chip selects it WITHOUT closing the body — and the
      // body swaps to that chip's details and description
      (chainChips()[0] as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.hint__body')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__detail-name')?.textContent).toBe(
        'Naked Pair',
      );
      expect(
        fixture.nativeElement.querySelector('.hint__body .difficulty-chip')?.textContent?.trim(),
      ).toBe('Intermediate');
      expect(
        fixture.nativeElement.querySelector('.hint__detail-conclusion')?.textContent,
      ).toContain('Remove candidate 1 from r9c9');
      expect(fixture.nativeElement.querySelector('.hint__description')?.textContent).toBe(
        'Two cells in the same unit share exactly the same two candidates. Those two digits must occupy those two cells, so both candidates can be removed from every other cell in the unit.',
      );

      // the chevron collapses again
      expandHint();
      expect(fixture.nativeElement.querySelector('.hint__description')).toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__body')).toBeNull();
    });

    it('shows the whole chain and explains it leads to no digit', async () => {
      // The Platinum Blonde mid-trace fixture: the technique set fires exactly
      // one elimination and exhausts without placing — the card carries the
      // step, the explanatory message under an honest head, and no payoff.
      await rebuildWith(noPayoffPuzzle());
      pressHint();

      // no placement to promise: the head stays the honest "Deduction chain"
      expect(fixture.nativeElement.querySelector('.hint__name')?.textContent).toBe(
        'Deduction chain',
      );
      expect(fixture.nativeElement.querySelector('.hint__message')?.textContent).toContain(
        'leads to no digit',
      );

      const chips = chainChips();
      expect(chips).toHaveLength(1);
      // numbered, so the player can see where they are in the chain
      expect((chips[0] as HTMLElement).querySelector('.hint__chip-number')?.textContent).toBe('1');
      // the dead-end step wears its tier colour too — ALS-XZ is Expert
      expect((chips[0] as HTMLElement).getAttribute('data-tier')).toBe('Expert');
      // no chip wears the payoff — there is no placement to highlight
      for (const chip of Array.from(chips)) {
        expect(chip.classList.contains('payoff')).toBe(false);
      }

      // the card opens on the first chip — the story reads top-down — and the
      // board draws the whole (one-step) trace, the selected step at full
      // strength
      expect((chips[0] as HTMLElement).classList.contains('selected')).toBe(true);
      expect(fixture.nativeElement.querySelector('.hint__overlay')).not.toBeNull();
      const steps = fixture.nativeElement.querySelectorAll('.hint__step');
      expect(steps).toHaveLength(1);
      expect(steps[0].classList.contains('dimmed')).toBe(false);
    });

    it('starts collapsed — the head and the chip strip, not the body', async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();

      // collapsed: the player acts on the head + the chips alone
      expect(fixture.nativeElement.querySelector('.hint__name')).not.toBeNull();
      expect(chainChips()).toHaveLength(1);
      expect(fixture.nativeElement.querySelector('.hint__description')).toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__body')).toBeNull();
    });

    it("the chevron expands the chip's details and description and collapses them again", async () => {
      await rebuildWith(nearlySolvedPuzzle());
      pressHint();

      // the chevron reveals the selected chip's reading material
      expandHint();
      expect(fixture.nativeElement.querySelector('.hint__body')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__detail-name')?.textContent).toBe(
        'Hidden Single',
      );
      expect(fixture.nativeElement.querySelector('.hint__description')?.textContent).toBe(
        "A digit that can go in only one cell of a unit (row, column, or box), even though that cell holds other candidates as well. The digit must go there, and the cell's other candidates can be removed.",
      );

      // the chevron collapses it again
      expandHint();
      expect(fixture.nativeElement.querySelector('.hint__description')).toBeNull();
      expect(fixture.nativeElement.querySelector('.hint__body')).toBeNull();
    });

    it('says a full board is already solved', async () => {
      await rebuildWith(cyclicPuzzle());
      pressHint();
      expect(fixture.nativeElement.querySelector('.hint__message')?.textContent).toContain(
        'already solved',
      );
      expect(card()).not.toBeNull();
    });

    it('withholds hints on a conflicting board and counts its wrong entries', async () => {
      // the two 5s conflict with each other — and against the stamped
      // solution (the cyclic grid's row 0 starts 1, 2) both are wrong
      // entries: the one validity gate counts them together
      const board = new SudokuBuilder().getNewPuzzle();
      board[0][0].value = '5';
      board[0][0].readonly = true;
      board[0][1].value = '5';
      board[0][1].readonly = true;
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          board[r][c].solution = String(
            ((3 * (r % 3) + Math.floor(r / 3) + c) % 9) + 1,
          ) as CellValue;
        }
      }
      await rebuildWith(board);
      pressHint();
      expect(fixture.nativeElement.querySelector('.hint__message')?.textContent).toContain(
        '2 wrong entries',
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
      (
        fixture.nativeElement.querySelector('app-reset-control button') as HTMLButtonElement
      ).click();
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

  /**
   * The wrong-entry contract: the solve view marks placed entries that differ
   * from the puzzle's stored solution — off by default (paper-like), on by the
   * settings menu's toggle, and while a hint card is up regardless (the hint
   * validates the board before it teaches, and the marking follows the setting
   * alone once it closes). A save that predates the `solution` field gets its
   * solution derived lazily, once, when the marking needs it.
   */
  describe('wrong-entry marking', () => {
    /** The completed cyclic grid's digit at (row, col) — the same pattern the
     *  completed-board fixtures use, and the solution every cell carries. */
    function cyclicDigit(row: number, col: number): CellValue {
      return String(((3 * (row % 3) + Math.floor(row / 3) + col) % 9) + 1) as CellValue;
    }

    /** A sparse board: three givens in row 1 (1, 2, 3) and one editable entry
     *  at r2c1 — a 5 where the stored solution says 4, and nothing conflicts
     *  (row 2 holds only that entry, column 2 only r1c2's 2, and the box holds
     *  1, 2, 3). Every cell carries the completed cyclic grid as its stored
     *  solution — what the new-puzzle view stamps when it saves a validated
     *  puzzle. (The board is deliberately not unique on its own: the stamps,
     *  not the givens, carry the solution.) */
    function wrongEntryPuzzle(): SudokuPuzzle {
      const board = new SudokuBuilder().getNewPuzzle();
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          board[r][c].solution = cyclicDigit(r, c);
        }
      }
      board[0][0].value = '1';
      board[0][0].readonly = true;
      board[0][1].value = '2';
      board[0][1].readonly = true;
      board[0][2].value = '3';
      board[0][2].readonly = true;
      // wrong: the solution says 4 — and nothing conflicts
      board[1][0].value = '5';
      return board;
    }

    /** Rebuilds the fixture around the wrong-entry puzzle. */
    async function rebuild() {
      await TestBed.resetTestingModule();
      puzzle = wrongEntryPuzzle();
      await configureWith('Intermediate');
      fixture = TestBed.createComponent(SudokuPlayComponent);
      fixture.detectChanges();
    }

    function markedCells(): NodeListOf<Element> {
      return fixture.nativeElement.querySelectorAll('.conflicting');
    }

    function pressHint() {
      (fixture.nativeElement.querySelector('app-hint-control button') as HTMLButtonElement).click();
      fixture.detectChanges();
    }

    beforeEach(async () => {
      await rebuild();
    });

    it('leaves the board clean by default — the solve view stays paper-like', () => {
      // the wrong entry is there (r2c1 holds a 5 where the solution says 4),
      // but nothing is marked until the player asks for the check
      expect(markedCells()).toHaveLength(0);
    });

    it('marks wrong entries when the setting is on', () => {
      TestBed.inject(AppSettings).update({ markWrongEntries: true });
      fixture.detectChanges();

      // the wrong entry wears the conflict tint; the givens (and the empty
      // cells) stay clean
      expect(markedCells()).toHaveLength(1);
      const cells = fixture.nativeElement.querySelectorAll('app-sudoku-cell');
      expect(
        (cells[9].querySelector('button') as HTMLButtonElement).classList.contains('conflicting'),
      ).toBe(true);
    });

    it('marks wrong entries while a hint is up, even with the setting off', () => {
      pressHint();

      // the gate speaks (the next test covers its message), and the board
      // marks the wrong entry while the card is up — the hint validates the
      // board before it teaches
      expect(markedCells()).toHaveLength(1);

      // closing the card hands the marking back to the setting — off, so the
      // board is clean again
      (fixture.nativeElement.querySelector('.hint__close') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(markedCells()).toHaveLength(0);
    });

    it('withholds the hint on a board with wrong entries', () => {
      pressHint();

      // the card names how many entries to resolve before it will teach
      expect(fixture.nativeElement.querySelector('.hint__message')?.textContent).toContain(
        '1 wrong entry',
      );
      // no chain: a position with wrong entries is not one to reason from
      expect(fixture.nativeElement.querySelector('.hint__chip')).toBeNull();
    });

    it('derives the solution lazily for a save that predates the field', async () => {
      // a legacy save: every cell blank of `solution` (the new-puzzle view
      // stamps from now on, but older saves carry none). The board is unique
      // — the completed grid minus one cell — so the solve view derives its
      // solution the first time the marking needs one, and the next autosave
      // persists the stamps.
      const board = new SudokuBuilder().getNewPuzzle();
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          board[r][c].value = cyclicDigit(r, c);
          board[r][c].readonly = true;
        }
      }
      board[4][4].value = null;
      board[4][4].readonly = false;
      await TestBed.resetTestingModule();
      puzzle = board;
      await configureWith('Intermediate');
      fixture = TestBed.createComponent(SudokuPlayComponent);
      fixture.detectChanges();

      expect(puzzle.every((row) => row.every((cell) => !cell.solution))).toBe(true);

      // the toggle is the first thing that needs the solution — and deriving
      // it is one bounded search, run once (idempotent afterwards)
      TestBed.inject(AppSettings).update({ markWrongEntries: true });
      fixture.detectChanges();

      expect(puzzle.every((row) => row.every((cell) => cell.solution != null))).toBe(true);
      // the derived solution completes the board: the hole's digit is the one
      // the completed grid holds there
      expect(puzzle[4][4].solution).toBe(cyclicDigit(4, 4));
    });
  });

  /**
   * The completion contract: the moment the last value lands, the finished
   * board is validated before anything is celebrated — a full valid grid
   * celebrates (the board plays its wave, the card reads "Well done!" with a
   * fanfare riding the message), a full grid carrying wrong entries gets the
   * honest "N mistakes." note and nothing else (no wrong-cell highlighting).
   * The card is message + ✕ only — no navigation way on. The verdict is
   * re-assessed on every placed-value edit and cleared by a reset or the
   * card's ✕, so clearing and refilling the last cell replays the wave. Two
   * settings menu toggles ride along: `celebrateCompletion` (on by default)
   * gates the whole check — off, the die-hard way, the view never watches the
   * board for completion — and `soundEffects` (on by default) gates the
   * fanfare alone, leaving the wave and the fireworks to play on.
   */
  describe('completion flow', () => {
    // the sound test spies on the global HTMLMediaElement prototype: a failed
    // assertion must not leak the spy into the rest of the file
    afterEach(() => {
      vi.restoreAllMocks();
    });

    /** The completed cyclic grid's digit at (row, col). */
    function cyclicDigit(row: number, col: number): CellValue {
      return String(((3 * (row % 3) + Math.floor(row / 3) + col) % 9) + 1) as CellValue;
    }

    /** The completed cyclic grid minus its editable hole at r5c5, with every
     *  cell stamped with the cyclic solution — what the new-puzzle view's
     *  Play leaves behind: a validated puzzle, solution stamped, one cell
     *  left for the player. */
    function nearlySolvedStamped(): SudokuPuzzle {
      const board = new SudokuBuilder().getNewPuzzle();
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          board[r][c].value = cyclicDigit(r, c);
          board[r][c].solution = cyclicDigit(r, c);
          board[r][c].readonly = true;
        }
      }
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

    /** Places a digit through the cell's own keyboard handler (gotcha 18:
     *  drive edits through events, never by mutating the cell object). */
    function typeDigit(row: number, col: number, digit: string) {
      const cells = fixture.nativeElement.querySelectorAll('app-sudoku-cell');
      const button = cells[row * 9 + col].querySelector('button') as HTMLButtonElement;
      button.dispatchEvent(new KeyboardEvent('keydown', { key: digit }));
      fixture.detectChanges();
    }

    function pill(): HTMLElement | null {
      return fixture.nativeElement.querySelector('.completion__pill');
    }

    function boardHasCelebrating(): boolean {
      return fixture.nativeElement.querySelector('.board').classList.contains('celebrating');
    }

    it('celebrates when the last value lands — the wave and the pill', async () => {
      await rebuildWith(nearlySolvedStamped());
      typeDigit(4, 4, '9');

      expect(pill()).not.toBeNull();
      expect(pill()?.querySelector('.completion__message')?.textContent).toBe('Well done!');
      // the card is message + ✕ only — no navigation way on
      expect(pill()?.querySelector('.completion__new')).toBeNull();
      expect(boardHasCelebrating()).toBe(true);
    });

    it('says so close on a full board with wrong entries — the note only', async () => {
      await rebuildWith(nearlySolvedStamped());
      // 4 where the stamp says 9 (and row 5 already holds a 4 at its last
      // column): full, one wrong entry
      typeDigit(4, 4, '4');

      expect(pill()?.querySelector('.completion__message')?.textContent).toBe('1 mistake.');
      // the honest note carries no way on, and the board does not play its
      // wave — nor does it mark the wrong entry (message only)
      expect(pill()?.querySelector('.completion__new')).toBeNull();
      expect(boardHasCelebrating()).toBe(false);
      expect(fixture.nativeElement.querySelectorAll('.conflicting')).toHaveLength(0);
    });

    it('dismisses the pill via the ✕', async () => {
      await rebuildWith(nearlySolvedStamped());
      typeDigit(4, 4, '9');
      expect(pill()).not.toBeNull();

      (pill()?.querySelector('.completion__close') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(pill()).toBeNull();
      // the verdict is derived state: with the pill gone the board stops
      // celebrating too — the next edit re-assesses and brings it back
      expect(boardHasCelebrating()).toBe(false);
    });

    it('replays the wave when the last cell is cleared and refilled', async () => {
      await rebuildWith(nearlySolvedStamped());
      typeDigit(4, 4, '9');
      expect(boardHasCelebrating()).toBe(true);

      // the same digit on the filled cell toggles it off (VALUE mode) — the
      // board is unfinished again, the verdict back to null
      typeDigit(4, 4, '9');
      expect(pill()).toBeNull();
      expect(boardHasCelebrating()).toBe(false);

      // refilled: the last value lands again, the verdict returns
      typeDigit(4, 4, '9');
      expect(pill()?.querySelector('.completion__message')?.textContent).toBe('Well done!');
      expect(boardHasCelebrating()).toBe(true);
    });

    it('clears the verdict on reset', async () => {
      await rebuildWith(nearlySolvedStamped());
      typeDigit(4, 4, '9');
      expect(pill()).not.toBeNull();

      (
        fixture.nativeElement.querySelector('app-reset-control button') as HTMLButtonElement
      ).click();
      fixture.detectChanges();

      expect(pill()).toBeNull();
      expect(boardHasCelebrating()).toBe(false);
    });

    it('derives the solution lazily for a save that predates the field', async () => {
      // a legacy save: no stamps anywhere. The hole's digit lands, the board
      // is full — and the wrong-entry verdict needs the solution, so the view
      // derives it (one bounded search) before assessing: the completed grid
      // is its own solution, every entry matches → solved.
      const board = new SudokuBuilder().getNewPuzzle();
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          board[r][c].value = cyclicDigit(r, c);
          board[r][c].readonly = true;
        }
      }
      board[4][4].value = null;
      board[4][4].readonly = false;
      await rebuildWith(board);

      typeDigit(4, 4, '9');

      expect(puzzle.every((row) => row.every((cell) => cell.solution != null))).toBe(true);
      expect(pill()?.querySelector('.completion__message')?.textContent).toBe('Well done!');
    });

    it('stays quiet when the celebrate-completion setting is off', async () => {
      // the die-hard way: the player checks their own solutions, so the view
      // never watches the board for completion — the last value lands, and
      // nothing speaks
      await rebuildWith(nearlySolvedStamped());
      TestBed.inject(AppSettings).update({ celebrateCompletion: false });

      typeDigit(4, 4, '9');

      expect(pill()).toBeNull();
      expect(boardHasCelebrating()).toBe(false);
    });

    it('clears the verdict when the setting is turned off mid-celebration', async () => {
      // the pill is up — the player turns the feature off — and the next edit
      // carries the verdict with it (the check is gated, and a stale verdict
      // never outlives the toggle that disabled it)
      await rebuildWith(nearlySolvedStamped());
      typeDigit(4, 4, '9');
      expect(pill()).not.toBeNull();

      TestBed.inject(AppSettings).update({ celebrateCompletion: false });
      // the same digit toggles the filled cell off — a placed-value edit, so
      // the gated check runs and clears the verdict
      typeDigit(4, 4, '9');

      expect(pill()).toBeNull();
      expect(boardHasCelebrating()).toBe(false);
    });

    it('plays the fanfare with the celebration, and stays silent when the setting is off', async () => {
      // jsdom has no media engine — the global setup stubs play()/pause() —
      // so the prototype spy is the witness of the fanfare
      await rebuildWith(nearlySolvedStamped());
      const play = vi.spyOn(HTMLMediaElement.prototype, 'play');

      // sound effects on (the default): the last value lands and the
      // fanfare rides with the message
      typeDigit(4, 4, '9');
      expect(pill()).not.toBeNull();
      expect(play).toHaveBeenCalledTimes(1);
      expect(boardHasCelebrating()).toBe(true);

      // the toggle off: the celebration is silent — the card and the wave
      // still come (the setting gates the fanfare alone)
      await rebuildWith(nearlySolvedStamped());
      TestBed.inject(AppSettings).update({ soundEffects: false });
      play.mockClear();

      typeDigit(4, 4, '9');
      expect(pill()).not.toBeNull();
      expect(play).not.toHaveBeenCalled();
      expect(boardHasCelebrating()).toBe(true);

      play.mockRestore();
    });
  });

  /**
   * The keypad is the board's ONLY input surface (the key-bar is gone): its
   * Board/Cell toggle lives in the keypad's action row and flips the view's
   * `boardMode` through the two-way binding — seeded from the settings menu's
   * Default input mode at construction, per-session (the toggle never writes
   * the setting back).
   */
  describe('keypad board mode', () => {
    function board(): HTMLElement {
      return fixture.nativeElement.querySelector('app-sudoku-board');
    }

    /** The keypad's Board/Cell toggle. */
    function modeToggle(): HTMLButtonElement {
      return board().querySelector('.keypad__toggle') as HTMLButtonElement;
    }

    it('renders the keypad as the board’s only input surface', () => {
      // the key-bar is gone for good: no surface toggle on the controls row,
      // no key-bar in the board — the keypad is all there is
      expect(fixture.nativeElement.querySelector('app-keypad-control')).toBeNull();
      expect(board().querySelector('.keypad__container')).not.toBeNull();
      expect(board().querySelector('.value_selector__container')).toBeNull();
    });

    it('starts in cell mode — the toggle offers board mode', () => {
      expect(fixture.componentInstance.boardMode).toBe(false);
      // the toggle carries no on-state class of its own — the icon swap
      // carries the mode; the aria-label says what the next press does
      expect(modeToggle().getAttribute('aria-label')).toBe('switch to board mode');
    });

    it('the keypad toggle flips the mode — and back', () => {
      modeToggle().click();
      fixture.detectChanges();

      // the board's two-way binding carries the flip into the view's field
      expect(fixture.componentInstance.boardMode).toBe(true);
      // the icon swaps (crosshairs → table-cells) and the label follows
      expect(modeToggle().getAttribute('aria-label')).toBe('switch to cell mode');

      modeToggle().click();
      fixture.detectChanges();

      expect(fixture.componentInstance.boardMode).toBe(false);
      expect(modeToggle().getAttribute('aria-label')).toBe('switch to board mode');
    });

    it('seeds from the settings menu default', async () => {
      // gotcha 22: AppSettings reads the save once, at construction — the
      // non-default setting must be stored before the view (and with it the
      // service) is built
      localStorage.setItem('app_settings', JSON.stringify({ boardMode: true }));
      await TestBed.resetTestingModule();
      await configureWith('Intermediate');
      fixture = TestBed.createComponent(SudokuPlayComponent);
      fixture.detectChanges();

      expect(fixture.componentInstance.boardMode).toBe(true);
      expect(modeToggle().getAttribute('aria-label')).toBe('switch to cell mode');
    });

    it('the toggle is per-session — it never writes the setting back', () => {
      const settings = TestBed.inject(AppSettings);
      expect(settings.settings().boardMode).toBe(false);

      modeToggle().click();
      fixture.detectChanges();

      // the settings menu owns the persisted default; the keypad's toggle
      // only flips this session's mode
      expect(settings.settings().boardMode).toBe(false);
      expect(localStorage.getItem('app_settings')).toBeNull();
    });
  });

  describe('highlight numbers wiring', () => {
    it('passes the setting to the board — off, the bold echo stays quiet', async () => {
      // gotcha 22: AppSettings reads the save once, at construction — the
      // non-default setting must be stored before the view (and with it the
      // service) is built
      localStorage.setItem('app_settings', JSON.stringify({ highlightNumbers: false }));
      await TestBed.resetTestingModule();
      await configureWith('Intermediate');
      fixture = TestBed.createComponent(SudokuPlayComponent);
      fixture.detectChanges();

      // place a digit through the cell's own keyboard handler (gotcha 18):
      // the value lands and follows the selection as usual…
      const cells = fixture.nativeElement.querySelectorAll('app-sudoku-cell');
      (cells[1].querySelector('button') as HTMLButtonElement).dispatchEvent(
        new KeyboardEvent('keydown', { key: '5' }),
      );
      fixture.detectChanges();
      expect(puzzle[0][1].value).toBe('5');
      // …but the setting is off: the value-match echo never renders — no
      // cell wears the bold idiom, not even the two 5s (the keypad's own
      // filled look is the board's surface and unaffected — the board spec
      // pins it)
      expect(fixture.nativeElement.querySelectorAll('.cell__button.selected')).toHaveLength(0);
    });
  });
});
