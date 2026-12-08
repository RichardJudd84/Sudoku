import { Injectable } from '@angular/core';
import type {
  SudokuParseErrorCode,
  SudokuPuzzle as RecognizedPuzzle,
} from 'sudoku-image-recognition/browser';

/**
 * The outcome of a scan: the 9x9 grid (0 = empty cell) with the number of
 * printed clues and the number of cells that had ink in them but matched no
 * digit template — the cells a user should check by eye.
 */
export type ScanResult = RecognizedPuzzle;

/** A scan that failed, carrying a message to show the user. */
export class ScanFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScanFailure';
  }
}

/**
 * User-facing text for each parse failure code. The codes are written as string
 * literals, with the code type imported type-only: the recognizer module is
 * loaded lazily by `scan`, so nothing here may pull it into the initial chunk
 * (see the import in `load()`).
 */
const failureMessages: Record<SudokuParseErrorCode, string> = {
  IMAGE_DECODE_FAILED: 'The file is not a readable JPEG photo.',
  GRID_NOT_FOUND: 'No sudoku grid was found in the photo.',
  INVALID_GRID: 'The grid in the photo is not a valid sudoku.',
};

@Injectable({
  providedIn: 'root',
})
export class SudokuScanner {
  private loader?: Promise<typeof import('sudoku-image-recognition/browser')>;

  /**
   * The recognizer is loaded on the first scan and cached, so it ships as its
   * own lazy chunk (~100 KB of pure JS) and never inflates the initial bundle.
   * A parse takes a second or two on a phone photo, so the caller shows a busy
   * indicator around `scan`.
   */
  private load() {
    this.loader ??= import('sudoku-image-recognition/browser');
    return this.loader;
  }

  /**
   * Recognize the givens in a JPEG image. Throws `ScanFailure` with a
   * user-facing message when the photo cannot be read; a photo whose cells are
   * partly unreadable is not a failure — those cells come back empty and are
   * counted in `unrecognized`.
   */
  async scan(bytes: Uint8Array): Promise<ScanResult> {
    const parser = await this.load();
    try {
      return parser.parseSudokuImage(bytes);
    } catch (error) {
      if (error instanceof parser.SudokuParseError) {
        throw new ScanFailure(failureMessages[error.code]);
      }
      throw new ScanFailure('The photo could not be read.');
    }
  }
}
