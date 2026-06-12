# vault — markdown second-brain conventions

The plain-files structure underneath everything else here: daily and weekly notes
in a git repo, Obsidian-compatible, LLM-greppable, owned by no app. These are the
conventions that survived three years of daily use (and a migration off two
outliner apps — plain markdown is the format you can't be locked out of).

## The tree

```
log/2026/06-Jun/W24/2026-06-08.md     ← daily note
log/2026/06-Jun/W24/2026-W24.md      ← weekly note, lives with its days
```

Every path component derives from the day's **ISO-week Monday**, so a week is
always exactly one folder and never splits across month boundaries — the one rule
that keeps a years-deep archive navigable. [`note-paths.mjs`](note-paths.mjs) is
that rule as code; import it from every tool that touches the tree so it lives in
exactly one place.

## Daily notes ([`templates/day.md`](templates/day.md))

- **Day Plan** — the day as checkboxes, planned in the morning ritual.
- **Notes** — ONE freeform journal stream for the whole day. Nest bullets freely;
  tag inline (`#awareness`, `#gratitude`, `#friction`, ...) so each tag is its own
  virtual log — tag search spans the entire history. Keep a small controlled
  vocabulary; promote an entry to its own note only when it grows into a titled,
  linkable reference.
- **`==highlight==` convention**: in a day plan, `==text==` marks
  *unplanned-but-done* — work that happened without being planned. Distinct from
  unchecked (skipped) and checked (planned and done); the three states make
  honest retrospectives possible.
- **`#friction` tag**: anything that annoyed you. This is the automation backlog
  writing itself — review it weekly, and when something appears twice, capture
  the workaround as a documented procedure (see the root README's ladder).
- Machine sections (vitals, scorecards, briefings) are **appended by services,
  each guarded by its heading** — a section is only added if its heading is
  absent, so manual edits and automation never clobber each other.

## Weekly notes ([`templates/week.md`](templates/week.md))

Planned in a Sunday ritual, reviewed the following weekend. Structure: a small
set of **focus areas** with checkboxes (body, mind, excitement, reflection,
money, errands — adjust to your life), then a review section (*proud of*,
*want to improve*, *former blind spots*). Day-of-week sub-checkboxes (`L K M J V
S D` or `M T W T F S S`) under recurring items track per-day adherence at a
glance.

## Why git

- **Sync**: push/pull beats any proprietary sync, works headless on a server,
  and merge conflicts in per-day files are rare by construction.
- **Services write to the vault**: a scheduled job appends its section, commits
  only its file, pushes. Every machine and client sees it.
- **History is queryable**: `git log -- log/2026/` is a free audit trail.

## Tools that pair with this

- [habit-sentinel](../habit-sentinel/) appends a nightly scorecard section via
  its `onScorecard` hook.
- [morning-prepull](../morning-prepull/) creates the day note from the template
  and pre-fills the data sections before you wake up.
