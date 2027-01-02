import { Injectable } from '@angular/core';
import type {
  CellRecognition,
  SudokuParseErrorCode,
  SudokuPuzzle as RecognizedPuzzle,
} from 'sudoku-image-recognition/browser';
import { CellValue } from '../../sudoku/models/sudoku-models';

/**
 * The outcome of a scan: the 9x9 grid (0 = empty cell) with the number of
 * printed clues and the number of cells that had ink in them but matched no
 * digit template — the cells a user should check by eye.
 */
export type ScanResult = RecognizedPuzzle;

/**
 * Confidence thresholds for flagging a scanned clue, applied to the
 * recognizer's per-cell `recognitions` (its gates, minScore 0.40 /
 * minMargin 0.005, stay untouched — these sit above them). Measured against
 * the acceptance set (six photos, 176 clue cells): a digit whose template
 * score is below 0.60 (1.5x the score gate) or whose margin over the
 * runner-up digit is below 0.05 (10x the margin gate) is a weak read — the
 * clean photos flag nothing but their genuine near-ties, and the hard phone
 * photos flag exactly their weak tail. A flag costs the user a glance; a
 * missed flag is a wrong readonly clue, so the thresholds err toward flagging.
 */
export const UNCERTAIN_SCORE = 0.6;
export const UNCERTAIN_MARGIN = 0.05;

/**
 * Whether a recognized cell should be flagged for the user to check — the one
 * place the thresholds above are applied. Two tiers: a digit that passed the
 * recognizer's gates but matched weakly (score under `UNCERTAIN_SCORE`, or a
 * margin under `UNCERTAIN_MARGIN` over the runner-up), or ink with no
 * confident match at all (`digit` 0 with a `componentArea` — the `unrecognized`
 * count), which reads as empty and is flagged just the same.
 */
export function needsUserCheck(recognition: CellRecognition): boolean {
  return recognition.digit > 0
    ? recognition.score < UNCERTAIN_SCORE || recognition.margin < UNCERTAIN_MARGIN
    : recognition.componentArea > 0;
}

/**
 * The digits the keypad's check mode suggests for a flagged cell: the scan's
 * guess (so keeping it is one key), then the runner-up the recognizer
 * recorded as the closest competing digit. Either can be missing — an
 * ink-but-unreadable cell has no guess, and a clean win has no competition.
 * Suggestions only: the check-mode pad offers every digit regardless.
 */
export function checkCandidatesFor(recognition: CellRecognition): CellValue[] {
  const candidates: CellValue[] = [];
  if (recognition.digit > 0) {
    candidates.push(recognition.digit.toString() as CellValue);
  }
  if (recognition.runnerUp > 0) {
    const runnerUp = recognition.runnerUp.toString() as CellValue;
    if (!candidates.includes(runnerUp)) {
      candidates.push(runnerUp);
    }
  }
  return candidates;
}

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
 * (see the import in `load()`). These are the only two failures the recognizer
 * has: a scan result is data, not a verdict — unreadable cells come back empty
 * (counted in `unrecognized`) and weak reads come back with their confidence in
 * `recognitions`, for the view to flag.
 */
const failureMessages: Record<SudokuParseErrorCode, string> = {
  IMAGE_DECODE_FAILED: 'The file is not a readable image.',
  GRID_NOT_FOUND: 'No sudoku grid was found in the photo.',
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
