import { createStateFromGrid, maskOf, SolveState } from './board';

/**
 * Fixture helper for the solver specs.
 *
 * Builds a solve state from a raw 81-value grid (0 = empty) and then overrides
 * the candidate masks of specific cells, so a technique's pattern can be
 * constructed exactly instead of growing a whole puzzle that produces it.
 * Each override replaces within the cell's **natural** candidates (the masks
 * implied by the grid, captured before any override applies), so a later
 * override on the same cell wins and layered fixtures — "restrict a whole row,
 * then place the pattern cells" — do what they say. Intersecting with the
 * *current* mask instead would make a later override unable to restore a digit
 * an earlier one removed (`{1,2,…} ∩ {1,7}` = `{1}`, losing the pattern's
 * fish digit).
 */
export function makeState(grid: number[][], overrides: Array<[number, number[]]> = []): SolveState {
  // `grid.flat()` on an empty fixture would yield `[]`, and `candidatesFromGrid`
  // reads missing entries as `undefined` (which is not `0`, i.e. "filled") —
  // pad to a full empty board instead.
  const flat = grid.flat();
  while (flat.length < 81) flat.push(0);
  const state = createStateFromGrid(flat);
  const natural = state.candidates.slice();
  for (const [index, digits] of overrides) {
    state.candidates[index] = natural[index] & maskOf(digits);
  }
  return state;
}

/** The digits (1..9) still present as candidates of `index`, ascending. */
export function candidatesOf(state: SolveState, index: number): number[] {
  const out: number[] = [];
  for (let d = 1; d <= 9; d++) {
    if (state.candidates[index] & (1 << (d - 1))) out.push(d);
  }
  return out;
}
