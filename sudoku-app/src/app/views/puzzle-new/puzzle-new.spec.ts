import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PuzzleNewComponent } from './puzzle-new';
import { ScanFailure, ScanResult, SudokuScanner } from '../../core/services/sudoku-scanner';
import { PhotoProcessor } from '../../core/services/photo-processor';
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

class StubScanner {
  scans: Uint8Array[] = [];
  outcome: () => Promise<ScanResult> = () =>
    Promise.resolve({ grid: GRID, clues: 3, unrecognized: 0 });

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
    expect(fixture.nativeElement.querySelector('.scan__overlay')).toBeNull();
    expect(fixture.nativeElement.querySelector('.scan__message')?.textContent).toContain(
      '3 clues read',
    );
  });

  it('names the cells the recognizer left empty so the user checks them', async () => {
    scanner.outcome = () => Promise.resolve({ grid: GRID, clues: 3, unrecognized: 2 });
    await openReview(fixture);
    confirmReview(fixture);
    await settle(fixture);
    expect(fixture.componentInstance.message).toBe(
      '3 clues read, 2 cell(s) left empty - check them',
    );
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
    const overlay = fixture.nativeElement.querySelector('.scan__overlay') as HTMLElement;
    expect(overlay.textContent).toContain('Reading the photo');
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
    expect(fixture.nativeElement.querySelector('.scan__overlay')).toBeNull();
    expect(fixture.nativeElement.querySelector('.scan__message')?.textContent).toContain(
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
