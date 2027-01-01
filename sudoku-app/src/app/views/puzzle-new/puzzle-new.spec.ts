import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { By } from '@angular/platform-browser';
import type { CellRecognition } from 'sudoku-image-recognition/browser';
import { PuzzleNewComponent, PUZZLE_GENERATOR } from './puzzle-new';
import { ScanFailure, ScanResult, SudokuScanner } from '../../core/services/sudoku-scanner';
import { PhotoProcessor } from '../../core/services/photo-processor';
import { SudokuDataProvider } from '../../core/services/sudoku-data-provider';
import { SudokuCellComponent } from '../../sudoku/sudoku-board-component/sudoku-cell-component/sudoku-cell-component';
import { settle } from '../../testing/settle';

/** The grid the stub scanner answers with: three givens, everything else empty. */
const GRID: number[][] = [
  [1, 0, 0, 0, 5, 0, 0, 0, 3],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
];

/** Sample-1's ground-truth grid (the acceptance photo the recognizer and the
 *  solver specs pin too): a real puzzle the technique set solves — rated 1.5,
 *  the Novice band — so scanning or typing it earns a visible tier. */
const SAMPLE_1: number[][] = [
  [1, 8, 0, 0, 6, 2, 0, 0, 7],
  [0, 0, 2, 0, 0, 0, 0, 0, 3],
  [4, 5, 6, 0, 9, 0, 8, 0, 0],
  [0, 7, 0, 6, 0, 0, 1, 0, 8],
  [5, 0, 1, 0, 4, 0, 0, 0, 0],
  [0, 0, 0, 3, 0, 0, 5, 0, 0],
  [8, 0, 0, 0, 3, 0, 0, 0, 4],
  [2, 0, 0, 0, 0, 4, 0, 0, 5],
  [0, 3, 0, 0, 0, 7, 6, 0, 0],
];

/** A valid completed grid (the cyclic pattern), for the unique-but-unrated
 *  case — the same fixture the solver specs use. */
function fullGrid(): number[][] {
  const grid: number[][] = [];
  for (let r = 0; r < 9; r++) {
    const row: number[] = [];
    for (let c = 0; c < 9; c++) {
      row.push(((3 * (r % 3) + Math.floor(r / 3) + c) % 9) + 1);
    }
    grid.push(row);
  }
  return grid;
}

/** 18 clues with more than one solution: row 0 and a three-step cyclic shift
 *  of it in row 3 are fully filled (consistent — the shift keeps every column
 *  distinct), and the rest is empty. In any completion, rows 1 and 2 differ
 *  somewhere (a column cannot hold the same digit twice), and exchanging them
 *  keeps every row, column, and box valid — so there are always at least two
 *  solutions. (Same fixture the solution-counter and validity specs pin.) */
const AMBIGUOUS: number[][] = [
  [1, 2, 3, 4, 5, 6, 7, 8, 9],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [4, 5, 6, 7, 8, 9, 1, 2, 3],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
];

/** 17 clues with no solution — consistent (no digit repeats in a row, column,
 *  or box) yet unsolvable: row 0 holds 1–8 but leaves (0,3) empty, while
 *  (1,4) and (3,3) each hold a 9. The empty cell's row covers 1–8, its column
 *  covers 9, so all nine digits are spoken for and nothing can ever go in
 *  (0,3). The seven extra clues in the bottom-right box only bring the count
 *  to the 17-clue minimum for a unique puzzle; they cannot rescue (0,3).
 *  (Same fixture the solution-counter and validity specs pin.) */
const NO_SOLUTION: number[][] = [
  [1, 2, 3, 0, 4, 5, 6, 7, 8],
  [0, 0, 0, 0, 9, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 9, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 1, 2, 3],
  [0, 0, 0, 0, 0, 0, 4, 5, 6],
  [0, 0, 0, 0, 0, 0, 7, 0, 0],
];

/** 23 clues with exactly one solution that the 26-technique set cannot
 *  finish: Arto Inkala's 2006 "world's hardest sudoku" — unique (the counter
 *  proves it) and stuck after 85 applied techniques. A valid puzzle that
 *  rates `'Beyond Expert'`. (Same fixture the validity spec pins.) */
const BEYOND: number[][] = [
  [1, 0, 0, 0, 0, 7, 0, 9, 0],
  [0, 3, 0, 0, 2, 0, 0, 0, 8],
  [0, 0, 9, 6, 0, 0, 5, 0, 0],
  [0, 0, 5, 3, 0, 0, 9, 0, 0],
  [0, 1, 0, 0, 8, 0, 0, 0, 2],
  [6, 0, 0, 0, 0, 4, 0, 0, 0],
  [3, 0, 0, 0, 0, 0, 0, 1, 0],
  [0, 4, 0, 0, 0, 0, 0, 0, 7],
  [0, 0, 7, 0, 0, 0, 3, 0, 0],
];

/** Builds the stub's 81 per-cell recognitions (row-major, as the real
 *  recognizer returns them) for `grid`. Cells read as confident unless listed:
 *  `weak` entries give the cell's score/margin — a weak read, under the app's
 *  UNCERTAIN_SCORE / UNCERTAIN_MARGIN thresholds — and its runner-up digit
 *  (default 0, the recognizer's "no competition"); `inked` entries are empty
 *  cells with ink but no confident match. */
function recognitionsFor(
  weak: Record<string, { score: number; margin: number; runnerUp?: number }> = {},
  inked: string[] = [],
  grid: number[][] = GRID,
): CellRecognition[] {
  const cells: CellRecognition[] = [];
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const key = `${row},${col}`;
      const digit = grid[row][col];
      const w = weak[key];
      cells.push({
        index: row * 9 + col,
        row,
        col,
        digit,
        score: digit > 0 ? (w?.score ?? 0.9) : 0,
        margin: digit > 0 ? (w?.margin ?? 0.5) : 0,
        runnerUp: digit > 0 ? (w?.runnerUp ?? 0) : 0,
        normalizedWidth: digit > 0 ? 40 : 0,
        normalizedHeight: digit > 0 ? 40 : 0,
        componentArea: digit > 0 ? 300 : inked.includes(key) ? 80 : 0,
      });
    }
  }
  return cells;
}

class StubScanner {
  scans: Uint8Array[] = [];
  outcome: () => Promise<ScanResult> = () =>
    Promise.resolve({ grid: GRID, clues: 3, unrecognized: 0, recognitions: recognitionsFor() });

  scan(bytes: Uint8Array): Promise<ScanResult> {
    this.scans.push(bytes);
    return this.outcome();
  }
}

/** jsdom cannot decode or render images, so the processor answers with a fixed
 *  image object and fixed JPEG bytes: what is under test is the view's wiring,
 *  not the pixels. */
class StubProcessor {
  loaded: File[] = [];
  captures = 0;
  outcome: () => Promise<Uint8Array> = () => Promise.resolve(Uint8Array.from([7, 3, 1]));

  load(file: File) {
    this.loaded.push(file);
    return Promise.resolve({
      image: { width: 4, height: 4 } as unknown as HTMLImageElement,
      url: 'blob:stub',
    });
  }

  capture(): Promise<Uint8Array> {
    this.captures++;
    return this.outcome();
  }
}

/** Picks a photo through the view's hidden file input. */
function choosePhoto(fixture: ComponentFixture<PuzzleNewComponent>) {
  const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
  const file = { name: 'photo.jpg' } as unknown as File;
  Object.defineProperty(input, 'files', { value: [file] });
  input.dispatchEvent(new Event('change'));
}

/** Picks a photo and waits until the review overlay shows its stage: the first
 *  settle renders the overlay and starts the child's image load, the second
 *  lets that load resolve and renders the stage (zoneless timing, see `settle`). */
async function openReview(fixture: ComponentFixture<PuzzleNewComponent>) {
  choosePhoto(fixture);
  await settle(fixture);
  await settle(fixture);
}

/** Presses the review overlay's "Scan photo" button. */
function confirmReview(fixture: ComponentFixture<PuzzleNewComponent>) {
  (fixture.nativeElement.querySelector('.review__scan') as HTMLButtonElement).click();
}

describe('PuzzleNewComponent scan', () => {
  let scanner: StubScanner;
  let processor: StubProcessor;
  let fixture: ComponentFixture<PuzzleNewComponent>;

  beforeEach(async () => {
    scanner = new StubScanner();
    processor = new StubProcessor();
    await TestBed.configureTestingModule({
      imports: [PuzzleNewComponent],
      providers: [
        provideRouter([]),
        { provide: SudokuScanner, useValue: scanner },
        { provide: PhotoProcessor, useValue: processor },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PuzzleNewComponent);
    fixture.detectChanges();
  });

  it('opens the review overlay for a picked photo instead of scanning at once', async () => {
    await openReview(fixture);

    expect(processor.loaded).toHaveLength(1);
    expect(scanner.scans).toHaveLength(0);
    expect(fixture.componentInstance.reviewFile).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-photo-review')).not.toBeNull();
  });

  it('the picker takes camera photos and images already on the device', () => {
    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.accept).toBe('image/*');
    expect(input.hasAttribute('capture')).toBe(false);
  });

  it('replaces the board with the recognized givens as readonly clues', async () => {
    await openReview(fixture);
    confirmReview(fixture);
    await settle(fixture);

    const puzzle = fixture.componentInstance.puzzle;
    expect(puzzle[0][0].value).toBe('1');
    expect(puzzle[0][0].readonly).toBe(true);
    expect(puzzle[0][4].value).toBe('5');
    expect(puzzle[0][4].readonly).toBe(true);
    expect(puzzle[1][3].value).toBeNull();
    expect(puzzle[1][3].readonly).toBe(false);
    expect(processor.captures).toBe(1);
    expect(scanner.scans[0]).toEqual(Uint8Array.from([7, 3, 1]));
    expect(fixture.componentInstance.message).toBe('3 clues read');
    expect(fixture.componentInstance.scanning).toBe(false);
    expect(fixture.componentInstance.reviewFile).toBeNull();
    expect(fixture.nativeElement.querySelector('.busy__overlay')).toBeNull();
    expect(fixture.nativeElement.querySelector('.busy__message')?.textContent).toContain(
      '3 clues read',
    );
  });

  it('flags weak reads and unreadable cells for the user to check', async () => {
    scanner.outcome = () =>
      Promise.resolve({
        grid: GRID,
        clues: 3,
        unrecognized: 1,
        recognitions: recognitionsFor(
          {
            '0,0': { score: 0.5, margin: 0.4, runnerUp: 6 },
            '0,4': { score: 0.9, margin: 0.02, runnerUp: 2 },
          },
          ['1,3'],
        ),
      });
    await openReview(fixture);
    confirmReview(fixture);
    await settle(fixture);

    const puzzle = fixture.componentInstance.puzzle;
    expect(puzzle[0][0].needsCheck).toBe(true); // weak score: prefilled guess, flagged
    expect(puzzle[0][4].needsCheck).toBe(true); // narrow margin over the runner-up
    expect(puzzle[0][8].needsCheck).toBe(false); // confident read: not flagged
    expect(puzzle[1][3].value).toBeNull(); // ink, no match: left empty ...
    expect(puzzle[1][3].needsCheck).toBe(true); // ... but flagged
    expect(puzzle[2][2].needsCheck).toBe(false); // clean empty cell stays clean
    expect(fixture.componentInstance.message).toBe('3 clues read, 3 cell(s) need checking');
  });

  it('stores the check picker suggestions on the flagged cells', async () => {
    scanner.outcome = () =>
      Promise.resolve({
        grid: GRID,
        clues: 3,
        unrecognized: 1,
        recognitions: recognitionsFor(
          {
            '0,0': { score: 0.5, margin: 0.4, runnerUp: 6 },
            '0,4': { score: 0.9, margin: 0.02, runnerUp: 2 },
          },
          ['1,3'],
        ),
      });
    await openReview(fixture);
    confirmReview(fixture);
    await settle(fixture);

    const puzzle = fixture.componentInstance.puzzle;
    // a weak guess suggests the guess first, then the runner-up ...
    expect(puzzle[0][0].checkCandidates).toEqual(['1', '6']);
    expect(puzzle[0][4].checkCandidates).toEqual(['5', '2']);
    // ... an ink-but-unreadable cell has no guess, only its runner-up (none here)
    expect(puzzle[1][3].checkCandidates).toEqual([]);
    // and a confident read carries no suggestions at all
    expect(puzzle[0][8].checkCandidates).toBeUndefined();
  });

  it('shows the busy indicator while the photo is being read', async () => {
    scanner.outcome = () => new Promise<ScanResult>(() => {});
    await openReview(fixture);
    confirmReview(fixture);
    await settle(fixture);

    // the review is gone the moment "Scan photo" is pressed: the busy overlay
    // over the board is the only thing on screen until the puzzle arrives
    expect(fixture.nativeElement.querySelector('app-photo-review')).toBeNull();
    expect(fixture.componentInstance.scanning).toBe(true);
    const overlay = fixture.nativeElement.querySelector('.busy__overlay') as HTMLElement;
    expect(overlay.textContent).toContain('Reading the photo');
  });

  it('puts the busy overlay on screen before the scan starts', async () => {
    // Regression: recognition hogging the main thread right away let a fast
    // scan finish between two paints, so the overlay — though in the DOM — was
    // never seen spinning. The scan must wait for the overlay to paint, which
    // is observable here as the overlay already being in the DOM (a synchronous
    // change-detection pass ran) when `scan` is called.
    let overlayAtScanCall: boolean | null = null;
    scanner.outcome = () => {
      overlayAtScanCall = fixture.nativeElement.querySelector('.busy__overlay') !== null;
      return Promise.resolve({
        grid: GRID,
        clues: 3,
        unrecognized: 0,
        recognitions: recognitionsFor(),
      });
    };
    await openReview(fixture);
    confirmReview(fixture);
    await settle(fixture);

    expect(scanner.scans).toHaveLength(1);
    expect(overlayAtScanCall).toBe(true);
  });

  it('shows the failure when the scan bytes cannot be produced', async () => {
    processor.outcome = () => Promise.reject(new ScanFailure('The photo could not be read.'));
    const before = fixture.componentInstance.puzzle;

    await openReview(fixture);
    confirmReview(fixture);
    await settle(fixture);

    expect(fixture.componentInstance.message).toBe('The photo could not be read.');
    expect(fixture.componentInstance.puzzle).toBe(before);
    expect(fixture.componentInstance.scanning).toBe(false);
    expect(scanner.scans).toHaveLength(0);
  });

  it('shows the failure message and leaves the board untouched', async () => {
    scanner.outcome = () =>
      Promise.reject(new ScanFailure('No sudoku grid was found in the photo.'));
    const before = fixture.componentInstance.puzzle;

    await openReview(fixture);
    confirmReview(fixture);
    await settle(fixture);

    expect(fixture.componentInstance.message).toBe('No sudoku grid was found in the photo.');
    expect(fixture.componentInstance.puzzle).toBe(before);
    expect(fixture.componentInstance.scanning).toBe(false);
    expect(fixture.nativeElement.querySelector('.busy__overlay')).toBeNull();
    expect(fixture.nativeElement.querySelector('.busy__message')?.textContent).toContain(
      'No sudoku grid was found in the photo.',
    );
  });

  it('cancel closes the review without scanning', async () => {
    await openReview(fixture);

    (fixture.nativeElement.querySelector('.review__bar button') as HTMLButtonElement).click();
    await settle(fixture);

    expect(fixture.componentInstance.reviewFile).toBeNull();
    expect(scanner.scans).toHaveLength(0);
  });

  it('the scan control opens the photo picker, and not twice while busy', () => {
    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    const opened = vi.fn();
    input.click = opened;

    (fixture.nativeElement.querySelector('app-scan-control button') as HTMLButtonElement).click();
    expect(opened).toHaveBeenCalledTimes(1);

    fixture.componentInstance.scanning = true;
    (fixture.nativeElement.querySelector('app-scan-control button') as HTMLButtonElement).click();
    expect(opened).toHaveBeenCalledTimes(1);
  });
});

describe('PuzzleNewComponent play gating', () => {
  let scanner: StubScanner;
  let processor: StubProcessor;
  let fixture: ComponentFixture<PuzzleNewComponent>;
  let router: Router;
  let savePuzzle: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    scanner = new StubScanner();
    processor = new StubProcessor();
    savePuzzle = vi.fn();
    await TestBed.configureTestingModule({
      imports: [PuzzleNewComponent],
      providers: [
        provideRouter([]),
        { provide: SudokuScanner, useValue: scanner },
        { provide: PhotoProcessor, useValue: processor },
        { provide: SudokuDataProvider, useValue: { savePuzzle } },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    // a spy calls through by default: stub navigation so the test never
    // actually routes (empty routes would fail the navigation)
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(PuzzleNewComponent);
    fixture.detectChanges();
  });

  /** Presses the view's Play control. */
  function pressPlay() {
    (fixture.nativeElement.querySelector('app-play-control button') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  /** Types a digit onto a cell through its keyboard path — the production
   *  input path: the event marks the view dirty (the app is zoneless) and the
   *  cell emits its edit so the board revalidates. Mutating the cell object
   *  directly would be invisible to both. */
  function typeDigit(row: number, col: number, digit: string) {
    const button = fixture.debugElement
      .queryAll(By.directive(SudokuCellComponent))
      [row * 9 + col].query(By.css('button')).nativeElement as HTMLButtonElement;
    button.dispatchEvent(new KeyboardEvent('keydown', { key: digit }));
    fixture.detectChanges();
  }

  /** Scans `grid` through the stub and waits for the board to land. */
  async function scan(grid: number[][]) {
    scanner.outcome = () =>
      Promise.resolve({
        grid,
        clues: grid.flat().filter((d) => d > 0).length,
        unrecognized: 0,
        recognitions: recognitionsFor({}, [], grid),
      });
    await openReview(fixture);
    confirmReview(fixture);
    await settle(fixture);
  }

  it('plays a unique puzzle and carries its tier', async () => {
    // sample-1: a real published puzzle — exactly one solution, so Play lets
    // it through and the rated tier rides along in the save
    await scan(SAMPLE_1);

    pressPlay();

    expect(savePuzzle).toHaveBeenCalledWith(fixture.componentInstance.puzzle, 'Novice');
    expect(router.navigate).toHaveBeenCalledWith(['play']);
  });

  it('stamps the puzzle\'s solution onto every cell before saving', async () => {
    // the solve view's wrong-entry marking (and the hint's wrong-entry gate)
    // compares entries against the stored solution — so Play derives the
    // unique completion once and stamps every cell with it, and the solver
    // never runs mid-game
    await scan(SAMPLE_1);

    pressPlay();

    const puzzle = fixture.componentInstance.puzzle;
    expect(puzzle.every((row) => row.every((cell) => cell.solution != null))).toBe(true);
    // the stamps agree with the clues: a given's stored solution is the given
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (puzzle[r][c].readonly) {
          expect(puzzle[r][c].solution).toBe(puzzle[r][c].value);
        }
      }
    }
  });

  it('blocks play while entered clues conflict, and lets the resolved puzzle through', () => {
    const puzzle = fixture.componentInstance.puzzle;
    // two 5s side by side in row 0: the board marks the pair live
    typeDigit(0, 0, '5');
    typeDigit(0, 1, '5');

    expect(fixture.nativeElement.querySelectorAll('.conflicting')).toHaveLength(2);

    pressPlay();

    // blocked: nothing saved, no navigation, and the message points at the
    // highlighted cells
    expect(savePuzzle).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(fixture.componentInstance.message).toBe(
      '2 conflicting clue(s) — resolve the highlighted cells to play.',
    );
    expect(fixture.nativeElement.querySelector('.busy__message')?.textContent).toContain(
      'conflicting',
    );

    // the user clears the pair by pressing each cell's own digit again (a
    // PUZZLE-mode toggle), then finishes sample-1 around them: every edit
    // re-assesses the board, and the unique, rated puzzle is let through
    for (const col of [0, 1]) {
      const cell = fixture.debugElement
        .queryAll(By.directive(SudokuCellComponent))
        [col].query(By.css('button')).nativeElement as HTMLButtonElement;
      cell.dispatchEvent(new KeyboardEvent('keydown', { key: '5' }));
      fixture.detectChanges();
    }
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        const digit = SAMPLE_1[row][col];
        if (digit > 0) typeDigit(row, col, String(digit));
      }
    }

    expect(puzzle[0][0].value).toBe('1');
    expect(puzzle[0][1].value).toBe('8');
    expect(fixture.nativeElement.querySelectorAll('.conflicting')).toHaveLength(0);

    pressPlay();

    expect(savePuzzle).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['play']);
  });

  it("marks a scan's conflicting clues as soon as they land on the board", async () => {
    // a scan that read a 1 twice in row 0 (the worst failure mode: a wrong
    // readonly clue — here the user sees the conflict immediately)
    const grid: number[][] = Array.from({ length: 9 }, () => Array(9).fill(0));
    grid[0][0] = 1;
    grid[0][1] = 1;
    scanner.outcome = () =>
      Promise.resolve({
        grid,
        clues: 2,
        unrecognized: 0,
        recognitions: recognitionsFor({}, [], grid),
      });

    await openReview(fixture);
    confirmReview(fixture);
    await settle(fixture);

    expect(fixture.componentInstance.puzzle[0][0].value).toBe('1');
    expect(fixture.componentInstance.puzzle[0][1].value).toBe('1');
    expect(fixture.componentInstance.message).toBe('2 clues read');
    expect(fixture.nativeElement.querySelectorAll('.conflicting')).toHaveLength(2);
    // a conflicting board is not rated (the same gate Play uses)
    expect(fixture.componentInstance.tier).toBeNull();

    pressPlay();

    expect(router.navigate).not.toHaveBeenCalled();
    expect(savePuzzle).not.toHaveBeenCalled();
    expect(fixture.componentInstance.message).toBe(
      '2 conflicting clue(s) — resolve the highlighted cells to play.',
    );
  });
});

describe('PuzzleNewComponent difficulty', () => {
  let scanner: StubScanner;
  let processor: StubProcessor;
  let fixture: ComponentFixture<PuzzleNewComponent>;
  let router: Router;
  let savePuzzle: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    scanner = new StubScanner();
    processor = new StubProcessor();
    savePuzzle = vi.fn();
    await TestBed.configureTestingModule({
      imports: [PuzzleNewComponent],
      providers: [
        provideRouter([]),
        { provide: SudokuScanner, useValue: scanner },
        { provide: PhotoProcessor, useValue: processor },
        { provide: SudokuDataProvider, useValue: { savePuzzle } },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(PuzzleNewComponent);
    fixture.detectChanges();
  });

  /** Types a digit onto a cell through its keyboard path — the production
   *  input path (see the play-gating block's note on why cell objects are
   *  never mutated directly). */
  function typeDigit(row: number, col: number, digit: string) {
    const button = fixture.debugElement
      .queryAll(By.directive(SudokuCellComponent))
      [row * 9 + col].query(By.css('button')).nativeElement as HTMLButtonElement;
    button.dispatchEvent(new KeyboardEvent('keydown', { key: digit }));
    fixture.detectChanges();
  }

  /** Scans `grid` through the stub and waits for the board to land. */
  async function scan(grid: number[][]) {
    scanner.outcome = () =>
      Promise.resolve({
        grid,
        clues: grid.flat().filter((d) => d > 0).length,
        unrecognized: 0,
        recognitions: recognitionsFor({}, [], grid),
      });
    await openReview(fixture);
    confirmReview(fixture);
    await settle(fixture);
  }

  /** Presses the view's Play control. */
  function pressPlay() {
    (fixture.nativeElement.querySelector('app-play-control button') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  function chip(): HTMLElement | null {
    return fixture.nativeElement.querySelector('.difficulty-chip');
  }

  function note(): HTMLElement | null {
    return fixture.nativeElement.querySelector('.difficulty__note');
  }

  it('shows the clue minimum for the blank board — there is nothing to rate yet', () => {
    expect(fixture.componentInstance.tier).toBeNull();
    expect(chip()).toBeNull();
    // the row itself is always there: the board never resizes when a rating
    // appears or disappears — and a blank board is a too-few board, so the
    // note (not silence) occupies the row
    expect(fixture.nativeElement.querySelector('.difficulty__container')).not.toBeNull();
    expect(note()?.textContent).toBe('A valid puzzle needs at least 17 clues — 0 placed.');
  });

  it('rates a scanned puzzle and shows its tier above the board', async () => {
    await scan(SAMPLE_1);

    expect(fixture.componentInstance.tier).toBe('Novice');
    expect(chip()?.textContent).toBe('Novice');
    expect(chip()?.getAttribute('data-tier')).toBe('Novice');
    expect(fixture.nativeElement.querySelector('.difficulty__label')?.textContent).toContain(
      'Difficulty',
    );
    // a valid puzzle says nothing in the note slot — the chip speaks
    expect(note()).toBeNull();
  });

  it('re-rates on every placed-value edit, so a typed puzzle earns its tier', () => {
    // typing sample-1's clues one by one: each keystroke re-assesses the board
    // (the cell's edit reaches the view through the board's `edited` output),
    // and the finished puzzle — unique, solvable, rated 1.5 — shows its tier
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        const digit = SAMPLE_1[row][col];
        if (digit > 0) typeDigit(row, col, String(digit));
      }
    }

    expect(fixture.componentInstance.tier).toBe('Novice');
    expect(chip()?.textContent).toBe('Novice');
    expect(note()).toBeNull();
  });

  it('shows no tier while entered clues conflict', () => {
    typeDigit(0, 0, '5');
    typeDigit(0, 1, '5');

    // the conflict gate (the same one Play uses) outranks the rating: a
    // conflicting board is never rated, however solvable it might become —
    // and the row stays blank, because the board's live marks already say it
    expect(fixture.nativeElement.querySelectorAll('.conflicting')).toHaveLength(2);
    expect(fixture.componentInstance.tier).toBeNull();
    expect(chip()).toBeNull();
    expect(note()).toBeNull();
  });

  it('flags a too-few board, and blocks play until the minimum is met', () => {
    typeDigit(0, 0, '5');
    typeDigit(0, 4, '3');
    typeDigit(2, 2, '7');

    // a work-in-progress note, not a defect: subdued, not conflict-red
    expect(chip()).toBeNull();
    expect(note()?.textContent).toBe('A valid puzzle needs at least 17 clues — 3 placed.');
    expect(note()?.classList.contains('problem')).toBe(false);

    pressPlay();

    // the toast repeats the row's note verbatim
    expect(savePuzzle).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(fixture.componentInstance.message).toBe(
      'A valid puzzle needs at least 17 clues — 3 placed.',
    );
  });

  it('flags a multi-solution board, and blocks play', async () => {
    await scan(AMBIGUOUS);

    expect(chip()).toBeNull();
    expect(note()?.textContent).toBe(
      'More than one solution — the clues do not pin the puzzle down.',
    );
    expect(note()?.classList.contains('problem')).toBe(true);

    pressPlay();

    expect(savePuzzle).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(fixture.componentInstance.message).toBe(
      'More than one solution — the clues do not pin the puzzle down.',
    );
  });

  it('flags a consistent-but-unsolvable board, and blocks play', async () => {
    await scan(NO_SOLUTION);

    expect(chip()).toBeNull();
    expect(note()?.textContent).toBe('No solution exists for these clues.');
    expect(note()?.classList.contains('problem')).toBe(true);

    pressPlay();

    expect(savePuzzle).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(fixture.componentInstance.message).toBe('No solution exists for these clues.');
  });

  it('shows no tier for a solved board — unique, but there is nothing to rate', async () => {
    // a completed grid has exactly one completion — itself — but its solve
    // trace is empty, so there is no difficulty to rate: no chip, no note
    await scan(fullGrid());

    expect(fixture.componentInstance.tier).toBeNull();
    expect(chip()).toBeNull();
    expect(note()).toBeNull();
  });

  it("rates a puzzle the technique set cannot finish 'Beyond Expert', and still plays it", async () => {
    // a valid puzzle — the counter proves exactly one solution — that is
    // harder than anything the guide teaches: the chip says so (the
    // explanation lives in the strategies guide, not on the row), and Play
    // lets it through (the rating is a verdict about the technique set, not
    // a defect)
    await scan(BEYOND);

    expect(fixture.componentInstance.tier).toBe('Beyond Expert');
    expect(chip()?.textContent).toBe('Beyond Expert');
    expect(chip()?.getAttribute('data-tier')).toBe('Beyond Expert');
    expect(note()).toBeNull();

    pressPlay();

    expect(savePuzzle).toHaveBeenCalledWith(fixture.componentInstance.puzzle, 'Beyond Expert');
    expect(router.navigate).toHaveBeenCalledWith(['play']);
  });

  it('saves the rated tier with the puzzle', async () => {
    await scan(SAMPLE_1);

    pressPlay();

    expect(savePuzzle).toHaveBeenCalledWith(fixture.componentInstance.puzzle, 'Novice');
  });

  it('reset clears the rating with the board', async () => {
    await scan(SAMPLE_1);
    expect(fixture.componentInstance.tier).toBe('Novice');

    (fixture.nativeElement.querySelector('app-reset-control button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(fixture.componentInstance.tier).toBeNull();
    expect(chip()).toBeNull();
    // the blank board is a too-few board: the note takes the row
    expect(note()?.textContent).toBe('A valid puzzle needs at least 17 clues — 0 placed.');
  });
});

describe('PuzzleNewComponent generate', () => {
  let scanner: StubScanner;
  let processor: StubProcessor;
  let fixture: ComponentFixture<PuzzleNewComponent>;
  // The generator is a pure module with its own spec (sudoku-generator.spec.ts);
  // here its dig-and-rate loop is stubbed through the PUZZLE_GENERATOR token so
  // the view specs steer the outcome deterministically (the test bundle inlines
  // source modules, so `vi.mock` cannot reach them — a provided token can).
  let generatePuzzle: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    scanner = new StubScanner();
    processor = new StubProcessor();
    generatePuzzle = vi.fn();
    await TestBed.configureTestingModule({
      imports: [PuzzleNewComponent],
      providers: [
        provideRouter([]),
        { provide: SudokuScanner, useValue: scanner },
        { provide: PhotoProcessor, useValue: processor },
        { provide: PUZZLE_GENERATOR, useValue: generatePuzzle },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PuzzleNewComponent);
    fixture.detectChanges();
  });

  function wandButton(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('app-generate-control button') as HTMLButtonElement;
  }

  /** Presses the wand and waits for the difficulty modal to open. */
  async function openModal() {
    wandButton().click();
    await settle(fixture);
  }

  function modal(): HTMLElement | null {
    return fixture.nativeElement.querySelector('.generate-modal');
  }

  /** The modal's tier button wearing `label`, or undefined. */
  function tierOption(label: string): HTMLButtonElement | undefined {
    const options = Array.from(
      fixture.nativeElement.querySelectorAll(
        '.generate-modal__option',
      ) as NodeListOf<HTMLButtonElement>,
    );
    return options.find((option) => option.textContent?.trim() === label);
  }

  /** Presses a tier option and waits for the generation to land. */
  async function pickTier(label: string) {
    tierOption(label)!.click();
    await settle(fixture);
    await settle(fixture);
  }

  it('the wand opens the difficulty modal', async () => {
    expect(modal()).toBeNull();

    await openModal();

    expect(modal()).not.toBeNull();
    // the six generatable tiers, in the guide's own scale order — 'Beyond
    // Expert' last: served from the curated pattern library, not dug
    const labels = Array.from(
      fixture.nativeElement.querySelectorAll(
        '.generate-modal__option',
      ) as NodeListOf<HTMLButtonElement>,
    ).map((option) => option.textContent?.trim());
    expect(labels).toEqual([
      'Novice',
      'Beginner',
      'Intermediate',
      'Advanced',
      'Expert',
      'Beyond Expert',
    ]);
    // every option wears its tier's colours (the shared chip class)
    expect(tierOption('Expert')!.getAttribute('data-tier')).toBe('Expert');
    // the difficulty row underneath keeps its own content — the modal floats
    // above and never swaps the row (a blank board is a too-few board)
    expect(fixture.nativeElement.querySelector('.difficulty__note')?.textContent).toBe(
      'A valid puzzle needs at least 17 clues — 0 placed.',
    );
  });

  it('closes via the ✕ button, a backdrop tap, or Escape — without generating', async () => {
    await openModal();

    const closeButton = fixture.nativeElement.querySelector(
      '.generate-modal__close',
    ) as HTMLButtonElement;
    closeButton.click();
    await settle(fixture);
    expect(modal()).toBeNull();

    await openModal();
    (modal() as HTMLElement).click(); // the backdrop (the card stops propagation)
    await settle(fixture);
    expect(modal()).toBeNull();

    await openModal();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle(fixture);
    expect(modal()).toBeNull();

    expect(generatePuzzle).not.toHaveBeenCalled();
  });

  it('generates: replaces the board with the clues as readonly givens and rates it', async () => {
    generatePuzzle.mockReturnValue({ grid: SAMPLE_1, tier: 'Novice', exact: true });

    await openModal();
    await pickTier('Novice');

    expect(generatePuzzle).toHaveBeenCalledWith({ tier: 'Novice' });
    // the modal closes and the busy overlay is gone
    expect(modal()).toBeNull();
    expect(fixture.nativeElement.querySelector('.busy__overlay')).toBeNull();
    // the grid landed as readonly givens — the same shape a scan's clues get
    const clues = SAMPLE_1.flat().filter((digit) => digit > 0).length;
    expect(fixture.componentInstance.puzzle.flat().filter((cell) => cell.readonly)).toHaveLength(
      clues,
    );
    // the assessment ran on the new board: sample-1 rates Novice, and a
    // unique puzzle leaves the note slot silent
    expect(fixture.componentInstance.tier).toBe('Novice');
    expect(fixture.nativeElement.querySelector('.difficulty-chip')?.textContent).toBe('Novice');
    expect(fixture.componentInstance.message).toBeNull();
  });

  it('generates Beyond Expert through the picker — the pattern path, no toast', async () => {
    // the sixth option asks the generator for the pattern-served tier; a
    // served variant rates Beyond Expert, so no closest-tier toast fires
    generatePuzzle.mockReturnValue({ grid: SAMPLE_1, tier: 'Beyond Expert', exact: true });

    await openModal();
    expect(tierOption('Beyond Expert')!.getAttribute('data-tier')).toBe('Beyond Expert');
    await pickTier('Beyond Expert');

    expect(generatePuzzle).toHaveBeenCalledWith({ tier: 'Beyond Expert' });
    expect(modal()).toBeNull();
    expect(fixture.componentInstance.message).toBeNull();
    // the grid landed as readonly givens, like every other tier
    expect(fixture.componentInstance.puzzle.flat().some((cell) => cell.readonly)).toBe(true);
  });

  it('puts the busy overlay on screen before the generation starts', async () => {
    // gotcha 9 again: digging blocks the main thread, so the overlay must be
    // painted *before* `generatePuzzle` runs — the mock checks the DOM at that
    // exact moment, and the spinner says what the board is doing
    let overlayAtGenerate: boolean | null = null;
    let overlayText: string | null = null;
    generatePuzzle.mockImplementation(() => {
      overlayAtGenerate = fixture.nativeElement.querySelector('.busy__overlay') !== null;
      overlayText = fixture.nativeElement.querySelector('.busy__text')?.textContent ?? null;
      return { grid: SAMPLE_1, tier: 'Novice', exact: true };
    });

    await openModal();
    await pickTier('Novice');

    expect(overlayAtGenerate).toBe(true);
    expect(overlayText).toContain('Generating');
  });

  it('toasts the closest tier when the exact one was out of reach', async () => {
    generatePuzzle.mockReturnValue({ grid: SAMPLE_1, tier: 'Advanced', exact: false });

    await openModal();
    await pickTier('Expert');

    // the closest puzzle still lands on the board — the toast explains the miss
    expect(fixture.componentInstance.message).toBe(
      'No exact Expert puzzle found — the closest was Advanced.',
    );
    expect(fixture.componentInstance.puzzle.flat().some((cell) => cell.readonly)).toBe(true);
  });

  it('toasts and keeps the board when the generator gives up', async () => {
    generatePuzzle.mockReturnValue(null);

    await openModal();
    await pickTier('Expert');

    expect(fixture.componentInstance.message).toBe(
      'Could not generate a puzzle — please try again.',
    );
    // the untouched board keeps its row: a blank board is a too-few board
    expect(fixture.nativeElement.querySelector('.difficulty__note')?.textContent).toBe(
      'A valid puzzle needs at least 17 clues — 0 placed.',
    );
  });
});
