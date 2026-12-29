/**
 * The curated Beyond Expert pattern library: published hard grids, each one
 * verified by this app's own solver — exactly one solution (the counter) and
 * stuck for the 26-technique set (the solver exhausts without solving it), the
 * same two properties `beyond-expert-patterns.spec.ts` pins. Digging cannot
 * produce them: a random minimal puzzle is too kind to the technique set
 * (measured: zero Beyond Expert ratings across 120 random digs), so the
 * generator reaches this tier through patterns instead.
 *
 * A pattern is never served as-is: every generation shuffles it into a fresh
 * variant first — a random orientation, a digit relabel, and band/stack
 * permutations, all Sudoku isomorphisms — so the player sees a different
 * puzzle each time while the variant inherits the pattern's uniqueness
 * exactly. The technique-set solver's trace is order-dependent, though — a
 * rare orientation of a pattern can fall to a technique path its canonical
 * one misses (measured: every raw miss is an AI Escargot orientation) — so
 * the generator verifies each variant's rating before serving it and
 * reshuffles on a miss (see the generator's `PATTERN_ATTEMPTS`). Full
 * citations and license notes for the grids live in `strategies.json`'s
 * references, cited by the strategies guide's Beyond Expert section.
 */

/** A published hard grid used as a Beyond Expert pattern. */
export interface BeyondExpertPattern {
  /** Short name, as published. */
  name: string;
  /** Where the grid comes from, in one line (the full citation lives in
   *  `strategies.json`'s references). */
  provenance: string;
  /** The 9×9 grid: digits 1–9 as clues, 0 as empty. */
  grid: number[][];
}

/** The pattern library, in the order the citations appear in `strategies.json`.
 *  Each grid is pinned by `beyond-expert-patterns.spec.ts`: valid 9×9, above
 *  the 17-clue minimum, exactly one solution, and stuck for the technique set. */
export const BEYOND_EXPERT_PATTERNS: BeyondExpertPattern[] = [
  {
    // 1....7.9. .3..2...8 ..96..5.. ..53..9.. .1..8...2 6....4... 3......1. .4......7 ..7...3..
    name: 'AI Escargot',
    provenance: "Arto Inkala, 2006 — 23 clues; the grid the repo's validity fixture pins.",
    grid: [
      [1, 0, 0, 0, 0, 7, 0, 9, 0],
      [0, 3, 0, 0, 2, 0, 0, 0, 8],
      [0, 0, 9, 6, 0, 0, 5, 0, 0],
      [0, 0, 5, 3, 0, 0, 9, 0, 0],
      [0, 1, 0, 0, 8, 0, 0, 0, 2],
      [6, 0, 0, 0, 0, 4, 0, 0, 0],
      [3, 0, 0, 0, 0, 0, 0, 1, 0],
      [0, 4, 0, 0, 0, 0, 0, 0, 7],
      [0, 0, 7, 0, 0, 0, 3, 0, 0],
    ],
  },
  {
    // 8........ ..36..... .7..9.2.. .5...7... ....457.. ...1...3. ..1....68 ..85...1. .9....4..
    name: 'Everest',
    provenance: 'Arto Inkala, 2012 — 21 clues; printed by the Daily Telegraph, 28 June 2012.',
    grid: [
      [8, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 3, 6, 0, 0, 0, 0, 0],
      [0, 7, 0, 0, 9, 0, 2, 0, 0],
      [0, 5, 0, 0, 0, 7, 0, 0, 0],
      [0, 0, 0, 0, 4, 5, 7, 0, 0],
      [0, 0, 0, 1, 0, 0, 0, 3, 0],
      [0, 0, 1, 0, 0, 0, 0, 6, 8],
      [0, 0, 8, 5, 0, 0, 0, 1, 0],
      [0, 9, 0, 0, 0, 0, 4, 0, 0],
    ],
  },
  {
    // .......39 .....1..5 ..3.5.8.. ..8.9...6 .7...2... 1..4..... ..9.8..5. .2....6.. 4..7.....
    name: 'Golden Nugget',
    provenance: "Posted by forum member 'tarek' (enjoysudoku.com), January 2007 — 21 clues.",
    grid: [
      [0, 0, 0, 0, 0, 0, 0, 3, 9],
      [0, 0, 0, 0, 0, 1, 0, 0, 5],
      [0, 0, 3, 0, 5, 0, 8, 0, 0],
      [0, 0, 8, 0, 9, 0, 0, 0, 6],
      [0, 7, 0, 0, 0, 2, 0, 0, 0],
      [1, 0, 0, 4, 0, 0, 0, 0, 0],
      [0, 0, 9, 0, 8, 0, 0, 5, 0],
      [0, 2, 0, 0, 0, 0, 6, 0, 0],
      [4, 0, 0, 7, 0, 0, 0, 0, 0],
    ],
  },
  {
    // 1.......2 .9.4...5. ..6...7.. .5.9.3... ....7.... ...85..4. 7.....6.. .3...9.8. ..2.....1
    name: 'Easter Monster',
    provenance: "Posted by forum member 'JPF' (enjoysudoku.com), April 2007 — 21 clues.",
    grid: [
      [1, 0, 0, 0, 0, 0, 0, 0, 2],
      [0, 9, 0, 4, 0, 0, 0, 5, 0],
      [0, 0, 6, 0, 0, 0, 7, 0, 0],
      [0, 5, 0, 9, 0, 3, 0, 0, 0],
      [0, 0, 0, 0, 7, 0, 0, 0, 0],
      [0, 0, 0, 8, 5, 0, 0, 4, 0],
      [7, 0, 0, 0, 0, 0, 6, 0, 0],
      [0, 3, 0, 0, 0, 9, 0, 8, 0],
      [0, 0, 2, 0, 0, 0, 0, 0, 1],
    ],
  },
  {
    // .......12 ........3 ..23..4.. ..18....5 .6..7.8.. .....9... ..85..... 9...4.5.. 47...6...
    name: 'Platinum Blonde',
    provenance:
      "Posted by forum member 'coloin'; tested in Ercsey-Ravasz & Toroczkai, " +
      "'The Chaos Within Sudoku' (Scientific Reports, 2012) — 21 clues.",
    grid: [
      [0, 0, 0, 0, 0, 0, 0, 1, 2],
      [0, 0, 0, 0, 0, 0, 0, 0, 3],
      [0, 0, 2, 3, 0, 0, 4, 0, 0],
      [0, 0, 1, 8, 0, 0, 0, 0, 5],
      [0, 6, 0, 0, 7, 0, 8, 0, 0],
      [0, 0, 0, 0, 0, 9, 0, 0, 0],
      [0, 0, 8, 5, 0, 0, 0, 0, 0],
      [9, 0, 0, 0, 4, 0, 5, 0, 0],
      [4, 7, 0, 0, 0, 6, 0, 0, 0],
    ],
  },
];
