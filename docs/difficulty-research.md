# Difficulty Research — the pure ladder

This document records the research behind the app's difficulty tiers and the
re-rating of the 26 techniques in `sudoku-app/src/app/sudoku/data/strategies.json`.
It is the full record; the short version (sources + ordering principle) lives in
the JSON's `difficultyScale.description` and each technique's notes.

## The problem this solves

The tiers used to be a label over a Sudoku-Explainer-style numeric scale, but
the *membership* of each tier did not promise anything a solver could rely on.
The decisive requirement came from the product goal:

> **A Novice puzzle must be finishable by a child just beginning, using one
> elementary method (hidden-single scanning) with no method cycling.**

Measured against the old scale, minimal-dig Novice puzzles were **not** that:
of 24 minimal-dig boards, hidden-singles-alone finished only 12 and
naked-singles-alone only 3 — most needed the solver to *switch methods* mid-puzzle.
That is the failure mode the ladder exists to prevent.

## The design: a pure ladder (Option A)

Each tier's technique band contains **exactly** the techniques a solver at that
stage is taught. The band *is* the promise:

| Tier         | Band      | Techniques (the promise)                                                        |
| ------------ | --------- | -------------------------------------------------------------------------------- |
| **Novice**   | 1.0–1.5   | hidden single                                                                    |
| **Beginner** | 1.6–2.5   | + naked single                                                                   |
| **Intermediate** | 2.6–3.4 | + pointing, claiming, naked pair, hidden pair                                 |
| **Advanced** | 3.5–6.4   | + naked/hidden triple, all fish (X-Wing, Swordfish, Jellyfish, finned/sashimi), all wings (XY, XYZ, W-Wing) |
| **Expert**   | 6.5–8.0   | + naked/hidden quad, simple coloring, skyscraper, nishio, multi-coloring, UR Type 1, UR Types 2–6, BUG+1, ALS-XZ |

**The band-is-the-promise theorem.** If each tier's band contains exactly its
promised techniques, then `rateTier === 'Novice'` ⟹ the solve trace used
hidden-singles only (the only technique rated Novice). The generator's runtime
`isSolvableBySinglesAlone` gate therefore becomes redundant — a `rateTier`
check suffices — and the 36-clue Novice floor stays only as a pedagogical
*clue-density* knob, not a solvability gate.

## Why these bands (and not SE's)

The numeric anchors are Sudoku Explainer (SE) 1.2.1 values, verified against
the published scale. SE's own scale puts the **pencil-mark boundary at 2.3→3.0**
(naked single 2.3 is the last "no pencil marks" technique; naked pair 3.0 is
the first that needs them). The ladder's tier boundaries were chosen to keep the
SE values for the middle techniques intact:

- **Novice [1.0, 1.5]** — hidden single only (SE 1.5).
- **Beginner [1.6, 2.5]** — naked single (SE 2.3). The old scale had hidden
  single *below* naked single (1.2 vs 1.5); SE and the Royale 457k-puzzle
  measurements both put **hidden single first** (a child scans for "where can
  this digit go?" before "what must this cell be?"), so the order is flipped.
- **Intermediate [2.6, 3.4]** — pointing 2.6, claiming 2.8, naked pair 3.0,
  hidden pair 3.4 (all SE values). This is the pencil-mark tier: every technique
  here eliminates candidates rather than placing a digit.
- **Advanced [3.5, 6.4]** — triples, fish, wings.
- **Expert [6.5, 8.0]** — quads, coloring, uniqueness, ALS, nishio.

## The four deliberate SE divergences

SE's ordering conflicts with the teaching ladder in exactly four places. In each
case the **ladder wins** (the tier promise is the product's contract), and the
divergence is documented per technique:

1. **X-Wing lifted 3.2 → 3.5.** SE ranks X-Wing (3.2) *below* hidden pair
   (3.4); the ladder puts X-Wing in Advanced (fish) and hidden pair in
   Intermediate (subsets), so X-Wing must clear the Advanced floor of 3.5.
   This is the smallest lift that crosses the boundary.
2. **Quads moved to Expert.** SE rates naked quad 5.0 / hidden quad 5.4
   (Advanced). The ladder's family-based reading puts the whole subsets-quads
   generalization in Expert (spotting a 4-cell cluster among 81 cells is an
   Expert-level scan). They get ≥6.5.
3. **Uniqueness family moved to Expert.** SE rates UR 4.5–5.0 (Advanced). The
   ladder puts the uniqueness premise — "this puzzle has exactly one solution,
   so this deadly pattern cannot stand" — in Expert, a genuine conceptual leap.
   UR Type 1 and Types 2–6 both get ≥6.5.
4. **Coloring moved to Expert.** SE puts simple coloring in the chains family
   (6.5–7.5); Royale's ranked learning list places it 12th (after XY-Wing). The
   ladder's family-based reading puts simple coloring, skyscraper, and
   multi-coloring in Expert (chain reasoning is Expert-level for a learner).
   They get ≥6.5.

## The Expert interleaving (the hard part)

Five techniques move *into* Expert (naked quad, hidden quad, UR Type 1, simple
coloring, skyscraper) and must fit ≥6.5 alongside the five already there
(nishio 6.5, BUG+1 6.6, multi-coloring 6.8, UR Types 2–6 7.0, ALS-XZ 7.3).
With 0.1-granularity ratings and the logical chains that must hold:

- **naked quad < hidden quad** (subset family order),
- **UR Type 1 < UR Types 2–6** (Type 1 is the simplest UR),
- **simple coloring < skyscraper < multi-coloring** (multi-coloring *extends*
  simple coloring across chains, so it must rate above it),

the only consistent placement is:

| Rating | Technique                    | Note                                        |
| ------ | ---------------------------- | ------------------------------------------- |
| 6.5    | nishio                       | preserved — procedural floor of Expert      |
| 6.6    | BUG+1                        | preserved — mechanical uniqueness           |
| 6.7    | naked quad                   | incoming — subset generalization            |
| 6.8    | hidden quad                  | incoming — hidden subset generalization     |
| 6.9    | UR Type 1                    | incoming — below UR Types 2–6               |
| 7.0    | UR Types 2–6                 | preserved                                   |
| 7.1    | simple coloring              | incoming — chain reasoning begins           |
| 7.2    | skyscraper                   | incoming — coloring specialization          |
| 7.3    | multi-coloring               | moved up from 6.8 — above its generalization|
| 7.4    | ALS-XZ                       | moved up from 7.3 (+0.1) — stays top        |

**Why multi-coloring and ALS-XZ move.** Multi-coloring must rate above simple
coloring and skyscraper (it extends them), but those two now occupy 7.1–7.2,
pushing multi-coloring to 7.3. ALS-XZ shifts +0.1 to 7.4 to keep multi-coloring
below it (the app's existing order) — the chain family climbs
(simple coloring → skyscraper → multi-coloring) and peaks below the most
abstract elimination (ALS-XZ).

## Re-orderings fixed toward SE + Royale consensus

The Royale 457k-puzzle measurements give a *learning order*: naked single,
hidden single, pointing, claiming, naked pair, X-Wing, hidden pair, naked
triple, swordfish, hidden triple, XY-Wing, simple colouring. SE's ratings agree
on the relative order of the Advanced techniques. Two orderings in the old file
contradicted both sources and are fixed:

- **Hidden single below naked single** (old file had naked 1.2 < hidden 1.5 —
  flipped). Now hidden 1.5 < naked 2.3, matching SE and Royale.
- **Swordfish below hidden triple** (old file had hidden-triple 3.9 < swordfish
  4.6). SE (3.8 < 4.0) and Royale (swordfish 9th, hidden triple 10th) both put
  swordfish first. Now swordfish 3.8 < hidden-triple 4.0.

The X-Wing-vs-naked-triple order also follows consensus (SE 3.2 < 3.6; Royale
X-Wing 6th, naked triple 8th): X-Wing 3.5 < naked-triple 3.6.

## What was measured (and must be re-measured)

The driver applies the *first* firing technique in registry order and restarts,
so re-rating reorders the registry and changes every solve trace. All pinned
ratings are therefore **measured, not guessed**:

- `solve.spec.ts` — the six acceptance grids' ratings under the new order.
- `sudoku-difficulty.spec.ts` / `sudoku-validity.spec.ts` — tier pins.
- `beyond-expert-patterns.spec.ts` — all five BE patterns must still rate
  Beyond Expert (the technique set still cannot finish them).
- `sudoku-generator.spec.ts` — the Novice path: at the 36-clue floor with the
  hidden-only band, `rateTier === 'Novice'` replaces the old
  `isSolvableBySinglesAlone` gate (band-is-the-promise).
- `strategy-guide.spec.ts` — runtime pin that every rating sits inside its tier
  band (the new table must be self-consistent).

Prior measurements that motivated the design:

- Minimal-dig Novice boards: hidden-only 12/24, naked-only 3/24 finishable.
- Capped-36 digs passed the old both-methods gate ~22/24 (~92%).
- The 36-clue floor is kept as a clue-density knob (a 17-clue Novice would be
  valid but sparse; 36 keeps the board friendly for a child).

## Sources

- **Sudoku Explainer (Juillerat, 2007)** — the classic full technique-rating
  system; the 1.2.1 numeric anchors (hidden single 1.5, naked single 2.3,
  pointing 2.6, claiming 2.8, naked pair 3.0, X-Wing 3.2, hidden pair 3.4,
  naked triple 3.6, swordfish 3.8, hidden triple 4.0, XY-Wing 4.2, XYZ-Wing
  4.4, UR 4.5–5.0, naked quad 5.0, jellyfish 5.2, hidden quad 5.4, BUG
  5.6–6.0, chains 6.5–7.5, nishio 7.6–8.1).
- **Royale, 457k-puzzle measurements** — the learning order above; level-need
  statistics (Easy = naked single 100%; Medium = hidden single 55% / naked 45%;
  Hard = hidden single 76% / pointing 15%; Expert = hidden single 26% / naked
  pair 25% / pointing 25% / hidden pair 13%; Master = XY-Wing 72%); X-Wing is
  the hardest step in <1% of Expert puzzles, naked pair in 25%.
- **Pelánek (2014), "Difficulty Rating of Sudoku Puzzles"** — Table 3's
  technique-usage vs difficulty correlation; the methodology behind rating a
  puzzle by its hardest required technique.
- **onlinelistmaker, 9,740-puzzle clue-count study** — the family-based reading
  of Expert ("Expert = swordfish, XYZ-wing or coloring").
- **Nishikawa & Toda (2020)** — strategy-solvable clue generation; the
  academic basis for "a puzzle is rated by the techniques it needs".

No text or data is reproduced from any source; ratings are our own estimates
anchored to the values above, and every divergence from SE is documented per
technique in `strategies.json`.
