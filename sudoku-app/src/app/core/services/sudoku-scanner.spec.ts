import { TestBed } from '@angular/core/testing';
import type { CellRecognition } from 'sudoku-image-recognition/browser';
import { ScanFailure, SudokuScanner, checkCandidatesFor } from './sudoku-scanner';

// The recognizer is imported dynamically by the service, so the mock provides the
// same shape as the real browser entry: the parse function and the error class.
// vi.mock is hoisted above the imports, so the canned outcome is keyed off the
// first byte of the image and the mock stays self-contained. The mock also keeps
// its own call log, so the tests can check the module is loaded only once.
vi.mock('sudoku-image-recognition/browser', () => {
  class MockParseError extends Error {
    readonly code: string;

    constructor(code: string, message: string) {
      super(message);
      this.name = 'SudokuParseError';
      this.code = code;
    }
  }

  const grid = [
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

  const calls: number[] = [];
  // The mock mirrors the browser entry's result shape: the 81 per-cell
  // recognitions behind the grid, with fabricated confidence fields.
  const recognitions = grid.flatMap((row, r) =>
    row.map((digit, c) => ({
      index: r * 9 + c,
      row: r,
      col: c,
      digit,
      score: digit > 0 ? 0.8 : 0,
      margin: digit > 0 ? 0.5 : 0,
      runnerUp: digit > 0 ? 2 : 0,
      normalizedWidth: digit > 0 ? 40 : 0,
      normalizedHeight: digit > 0 ? 40 : 0,
      componentArea: digit > 0 ? 300 : 0,
    })),
  );
  const parseSudokuImage = (bytes: Uint8Array) => {
    calls.push(bytes[0]);
    switch (bytes[0]) {
      case 0: {
        return { grid, clues: 2, unrecognized: 1, recognitions };
      }
      case 1: {
        throw new MockParseError('IMAGE_DECODE_FAILED', 'jpeg-js failed');
      }
      case 2: {
        throw new MockParseError('GRID_NOT_FOUND', 'no ink square found');
      }
      default: {
        throw new Error('something else went wrong');
      }
    }
  };

  return { parseSudokuImage, SudokuParseError: MockParseError, calls };
});

/** A fake image whose first byte picks the canned outcome of the mock parser. */
const image = (marker: number) => Uint8Array.from([marker, 0, 1, 2, 3]);

describe('SudokuScanner', () => {
  let scanner: SudokuScanner;

  beforeEach(() => {
    scanner = TestBed.inject(SudokuScanner);
  });

  it('returns the recognized grid from the browser entry', async () => {
    const result = await scanner.scan(image(0));
    expect(result.grid[0][4]).toBe(5);
    expect(result.clues).toBe(2);
    expect(result.unrecognized).toBe(1);
  });

  it('shows a message for each failure code', async () => {
    const messages = new Map<number, string>([
      [1, 'The file is not a readable image.'],
      [2, 'No sudoku grid was found in the photo.'],
      [9, 'The photo could not be read.'],
    ]);
    for (const [marker, message] of messages) {
      await expect(scanner.scan(image(marker))).rejects.toThrow(message);
    }
  });

  it('reports failures as ScanFailure', async () => {
    await expect(scanner.scan(image(2))).rejects.toBeInstanceOf(ScanFailure);
  });

  it('loads the recognizer once and reuses it for later scans', async () => {
    const parser = (await import('sudoku-image-recognition/browser')) as unknown as {
      calls: number[];
    };
    parser.calls.length = 0;
    await scanner.scan(image(0));
    await scanner.scan(image(0));
    expect(parser.calls.length).toBe(2);
  });
});

/** A recognition with only the fields `checkCandidatesFor` reads overridden. */
function recognition(over: Partial<Pick<CellRecognition, 'digit' | 'runnerUp'>>): CellRecognition {
  return {
    index: 0,
    row: 0,
    col: 0,
    digit: 0,
    score: 0,
    margin: 0,
    runnerUp: 0,
    normalizedWidth: 0,
    normalizedHeight: 0,
    componentArea: 0,
    ...over,
  };
}

describe('checkCandidatesFor', () => {
  it('suggests the guess first, then the runner-up', () => {
    expect(checkCandidatesFor(recognition({ digit: 4, runnerUp: 7 }))).toEqual(['4', '7']);
  });

  it('suggests just the guess when there was no competition', () => {
    expect(checkCandidatesFor(recognition({ digit: 4, runnerUp: 0 }))).toEqual(['4']);
  });

  it('suggests just the runner-up for an ink-but-unreadable cell', () => {
    expect(checkCandidatesFor(recognition({ digit: 0, runnerUp: 3 }))).toEqual(['3']);
  });

  it('suggests nothing when there is neither a guess nor a runner-up', () => {
    expect(checkCandidatesFor(recognition({ digit: 0, runnerUp: 0 }))).toEqual([]);
  });
});
