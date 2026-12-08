import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PuzzleNewComponent } from './puzzle-new';
import { ScanFailure, ScanResult, SudokuScanner } from '../../core/services/sudoku-scanner';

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

/** Picks a photo through the view's hidden file input. jsdom's File has no
 *  arrayBuffer(), so the double provides the one method the view uses.
 */
function choosePhoto(fixture: ComponentFixture<PuzzleNewComponent>, bytes: number[]) {
  const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
  const file = {
    name: 'photo.jpg',
    arrayBuffer: () => Promise.resolve(Uint8Array.from(bytes).buffer),
  } as unknown as File;
  Object.defineProperty(input, 'files', { value: [file] });
  input.dispatchEvent(new Event('change'));
}

describe('PuzzleNewComponent scan', () => {
  let scanner: StubScanner;
  let fixture: ComponentFixture<PuzzleNewComponent>;

  beforeEach(async () => {
    scanner = new StubScanner();
    await TestBed.configureTestingModule({
      imports: [PuzzleNewComponent],
      providers: [provideRouter([]), { provide: SudokuScanner, useValue: scanner }],
    }).compileComponents();

    fixture = TestBed.createComponent(PuzzleNewComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('replaces the board with the recognized givens as readonly clues', async () => {
    choosePhoto(fixture, [7, 3, 1]);
    await fixture.whenStable();
    fixture.detectChanges();

    const puzzle = fixture.componentInstance.puzzle;
    expect(puzzle[0][0].value).toBe('1');
    expect(puzzle[0][0].readonly).toBe(true);
    expect(puzzle[0][4].value).toBe('5');
    expect(puzzle[0][4].readonly).toBe(true);
    expect(puzzle[1][3].value).toBeNull();
    expect(puzzle[1][3].readonly).toBe(false);
    expect(scanner.scans[0]).toEqual(Uint8Array.from([7, 3, 1]));
    expect(fixture.componentInstance.message).toBe('3 clues read');
    expect(fixture.componentInstance.scanning).toBe(false);
    expect(fixture.nativeElement.querySelector('.scan__overlay')).toBeNull();
    expect(fixture.nativeElement.querySelector('.scan__message')?.textContent).toContain('3 clues read');
  });

  it('names the cells the recognizer left empty so the user checks them', async () => {
    scanner.outcome = () => Promise.resolve({ grid: GRID, clues: 3, unrecognized: 2 });
    choosePhoto(fixture, [7]);
    await fixture.whenStable();
    expect(fixture.componentInstance.message).toBe('3 clues read, 2 cell(s) left empty - check them');
  });

  it('shows the busy indicator while the photo is being read', () => {
    scanner.outcome = () => new Promise<ScanResult>(() => {});
    choosePhoto(fixture, [7]);
    fixture.detectChanges();

    expect(fixture.componentInstance.scanning).toBe(true);
    const overlay = fixture.nativeElement.querySelector('.scan__overlay') as HTMLElement;
    expect(overlay.textContent).toContain('Reading the photo');
  });

  it('shows the failure message and leaves the board untouched', async () => {
    scanner.outcome = () =>
      Promise.reject(new ScanFailure('No sudoku grid was found in the photo.'));
    const before = fixture.componentInstance.puzzle;

    choosePhoto(fixture, [7]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance.message).toBe('No sudoku grid was found in the photo.');
    expect(fixture.componentInstance.puzzle).toBe(before);
    expect(fixture.componentInstance.scanning).toBe(false);
    expect(fixture.nativeElement.querySelector('.scan__overlay')).toBeNull();
    expect(fixture.nativeElement.querySelector('.scan__message')?.textContent).toContain(
      'No sudoku grid was found in the photo.',
    );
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
