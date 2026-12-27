import { readFileSync } from 'node:fs';
import { TestBed } from '@angular/core/testing';
import { needsUserCheck, ScanFailure, SudokuScanner } from './sudoku-scanner';

// The real recognizer, run against the ground-truth photos that ship in the
// recognition package (a sibling checkout of the git submodule). These are the
// acceptance tests for the scan feature: the app must read the printed clues
// exactly, and a photo with no grid must fail with a message, not a crash.
const GRIDS: Record<string, number[][]> = {
  'sample-1.jpg': [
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
  'sample-2.jpg': [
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
  'sample-3.jpg': [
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
  // Phone photos: skewed page, uneven lighting, glare. sample-4's 24th clue
  // (r4c6, a 6 fused with a glare slash) cannot be matched by any template and
  // must read as empty + unrecognized, never as a wrong digit - a wrong
  // readonly clue is the worst failure mode for a puzzle.
  'sample-4.jpg': [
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
  'sample-5.jpg': [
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
  // Phone photo with thin printed `1`s (r0c0, r6c4, r8c7 at 57-59 ink px): the
  // minStrokeWidth floor keeps the glyphs while thin grid-line fragments
  // (<= 5 px thick) are rejected, so all 36 clues read without spurious picks.
  'sample-6.jpg': [
    [1, 8, 0, 0, 0, 0, 5, 0, 2],
    [0, 5, 0, 0, 6, 0, 4, 0, 7],
    [0, 0, 0, 3, 8, 0, 6, 9, 0],
    [4, 0, 0, 0, 0, 7, 1, 0, 0],
    [7, 9, 0, 6, 0, 8, 0, 5, 4],
    [0, 0, 2, 9, 0, 0, 0, 0, 3],
    [0, 7, 5, 0, 1, 3, 0, 0, 0],
    [6, 0, 4, 0, 7, 0, 0, 2, 0],
    [9, 0, 3, 0, 0, 0, 0, 1, 8],
  ],
};

/** The cells the app's confidence thresholds (UNCERTAIN_SCORE /
 *  UNCERTAIN_MARGIN, see `needsUserCheck`) flag per photo: weak template
 *  matches and ink with no confident match. Measured against these fixtures:
 *  sample-1's lone flag is a genuine 8-vs-6 near-tie (margin 0.011), sample-4
 *  carries the weak tail of a skewed phone photo plus its glare-fused blob at
 *  r4c6, sample-5 the weakest reads of the set (its r1c0 `4` at score 0.456),
 *  and the clean photos (2, 6) flag nothing. */
const NEEDS_CHECK: Record<string, string[]> = {
  'sample-1.jpg': ['r3c8'],
  'sample-2.jpg': [],
  'sample-3.jpg': ['r1c8'],
  'sample-4.jpg': ['r0c1', 'r1c3', 'r2c2', 'r4c6'],
  'sample-5.jpg': ['r1c0', 'r2c1', 'r5c3', 'r7c4', 'r7c8', 'r8c4'],
  'sample-6.jpg': [],
};

/** The bytes of a photo in the recognition package's `test/fixtures/`.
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
      const result = await scanner.scan(photo(`test/fixtures/${name}`));
      expect(result.grid).toEqual(GRIDS[name]);
      expect(result.clues).toBe(GRIDS[name].flat().filter((d) => d > 0).length);
      // sample-4: the glare-fused blob at r4c6 reads empty and is reported
      // as unrecognized; every other cell is clean.
      const expectedUnrecognized = name === 'sample-4.jpg' ? 1 : 0;
      expect(result.unrecognized).toBe(expectedUnrecognized);
    });

    it(`${name} flags exactly the weak reads for the user to check`, async () => {
      const result = await scanner.scan(photo(`test/fixtures/${name}`));
      const flagged = result.recognitions
        .filter((rc) => needsUserCheck(rc))
        .map((rc) => `r${rc.row}c${rc.col}`)
        .sort();
      expect(flagged).toEqual([...NEEDS_CHECK[name]].sort());
    });
  }

  it('a photo with no grid fails with a message', async () => {
    await expect(scanner.scan(photo('test/fixtures/blank.jpg'))).rejects.toThrow(
      'No sudoku grid was found in the photo.',
    );
    await expect(scanner.scan(photo('test/fixtures/blank.jpg'))).rejects.toBeInstanceOf(
      ScanFailure,
    );
  });
});
