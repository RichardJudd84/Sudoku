import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { SudokuPlayComponent } from './sudoku-play';
import { SudokuDataProvider } from '../../core/services/sudoku-data-provider';
import { SudokuBuilder } from '../../core/services/sudoku-builder';
import { SudokuPuzzle } from '../../sudoku/models/sudoku-models';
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
    // a legacy save (or a puzzle the technique set could not rate): the row
    // stays reserved so the board never jumps, but nothing is claimed
    await TestBed.resetTestingModule();
    await configureWith(undefined);
    fixture = TestBed.createComponent(SudokuPlayComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.tier).toBeUndefined();
    expect(chip()).toBeNull();
    expect(fixture.nativeElement.querySelector('.difficulty__container')).not.toBeNull();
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

  it('new game navigates to the new-puzzle view', () => {
    (fixture.nativeElement.querySelector('app-new-control button') as HTMLButtonElement).click();

    expect(router.navigate).toHaveBeenCalledWith(['new']);
  });
});
