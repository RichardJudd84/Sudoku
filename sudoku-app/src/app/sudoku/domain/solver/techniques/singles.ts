import {
  SolveState,
  TechniqueStep,
  ALL_DIGITS,
  bitOf,
  digitsOf,
  PEERS,
  popcount,
  UNITS,
} from '../board';

/**
 * A cell with exactly one candidate must take it. The simplest technique, and
 * the first the driver tries.
 */
export function findNakedSingle(state: SolveState): TechniqueStep | null {
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] === 0 && popcount(state.candidates[i]) === 1) {
      const digit = digitsOf(state.candidates[i])[0];
      // The candidate picture (the hint's visualization): the cell's other
      // eight candidates, each with the placed peers that rule it out. In a
      // fresh state (the hint flow) every eliminated digit has at least one
      // blocker among the cell's twenty peers; a mid-trace mask shrunk by an
      // earlier technique can leave one without — the overlay draws no link
      // for it.
      const eliminated = digitsOf(ALL_DIGITS & ~state.candidates[i]).map((d) => ({
        digit: d,
        blockers: PEERS[i].filter((peer) => state.grid[peer] === d),
      }));
      return {
        strategyId: 'naked-single',
        placements: [{ index: i, digit }],
        // The picture is the technique's whole story: the overlay draws the
        // cell's nine candidates inside it, strikes the eight the peers rule
        // out, links each to its blockers, and highlights the survivor — no
        // unit borders needed (the peers ARE the story, digit by digit).
        context: { cells: [i], candidates: { index: i, kept: digit, eliminated } },
      };
    }
  }
  return null;
}

/**
 * A digit that has exactly one candidate cell within a unit (row, column, or
 * box) must go there, even if that cell holds other candidates too. Returns a
 * placement (which also clears the cell's other candidates).
 */
export function findHiddenSingle(state: SolveState): TechniqueStep | null {
  for (const unit of UNITS) {
    const placed = new Set<number>();
    for (const cell of unit) {
      if (state.grid[cell] !== 0) placed.add(state.grid[cell]);
    }
    for (let digit = 1; digit <= 9; digit++) {
      if (placed.has(digit)) continue;
      let onlyCell = -1;
      let count = 0;
      for (const cell of unit) {
        if (state.grid[cell] === 0 && state.candidates[cell] & bitOf(digit)) {
          onlyCell = cell;
          count++;
          if (count > 1) break;
        }
      }
      if (count === 1) {
        return {
          strategyId: 'hidden-single',
          placements: [{ index: onlyCell, digit }],
          context: { cells: [onlyCell], units: [unit], arrows: blockerArrows(state, unit, digit) },
        };
      }
    }
  }
  return null;
}

/**
 * The hidden single's reasoning arrows: one per (blocker, eliminated cell)
 * pair — from each placed copy of the digit that rules it out of an empty cell
 * of the unit, to that cell (the overlay arrowheads each target and crosses it
 * out corner to corner). In a fresh state (the hint flow) every eliminated cell has at least one blocker,
 * so together the arrows tell the whole story: the unit's other empty cells
 * are ruled out one by one, leaving the ringed cell as the digit's only home.
 * A mid-trace state can shrink a mask without a placed blocker (an earlier
 * technique's elimination); those cells simply draw no arrow — the hint flow
 * never sees them.
 */
function blockerArrows(state: SolveState, unit: number[], digit: number): Array<[number, number]> {
  const arrows: Array<[number, number]> = [];
  for (const cell of unit) {
    if (state.grid[cell] !== 0 || state.candidates[cell] & bitOf(digit)) continue;
    for (const peer of PEERS[cell]) {
      if (state.grid[peer] === digit) arrows.push([peer, cell]);
    }
  }
  return arrows;
}
