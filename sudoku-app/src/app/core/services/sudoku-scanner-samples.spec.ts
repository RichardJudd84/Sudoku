import { readFileSync } from 'node:fs';
import { TestBed } from '@angular/core/testing';
import { ScanFailure, SudokuScanner } from './sudoku-scanner';

// The real recognizer, run against the ground-truth photos that ship in the
// recognition package (a sibling checkout of the git submodule). These are the
// acceptance tests for the scan feature: the app must read the printed clues
// exactly, and a photo with no grid must fail with a message, not a crash.
const GRIDS: Record<string, number[][]> = {
  'sudokuTest.jpg': [
    [1, 8, 0, 0, 6, 2, 0, 0, 7],
    [0, 0, 2, 0, 0, 0, 0, 0, 3],
    [4, 5, 6, 0, 9, 0, 8, 0, 0],
    [0, 7, 0, 6, 0, 0, 1, 0, 8],
    [5, 0, 1, 0, 4, 0, 0, 0, 0],
    [0, 0, 0, 3, 0, 0, 5, 0, 0],
    [8, 0, 0, 0, 3, 0, 0, 0, 4],
    [2, 0, 0, 0, 0, 4, 0, 0, 5],
    [0, 3, 0, 0, 0, 7, 6, 0, 0],
  ],
  'sudokuTest2.jpeg': [
    [2, 0, 0, 6, 0, 7, 0, 0, 4],
    [0, 9, 6, 0, 0, 0, 2, 3, 0],
    [0, 0, 0, 0, 9, 0, 0, 0, 0],
    [0, 4, 5, 0, 0, 0, 7, 8, 0],
    [0, 3, 0, 0, 8, 0, 0, 4, 0],
    [9, 0, 0, 2, 0, 4, 0, 0, 5],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [7, 0, 9, 0, 0, 0, 4, 0, 3],
    [0, 0, 0, 4, 0, 1, 0, 0, 0],
  ],
  'sudokuTest3.jpeg': [
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [9, 8, 0, 2, 0, 7, 0, 4, 5],
    [0, 2, 0, 8, 6, 3, 0, 7, 0],
    [0, 5, 2, 1, 0, 6, 3, 9, 0],
    [0, 0, 6, 0, 0, 0, 4, 0, 0],
    [0, 9, 8, 4, 0, 2, 7, 6, 0],
    [0, 4, 0, 6, 3, 8, 0, 2, 0],
    [2, 6, 0, 7, 0, 1, 0, 3, 4],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
  // Phone photos: skewed page, uneven lighting, glare. sdk_fail_1's 24th clue
  // (r4c6, a 6 fused with a glare slash) cannot be matched by any template and
  // must read as empty + unrecognized, never as a wrong digit - a wrong
  // readonly clue is the worst failure mode for a puzzle.
  'sdk_fail_1.jpeg': [
    [7, 1, 0, 4, 0, 0, 0, 0, 0],
    [0, 4, 0, 6, 0, 0, 0, 1, 5],
    [0, 0, 3, 0, 5, 0, 8, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 8, 0],
    [0, 0, 7, 0, 0, 0, 0, 0, 0],
    [0, 6, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 9, 0, 3, 0, 7, 0, 0],
    [1, 7, 0, 0, 0, 8, 0, 2, 0],
    [0, 0, 0, 0, 0, 2, 0, 6, 4],
  ],
  'sdk_fail_2.jpeg': [
    [0, 0, 9, 0, 2, 0, 0, 6, 0],
    [4, 0, 0, 0, 7, 0, 8, 0, 0],
    [0, 6, 0, 0, 0, 0, 7, 0, 5],
    [3, 0, 0, 0, 0, 8, 0, 0, 0],
    [0, 0, 0, 2, 0, 1, 0, 0, 0],
    [0, 0, 0, 5, 0, 0, 0, 0, 1],
    [7, 0, 3, 0, 0, 0, 0, 8, 0],
    [0, 0, 4, 0, 5, 0, 0, 0, 9],
    [0, 8, 0, 0, 9, 0, 2, 0, 0],
  ],
};

/** The bytes of a photo in the recognition package (package root, or test/fixtures).
 *  The test bundle has no usable `import.meta.url`, so the path is resolved from
 *  the workspace directory vitest runs in (`sudoku-app/`).
 */
const photo = (path: string) =>
  new Uint8Array(readFileSync(`${process.cwd()}/../SudokuImageRecognition/${path}`));

describe('SudokuScanner on the ground-truth photos', () => {
  let scanner: SudokuScanner;

  beforeEach(() => {
    scanner = TestBed.inject(SudokuScanner);
  });

  for (const name of Object.keys(GRIDS)) {
    it(`${name} reads the exact grid`, async () => {
      const result = await scanner.scan(photo(name));
      expect(result.grid).toEqual(GRIDS[name]);
      expect(result.clues).toBe(GRIDS[name].flat().filter((d) => d > 0).length);
      // sdk_fail_1: the glare-fused blob at r4c6 reads empty and is reported
      // as unrecognized; every other cell is clean.
      const expectedUnrecognized = name === 'sdk_fail_1.jpeg' ? 1 : 0;
      expect(result.unrecognized).toBe(expectedUnrecognized);
    });
  }

  it('a photo with no grid fails with a message', async () => {
    await expect(scanner.scan(photo('test/fixtures/blank.jpg'))).rejects.toThrow(
      'No sudoku grid was found in the photo.',
    );
    await expect(scanner.scan(photo('test/fixtures/blank.jpg'))).rejects.toBeInstanceOf(ScanFailure);
  });
});
