import { SudokuPuzzle } from '../../models/sudoku-models';

/**
 * The solver's board model — pure data, no Angular.
 *
 * A `SolveState` is a flat 9×9 grid (row-major, `0` = empty, `1`..`9` placed)
 * plus a candidate bitmask per cell. Bitmask convention: digit `d` (1..9) is
 * bit `d - 1`, so digit 1 is `0b1` and digit 9 is `0b100000000`. A filled cell
 * has an empty mask (`0`).
 *
 * Everything here is side-effect free: operations return new states rather than
 * mutating, so a technique (or a trial placement) can be applied and discarded
 * without undo bookkeeping.
 */

// ---------------------------------------------------------------------------
// Bitmask helpers
// ---------------------------------------------------------------------------

/** The bit representing digit `d` (1..9). */
export const bitOf = (digit: number): number => 1 << (digit - 1);

/** Mask with bits 1..9 set — every digit is a candidate. */
export const ALL_DIGITS = 0x1ff;

/** Number of candidate digits in a mask. */
export function popcount(mask: number): number {
  let count = 0;
  while (mask) {
    mask &= mask - 1;
    count++;
  }
  return count;
}

/** The digits (1..9) present in a mask, ascending. */
export function digitsOf(mask: number): number[] {
  const digits: number[] = [];
  for (let d = 1; d <= 9; d++) {
    if (mask & bitOf(d)) digits.push(d);
  }
  return digits;
}

/** The mask for a list of digits. */
export function maskOf(digits: readonly number[]): number {
  let mask = 0;
  for (const d of digits) mask |= bitOf(d);
  return mask;
}

// ---------------------------------------------------------------------------
// Index helpers (row-major, `index = row * 9 + col`)
// ---------------------------------------------------------------------------

export const rowOf = (index: number): number => (index / 9) | 0;
export const colOf = (index: number): number => index % 9;
export const boxOf = (index: number): number =>
  ((rowOf(index) / 3) | 0) * 3 + ((colOf(index) / 3) | 0);
export const idxOf = (row: number, col: number): number => row * 9 + col;

// ---------------------------------------------------------------------------
// Units and peers (precomputed once)
// ---------------------------------------------------------------------------

/** The nine rows, each a list of cell indices in reading order. */
export const ROWS: number[][] = Array.from({ length: 9 }, (_, r) =>
  Array.from({ length: 9 }, (_, c) => idxOf(r, c)),
);

/** The nine columns. */
export const COLS: number[][] = Array.from({ length: 9 }, (_, c) =>
  Array.from({ length: 9 }, (_, r) => idxOf(r, c)),
);

/** The nine 3×3 boxes. */
export const BOXES: number[][] = Array.from({ length: 9 }, (_, b) => {
  const boxRow = (b / 3) | 0;
  const boxCol = b % 3;
  const cells: number[] = [];
  for (let r = boxRow * 3; r < boxRow * 3 + 3; r++) {
    for (let c = boxCol * 3; c < boxCol * 3 + 3; c++) {
      cells.push(idxOf(r, c));
    }
  }
  return cells;
});

/** All 27 units (rows, then columns, then boxes). */
export const UNITS: number[][] = [...ROWS, ...COLS, ...BOXES];

/** The 20 cells that share a row, column, or box with each cell. */
export const PEERS: number[][] = Array.from({ length: 81 }, (_, i) => {
  const peers = new Set<number>();
  for (const unit of UNITS) {
    if (unit.includes(i)) {
      for (const other of unit) {
        if (other !== i) peers.add(other);
      }
    }
  }
  return [...peers];
});

const PEER_SETS: Set<number>[] = PEERS.map((peers) => new Set(peers));

/** True when cells `a` and `b` share a row, column, or box. */
export const sees = (a: number, b: number): boolean => PEER_SETS[a].has(b);

/**
 * Groups a set of cell indices into contiguous line runs — the segments a
 * technique's eliminations travel along (a fish's cover columns, a pointing's
 * line out of the box, a chain's links). Consecutive cells in the same row or
 * column merge into one run; everything else stays a single-cell run (a point).
 *
 * Used to fill a technique step's `context.lines`: each run becomes a segment
 * from its first cell to its last, which the board's SVG overlay draws between
 * the two cell centres. A single-cell run is a point (a pair of equal indices).
 */
export function runsOf(indices: readonly number[]): Array<[number, number]> {
  // A *set* of indices: dedupe first, so a step that removes two digits from
  // the same cell (a UR Type 1's extra cell) yields one run, not two overlapping
  // ones the overlay would draw as stacked dots.
  const sorted = [...new Set(indices)].sort((a, b) => a - b);
  const runs: Array<[number, number]> = [];
  if (sorted.length === 0) return runs;
  let start = sorted[0];
  let end = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    const prevRow = (prev / 9) | 0;
    const curRow = (cur / 9) | 0;
    const sameRow = prevRow === curRow;
    const sameCol = prev % 9 === cur % 9;
    const contiguous = sameRow
      ? cur % 9 === (prev % 9) + 1
      : sameCol && curRow === prevRow + 1;
    if (contiguous) {
      end = cur;
    } else {
      runs.push([start, end]);
      start = cur;
      end = cur;
    }
  }
  runs.push([start, end]);
  return runs;
}

// ---------------------------------------------------------------------------
// Solve state
// ---------------------------------------------------------------------------

export interface SolveState {
  /** 81 values, row-major; `0` = empty, `1`..`9` = placed. */
  grid: number[];
  /** 81 candidate bitmasks; a filled cell has mask `0`. */
  candidates: number[];
}

/** Candidate masks for a grid: every digit not already placed among a cell's peers. */
export function candidatesFromGrid(grid: readonly number[]): number[] {
  const candidates = new Array<number>(81).fill(0);
  for (let i = 0; i < 81; i++) {
    if (grid[i] !== 0) {
      candidates[i] = 0;
      continue;
    }
    let used = 0;
    for (const peer of PEERS[i]) {
      if (grid[peer] !== 0) used |= bitOf(grid[peer]);
    }
    candidates[i] = ALL_DIGITS & ~used;
  }
  return candidates;
}

/** A solve state from a raw 81-value grid (`0` = empty). */
export function createStateFromGrid(grid: readonly number[]): SolveState {
  const copy = grid.slice();
  return { grid: copy, candidates: candidatesFromGrid(copy) };
}

/**
 * A solve state from the app's puzzle model. A clue is a cell carrying a value;
 * the solver treats every placed value as fixed and deduces the rest. Pencil
 * marks, `needsCheck`, and readonly-ness are ignored — the solver works purely
 * from placed digits.
 */
export function createSolveState(puzzle: SudokuPuzzle): SolveState {
  const grid = new Array<number>(81).fill(0);
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const value = puzzle[row]?.[col]?.value;
      grid[idxOf(row, col)] = value ? parseInt(value, 10) : 0;
    }
  }
  return createStateFromGrid(grid);
}

/** True when the board has no empty cell left. */
export function isSolved(state: SolveState): boolean {
  return state.grid.every((value) => value !== 0);
}

/** True when no cell is filled and no candidate remains anywhere. */
export function isEmptyState(state: SolveState): boolean {
  return state.grid.every((value) => value === 0);
}

// ---------------------------------------------------------------------------
// Applying a technique's step
// ---------------------------------------------------------------------------

/**
 * The pattern a technique reasoned about, for visualization (the hint
 * feature): the shapes the technique's deduction stands on, separate from what
 * it concludes (placements and eliminations live on the step itself). Pure
 * data — the UI shades `units`, rings `cells`, lines along `lines`, arrows
 * along `arrows`, draws the naked single's candidate picture on `candidates`,
 * and spotlights the candidate digit on `digit`. Every field is optional: a
 * technique reports the context it has, and a step without one still
 * visualizes through its eliminations (struck-through candidates) and
 * placements (circled digits).
 */
export interface TechniqueContext {
  /** The cells forming the technique's pattern — drawn as circles. */
  cells?: number[];
  /** The candidate digit the technique reasons about, when its whole story
   *  hinges on one digit (locked-candidates pointing and claiming). */
  digit?: number;
  /** Every cell that currently holds `digit` as a candidate — the digit's
   *  live footprint, the whole board's. The overlay spotlights *within the
   *  technique's units*: the digit drawn on every empty cell inside them,
   *  the live candidates (the pointers) wearing a green circle, and the
   *  eliminated cells struck through (not in the footprint — a placed peer
   *  rules it out — or an elimination target of this step). The solver's
   *  data alone drives it; the player's own pencil marks play no part.
   *  Emitted alongside `digit` by pointing and claiming. */
  digitCells?: number[];
  /** The units (rows, columns, and boxes, as cell-index lists matching
   *  `UNITS`) the technique reasons about — drawn as a sheer shade over the
   *  unit's cells, green where the step's change lands (a placement or an
   *  elimination inside), blue elsewhere. The UI derives the shape from the
   *  cells (nine in one row = a row, nine in one column = a column, otherwise
   *  a box). */
  units?: number[][];
  /** Line segments the overlay draws, each a pair of cell indices. Run-based
   *  techniques emit `runsOf(elimination indices)` (the run's endpoints; a
   *  pair of equal indices is a point, a lone eliminated cell). */
  lines?: Array<[number, number]>;
  /** Directed reasoning lines — the overlay draws an arrowhead on the target
   *  end and crosses the target cell out corner to corner. Hidden-single
   *  emits one per (blocker, eliminated cell) pair: from the clue that rules
   *  the digit out, to the cell it rules it out of. The run-based `lines`
   *  have no inherent direction and stay undecorated. */
  arrows?: Array<[number, number]>;
  /** Naked single's candidate picture — the technique's whole story in one
   *  cell: its nine candidates as they stand, the survivor (`kept`, the digit
   *  the step places) and the eight eliminated ones, each with the placed
   *  peers (`blockers`) that rule it out. The overlay draws the candidates as
   *  a 3×3 grid inside the cell — the kept digit highlighted, the eliminated
   *  struck through — and links each eliminator to the cell. `blockers` is
   *  empty when no placed peer rules the digit out (a mid-trace mask shrunk
   *  by an earlier technique); the overlay draws no link for it. The hint flow
   *  works on a fresh state, where every eliminated digit has a blocker. */
  candidates?: {
    /** The cell the picture is about. */
    index: number;
    /** The digit that survives — the move to make. */
    kept: number;
    /** The eliminated candidates, ascending. */
    eliminated: Array<{ digit: number; blockers: number[] }>;
  };
}

/**
 * What a technique concludes: place digits in (currently empty) cells and/or
 * remove candidate digits from cells. `strategyId` names the technique from
 * `strategies.json` so the driver can trace and rate it.
 */
export interface TechniqueStep {
  strategyId: string;
  placements?: Array<{ index: number; digit: number }>;
  eliminations?: Array<{ index: number; digits: number[] }>;
  /** The pattern the deduction stands on, for visualization (see
   *  `TechniqueContext`). Optional — the driver, the rating, and the solution
   *  counter never read it. */
  context?: TechniqueContext;
}

/** A solving technique: inspects a state and returns its first conclusion, or `null`. */
export interface Technique {
  strategyId: string;
  find: (state: SolveState) => TechniqueStep | null;
}

/**
 * Applies a technique step to a state, returning the new state or `null` when
 * the step is illegal (placing on a filled cell, placing a digit that is not a
 * candidate, eliminating from a filled cell, or emptying an empty cell's last
 * candidate). Eliminating a digit that is not currently a candidate is a no-op,
 * not an error.
 */
export function applyStep(state: SolveState, step: TechniqueStep): SolveState | null {
  const grid = state.grid.slice();
  const candidates = state.candidates.slice();

  for (const placement of step.placements ?? []) {
    const { index, digit } = placement;
    if (grid[index] !== 0) return null;
    if (!(candidates[index] & bitOf(digit))) return null;
    grid[index] = digit;
    candidates[index] = 0;
    for (const peer of PEERS[index]) {
      candidates[peer] &= ~bitOf(digit);
    }
  }

  for (const elimination of step.eliminations ?? []) {
    const { index, digits } = elimination;
    if (grid[index] !== 0) return null;
    let mask = candidates[index];
    for (const digit of digits) {
      mask &= ~bitOf(digit);
    }
    if (mask === 0) return null;
    candidates[index] = mask;
  }

  const next: SolveState = { grid, candidates };
  for (let i = 0; i < 81; i++) {
    if (grid[i] === 0 && candidates[i] === 0) return null;
  }
  return next;
}

// ---------------------------------------------------------------------------
// Combination helper (for subsets and fish)
// ---------------------------------------------------------------------------

/**
 * Every size-`k` combination of `n` items, as index lists into `0..n-1`, in
 * ascending lexicographic order. Used to enumerate candidate subsets (cells or
 * digits) without hand-rolling combination logic.
 *
 * NOTE: direct enumeration, not a bitmask scan — a `1 << n` mask loop would be
 * wrong for `n >= 31` (JavaScript shifts are modulo 32, so `1 << 81` is
 * `1 << 17` and cells 17..80 would never be picked).
 */
export function combinations(n: number, k: number): number[][] {
  const result: number[][] = [];
  if (k < 0 || k > n) return result;
  const chosen: number[] = [];
  const recurse = (start: number): void => {
    if (chosen.length === k) {
      result.push(chosen.slice());
      return;
    }
    // Leave room for the picks still to come.
    for (let i = start; i <= n - (k - chosen.length); i++) {
      chosen.push(i);
      recurse(i + 1);
      chosen.pop();
    }
  };
  recurse(0);
  return result;
}
