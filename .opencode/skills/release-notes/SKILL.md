---
name: Release Notes
description: Add an entry to the app's changelog.json when a change alters user-visible behavior (use before committing/PRing changes to the Sudoku app)
---

# Release notes

The app shows users a "What's new" modal when a new version is ready. The
notes come from `sudoku-app/public/changelog.json`, a static file deployed to
the site root and fetched with `cache: 'no-store'` (see gotcha 17 in
`AGENTS.md` for the mechanism).

## When to add an entry

Add (or extend the newest) entry whenever a change **alters what users see or
can do**: new features, changed behavior, fixed bugs users could hit.

Skip it for: refactors, test-only or docs-only changes, internal tooling,
submodule bumps with no user-visible effect. When in doubt, ask the user.

## Workflow

1. Read the current `sudoku-app/public/changelog.json` — entries are
   **newest-first**; today's date in ISO form (`YYYY-MM-DD`) is the newest.
2. Decide whether the in-flight change needs an entry (rules above).
3. If the newest entry already has today's date and covers the same area of
   the app, fold the change into it (same release, same day) instead of
   adding a duplicate entry.
4. Prepend a new entry otherwise. Shape:

   ```json
   {
     "date": "YYYY-MM-DD",
     "title": "Short human title",
     "notes": [
       "One plain-language sentence per change.",
       "A second note."
     ]
   }
   ```

5. Validate the file parses as JSON (the app degrades gracefully when it
   doesn't, but the modal then shows only the fallback message).
6. Include the changelog change in the **same commit** as the code change it
   describes — the modal is rendered by the *old* bundle, so the deployed
   file must be current by the time the update activates. Never commit code
   without asking the user first (repo rule).

## Voice and content rules

- Write for the **player**, not the developer: "Scanning now works with
  photos taken at an angle" — not "DP chain fit in cells.ts".
- No internal names (services, files, gotcha numbers), no version numbers
  (the app has no versioning scheme).
- 1–3 notes per entry; each note is one sentence, present tense, positive
  framing of the outcome.
- `title` is a 1–4 word summary; `date` is the day the entry was written.