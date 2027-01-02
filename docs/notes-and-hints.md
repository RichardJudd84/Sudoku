# Notes & Hints — the paper model

This document records the design decisions for reworking pencil marks toward a
paper-like experience, and the hint system built on top of the new model. It is
the full record of a design conversation (Dec 2026); the decisions below are
**settled** and all three phases have **shipped** (see the phasing section).
This supersedes the all-alive candidate model shipped in `38865be`.
**A later simplification (Jan 2027) superseded parts of this record — see the
postscript at the end.**

The idea started from an observation about real solvers: people don't reach for
pencil marks until they *have to* — usually when several eliminations must land
before a naked single appears. That moment is measurable (how many technique
applications precede the next placement), and the hint system is built around
it: **the notes-off hint shows the whole path to the next digit; the notes-on
hint shows the next step, in the language of the player's own notes.**

## The product goal

> **Keep the app as close to a paper puzzle as possible unless the user
> chooses otherwise.**

On paper you write your own notes: you start with *nothing* written, write
candidates down as pencil marks, and strike them through with the same pencil.
Neither candidate model the app has had expresses that:

- **Legacy all-false (whitelist)** — an untouched cell looked identical to a
  cell whose candidates were all ruled out; "nothing written yet" was
  inexpressible, which is why `migrateLegacyCandidates` exists at all.
- **All-alive (current)** — every unmarked digit is implicitly a candidate.
  That fixed the first problem but made "everything is a candidate" the default
  state, which is the anti-paper stance: paper starts blank. It also forced the
  hidden auto-tracking described below, machinery that exists only to keep the
  implicit sets tidy.

## Decision 1 — tri-state candidate marks

A candidate slot is `null | true | false`:

| State  | Meaning                          | Paper equivalent        | Rendering                  |
| ------ | -------------------------------- | ----------------------- | -------------------------- |
| `null` | untouched — the player hasn't looked | nothing written there   | blank                      |
| `true` | the player wrote it as a candidate | written down            | the small number           |
| `false`| the player struck it through       | crossed out with pencil | the small number, struck   |

- Type: `CandidateMark = true | false | null`; `ISudokuCell.possibleValues`
  becomes `{1..9: CandidateMark}`. JSON serialises `null` fine — the persisted
  shape needs no envelope change.
- **A fresh board is 81 blank mark grids**, not 81 grids of implicit candidates.
  A fresh page is blank, exactly like paper.
- **Reset is a fresh page**: every mark returns to `null` (today: "all alive").
- **Tap cycle** (notes mode, the selected digit): `null → true → false → null`
  — write, strike, erase. This replaces the boolean flip and is what a pencil
  does with a candidate. (The current tap is
  `possibleValues[value] = !possibleValues[value]` in
  `sudoku-cell-component.ts`.)

## Decision 2 — notes off means the page is closed

With `notesActive` off:

- Marks are **retained but never touched, always hidden** (the `hideNotes` flag
  stays; a player who wrote marks and switched notes off finds them as they
  left them when they switch back on).
- The **hidden auto-tracking goes away**: the board no longer auto-eliminates
  placed digits from candidate sets while notes are off. Nothing visible
  depends on it — the solver ignores marks, the hint overlay draws its
  eliminations independently, and the chain (Decision 4) is computed from
  placed digits only. It was invisible bookkeeping for the all-alive model's
  sake.
- The mode toggle stays locked, and a stale `POSSIBLE_VALUES` input still
  degrades to `VALUE`, as today.

## Decision 3 — auto-elimination strikes what is written

The `autoEliminate` setting (default **off**, unchanged) now governs the
notes-on world only, and the tri-state makes it paper-like:

- When a digit is placed, auto-elimination flips that digit's **`true` slots**
  to `false` in the digit's row/column/box — it strikes through candidates the
  player actually wrote — and **leaves `null` cells alone**. You do not cross
  out a candidate you never wrote.
- The wholesale pass (a loaded/scan/replaced board) and the `autoEliminate`
  off→on retroactive transition both reduce to one operation: *strike the
  written marks of every placed digit*. (The transition pass shipped in
  `38865be`; same shape, less state.)
- Switching auto-elimination back off does **not** undo removals — strikes are
  deliberate and stay, as today.

## Decision 4 — hints with notes off: the chain

When notes are off and the player asks for a hint, the card shows **the path to
the next digit the puzzle's tier allows** — the shortest one, not a single
technique:

- **The chain** is the **shortest path to the next digit the saved tier
  allows** — a hint never teaches above the player's band, even when a shorter
  route runs through an Expert technique. With a tier, `shortestChainToPlacement()`
  (solver's `solve.ts`) runs a breadth-first search over firing-technique
  combinations, branching only into techniques in the tier's band
  (`allowedForTier`, the `strategies.json` ratings), and stops at the first
  step that contains a **placement**; registry order gives the easiest-first
  tiebreak among equal-length chains. No tier (a legacy save) — or
  **'Beyond Expert'**, above every band — leaves the chain driver-faithful:
  repeatedly apply the first firing technique (the registry's easiest, exactly
  what `solve()` does) and stop at the first step with a placement. When the
  bounded search (depth cap 6, node budget 300, visited-state dedupe) finds
  nothing within the band, the driver-faithful trace stands in rather than
  losing the hint. The search is hint-only — `solve()`, `rateTier`, the
  generator, and the solution counter keep the driver's trace untouched.
- **It degrades gracefully**: if a hidden or naked single fires right now, the
  chain is one step long — today's card. Chains only get interesting when
  scanning stalls, which is precisely the moment a real solver reaches for a
  pencil. The degradation is gated on the chain **ending in a placement**: a
  one-step chain that never places still renders as a chain (the next bullet).
  The degraded card's options are **limited to techniques that end in a
  placement** (notes off, the card's promise is the next digit — an
  elimination-only option would land no value) **and capped to the tier's
  techniques** — the driver's own technique is always among them (only in the
  degenerate case where the cap empties the list does the uncapped list stand
  in, so the card is never empty). Step mode keeps every firing technique —
  with notes on, elimination-only hints are what the player wants, and the
  alternatives strip is the player's explicit choice, so the cap is a
  chain-mode concern only.
- **When the chain leads to no digit**: if the technique set runs out before
  anything is placed (`end` is `'stuck'` or `'cap'`), the card shows the whole
  dead-end trace — the head reads **"Deduction chain"** (not "Next digit") with
  an explanatory line under it ("This chain of deductions leads to no digit —
  the position is beyond the techniques in the guide…"), no line wears the
  payoff highlight, and the first line is selected by default. The list is
  scrollable (max-height ≈ four lines, `min(40vh, 320px)`) and every line is
  numbered, so a long chain stays navigable. The shape is rare and hard to hit
  with a *valid* board — a measured search over 4000 random thin boards found
  276 no-payoff starts but **none unique** (technique-set stalling correlates
  with ambiguity), and no pattern removal or isomorphic variant produced a
  multi-step one — so the verified fixture is a **one-step** no-payoff chain
  (an ALS-XZ elimination that exhausts the set, on a mid-trace position of the
  curated Platinum Blonde pattern, unique). One step is exactly the edge the
  presentation must not degrade.
- **Presentation**: a numbered list — technique name plus its difficulty tier's
  pill plus the plain-language conclusion (`conclusionFor`), the final placement
  highlighted as the payoff.
  **The board draws the whole chain at once** (`hintChain` + `hintSelected`
  inputs — every step's shapes together, the selected step at full strength and
  every other faded back, so the player sees every deduction leading to the
  next digit, not just the line they are reading — except the payoff: the step
  that places the digit is exempt from the dimming, at full strength whether it
  is selected or not, so the chain's destination always reads); **tapping a line
  selects it** and the selection swaps on the board (the placement stays drawn,
  never dimmed), while the head's **chevron** expands the selected line's
  technique description through the step card's floating body — a line tap
  selects without opening, the chevron toggles. The alternatives strip drops out
  in chain mode — the chain *is* the path.
- Computed **fresh on every press, never cached** (the existing idiom); every
  close path (✕, Escape, toggle, board touch, board edit, reset) is unchanged
  — plus one new one: **toggling the notes setting closes the card**, since
  the setting decides which card shape the press should have produced (the
  play view's settings effect dismisses it; in the zoneless app the dismissal
  ends with `markForCheck()` — gotcha 9's idiom, or the template never
  re-renders and the card stays visually open).
- **The chain length is the notes-pressure signal**: the original measurement
  idea ("how many technique applications before a value can be added"), now
  computed contextually at the moment of need instead of baked into a rating.
  It connects to the rating ladder's own pencil-mark boundary (SE 2.3→3.0:
  naked single is the last technique that needs no pencil; naked pair the first
  that does) — the chain shows that boundary *live, on this position*. The UI
  never suggests notes; a long chain is information, and the player decides
  whether to open the pencil. The decision to use notes stays entirely the
  player's.

## Decision 5 — hints with notes on: truth deduces, notes filter (Policy 1)

With notes on, the card shows **the next step only** (as today), but the
player's marks shape what it says:

- **The deduction is always sound**: techniques fire on computed candidates —
  the ground truth derived from placed digits. The solver never reasons *from*
  the marks, so a wrong or incomplete note can never corrupt a hint into
  confident wrong advice (the same failure class as a wrong scanned clue).
- **The notes filter the presentation** (as implemented, all in the engine —
  `sudoku-hints.ts`'s `notesForStep`, surfaced as `HintOption.conclusion` +
  `HintOption.annotations`; the board's visualization always stays faithful to
  the technique's full pattern, and the `TechniqueStep` is never mutated):
  - An elimination the player has already struck (`false`) is **never
    re-taught** — it drops out of the conclusion line, so the hint shows only
    what is new relative to their notes.
  - The naked single's candidate picture on the board stays drawn from
    **computed truth** (superseding the earlier "draw it against the player's
    marks" plan): under Policy 1 truth wins every contradiction, so the marks
    engage only through the card's text, never through the visualization.
  - **Confirmation**: when a placement step's cell holds exactly one written
    candidate that matches it, the card confirms the player's own naked single
    ("Confirmed — 9 is the only candidate you wrote at r5c5") — the notes are
    part of the user's solution, and the solver validates it. The placement is
    still stated; the confirmation sits under it.
  - **Discrepancies are surfaced, not swallowed**: when a step rules out a
    candidate the player wrote (`true`), or places a digit the player struck
    (`false`), the card names the clash ("You wrote 5 at r3c7, but this
    technique rules it out.") instead of silently contradicting or ignoring
    the notes. The deduction is unchanged either way — the annotation is a
    question to the player's notes, not a revision of the step.
  - Untouched (`null`) slots are **no opinion**: they never annotate, and the
    computed truth stands in for them.
- **Rejected — notes deduce as truth** (the alternatives considered): reasoning
  from the marks directly fails on incomplete notes (a cell with one digit
  written because the player hasn't finished, not because it's a single,
  becomes a false naked single), and trusting marks outright makes wrong
  notes produce wrong hints. A future upgrade for phase C or later: verify any
  *placement* against `countSolutions` before showing it (a bounded search —
  milliseconds, the validity gate already works at this scale) and suppress the
  hint if uniqueness dies. Not in phase C's scope.

## Decision 6 — migration

Migration stays where it is: `SudokuDataProvider.read()`, in memory, persisted
by the play view's next autosave. As implemented (`notes.ts`'s
`migrateLegacyCandidates`), it is a **per-cell shape heuristic** — the cell's
own shape says which era wrote it, no envelope version needed (superseding the
era-based table this document first proposed):

| Cell shape (empty cells only; valued cells are left alone) | Migrates to |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Any slot is `null` | already tri-state — untouched |
| All `false` (whitelist-era untouched)             | all `null` — "nothing written" is what those cells always meant                                       |
| All `true`  (the player wrote all nine)           | **preserved as written** — the whitelist era is the only model that ever shipped, and there `true` was only ever set by the player tapping a candidate; blanking would erase their work. A current-shape cell with all nine written is indistinguishable — and means the same thing, so both survive |
| Mixed booleans (a shortlist from either era)      | `true → true` (written), `false → null` (absence is "no opinion"; computed truth fills it)            |

The all-alive model (`38865be`) is dev-only and never deployed, so no shipped
save carries its shape; the whitelist era is the only producer of legacy cells,
and its `true` is the player's own handwriting — which is why the all-`true`
case preserves rather than blanks. Malformed boards are skipped, never thrown
on.

## What the tri-state unlocks

Beyond the paper-like defaults, the third state is what makes the rest
possible:

- Auto-elimination that never writes into blank cells (Decision 3).
- Knowing **where the player has an opinion** — `null` means "no opinion,
  reason freely"; `true`/`false` mean "respect this" (Decision 5).
- Confirming the player's own deductions instead of only deriving new ones.
- A future **audit** of the notes against truth (detecting wrongly struck
  candidates — a "check my notes" feature) is now representable; not scheduled.
- The chain-length pressure signal (Decision 4).

## Phasing

Each phase shipped independently (all three complete):

- **A — Tri-state model.** ✅ `CandidateMark` type, rendering (written / struck /
  blank), the tap cycle, reset → all `null`, the migrations above, a
  `notes.ts` rework (`eliminateDigitInUnits` strikes `true` slots only; the
  all-alive helpers go), and the auto-elimination semantics of Decision 3 —
  A must carry those, or `autoEliminate` would scribble `false` across every
  cell of a unit. No solver or hint changes.
- **B — Chain hints + the simplification.** ✅ `stepsToNextPlacement()` in the
  solver's `solve.ts` (the driver loop with a stopping condition), the tappable
  chain card in the play view, and removing the hidden auto-tracking from the
  notes-off path (Decision 2 — the board's `autoEliminates` gate is now
  `VALUE mode && notesActive && autoEliminate`).
- **B+ — The tier cap.** ✅ `shortestChainToPlacement()` — a bounded
  breadth-first search over firing-technique combinations restricted to the
  saved tier's band — feeding the chain card (notes off) and the degraded
  one-step card's options cap, with the driver-faithful trace as the fallback
  (no tier, Beyond Expert, or search exhaustion). Hint-only: the rating and
  the generator keep the driver's trace.
- **C — Notes-aware hints.** ✅ Policy 1 filtering, confirmation, and
  discrepancy surfacing — all engine-side in `sudoku-hints.ts`
  (`notesForStep`, `HintOption.conclusion`, `HintOption.annotations`), rendered
  by the play card's annotation list. The board visualization stays truth-driven
  (Decision 5).

A changes the persisted shape, but C's semantics were settled by this document
(Policy 1), and `null | true | false` carries everything Policy 1 needs — so A
was safe to build first.

## What does not change

- Notes off: toggle locked, marks hidden, paper-like solve view.
- Readonly cells never take marks; marks on a cell persist when a value is
  placed over it and return when the value is cleared, as today.
- The solve view stays paper-like: no win check, no live validation, no
  timer — the hint button remains its only on-demand solver pass.
- Notes and auto-elimination default **off**; the app is paper sudoku unless
  the player opts in.

---

## Postscript — the simplification (Jan 2027)

The product goal above survived; the mechanism around it did not. A later
pass simplified the app in the same direction this document was pushing:
**notes are now always on, and the hint is always the chain.** What changed:

- **Decision 2 is superseded — there is no notes-off state.** The
  `notesActive` setting is gone: marks are always shown (the one exception is
  a hint on screen — the overlay's own shapes represent every elimination
  independently), and the pencil/square mode toggle is always reachable
  (disabled only in `PUZZLE` mode, for clue entry). The "page is closed"
  state existed to protect a paper-like default; with the setting gone, the
  paper-like default *is* the only state.
- **Decision 3 is superseded — auto-removal is gone entirely.** The
  `autoEliminate` setting, the board's per-placement and wholesale
  elimination passes, and `eliminateDigitInUnits` were removed. Writing a
  candidate and striking it through are the player's explicit pencil acts,
  full stop — the tri-state model (Decision 1) and its tap cycle
  (`null → true → false → null`) remain, untouched.
- **Decision 5 is superseded — the step card is gone.** `assessHints` lost
  its `mode` parameter: it always returns the chain to the next digit
  (Decision 4's shape, now the only shape), and the player's marks are never
  consulted — the solver sees placed digits only, in every mode. The step
  card, its annotations (`notesForStep`, `StepAnnotation`), and the
  alternatives strip were removed; a one-step chain ending in a placement
  renders as a plain one-line chain card, not a degraded compact card.
  Policy 1's insight — truth deduces, notes never corrupt a hint — is now
  structural rather than a presentation filter: nothing reads the marks at
  all.
- **Decision 4's tier cap stays.** Hints still never teach above the
  puzzle's tier (`allowedForTier`), and a missing tier or 'Beyond Expert'
  still falls back to the driver-faithful trace.
- **Decision 4's presentation was redesigned the same month** (the hint-card
  redesign): the card is a **floating overlay** — anchored below the header,
  covering the controls and the difficulty row, so the board keeps its full
  size however long the chain — and the chain renders as a strip of
  interlocking **chevron chips** instead of the numbered list: one chip per
  technique, carrying only the sequence number and the technique's name, its
  **background the technique's difficulty tier** (the `[data-tier]` rules in
  `styles.scss` expose `--tierBg`/`--tierFg`, which the difficulty chips and
  the hint chips share). The head carries the chain's **promise** — the
  payoff's conclusion ("Place 6 at r7c8") — in place of a static label; a
  no-payoff chain keeps its "Deduction chain" head and message. The payoff
  chip wears a green-ringed number badge and is selected by default; tapping
  a chip selects it (the board swaps which step is at full strength), and the
  head's chevron expands the selected chip's **full details** (name, tier
  pill, conclusion — the row content the compact chip no longer carries) plus
  its technique description — at its normal size, so the interlock gaps
  around it never close. The strip scrolls **horizontally in a single row**
  (a long chain never grows the card over the board), replacing the list's
  ≈four-line cap, and opening the card scrolls the selected chip into view
  (the payoff is the last chip and the default selection — it can start
  off-screen on an overflowing chain).
- **The `AppSettings` service and the settings menu stay** as the extension
  point this document's "what the tri-state unlocks" section anticipated:
  the model started empty (a "No settings yet" placeholder row), and adding
  a setting is still three edits — a field, a default, a menu row. Legacy
  saves carrying `notesActive`/`autoEliminate` drop those keys on load
  (the unknown-key rule), so the persisted shape needs no migration.
- **The first setting to return is wrong-entry marking** (Jan 2027, the same
  month): the validated puzzle's unique solution is stamped onto every cell
  as its `solution` when the puzzle is saved, and the solve view marks
  entries that differ from it in the conflicts' red tint — **off by default**,
  the paper-like default standing until the player asks, on through the
  settings menu's "Mark wrong entries" toggle, and while any hint card is up
  regardless. The hint's assessment gained a gate before the chain, and the
  conflicts gate folded into it: completion → **wrong entries** → the chain —
  a stamped solution is conflict-free, so a conflicting board always carries
  a wrong entry, and one check against the solution counts them together. The
  hint validates the board before it teaches, and a wrong entry is not a
  position to teach from. Saves that predate the `solution` field derive it
  lazily in the solve view (one bounded search, idempotent); a board whose
  solution cannot be derived is never marked. The player's marks stay out of
  it entirely — the gate compares placed digits against the solution, the
  same structural rule Policy 1 established for hints.
- **The placement gained an answer surface** (Jan 2027, the same month): the
  board overlay draws the reasoning art alone — the per-placement green disc
  is gone, and the hinted cell itself wears the target marker (a
  hint-coloured ring, the `.focused` idiom, with a ghost digit inside, so the
  destination reads before the move is played). When the open chain places a
  digit, the **keypad becomes the answer surface**: the pad wears `.hinting`
  (the hint-colour channel), the suggested digit's key wears the filled look
  plus a dashed border, every other key is inert, and pressing it places the
  digit through the normal edit path and emits `hintPlaced` — deliberately
  **not** `edited`, whose close path would dismiss the card mid-walkthrough.
  The play view checks completion first (the celebration takes over if the
  digit finished the board), then re-assesses the hint: the next chain step's
  placement, so the player **walks the solve one digit at a time**. No-payoff
  chains leave the pad in its normal mode; the target marker clears when the
  card closes.

Decision 6 (migration) is unaffected — `migrateLegacyCandidates` still runs
on load. The chain-length pressure signal (Decision 4) is unaffected: the
chain *is* the signal, and it is now the only card.