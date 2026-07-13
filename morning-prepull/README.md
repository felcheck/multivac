# morning-prepull — the briefing pattern

A service that runs before you wake up, pulls your data sources, and pre-populates
today's note in the [vault](../vault/) — so your morning planning ritual starts
with the data already on the page instead of with twenty minutes of gathering.

In production this pattern pulls a wearable (recovery, sleep), a smart scale
(weight + 7-day trend), the training plan (today's session + macro targets), and
yesterday's unfinished tasks (aged: "⚠️ 3 mornings running"). The skeleton here
ships with stub sources you replace with your own — see
[`prepull.example.mjs`](prepull.example.mjs).

## The five rules that make it trustworthy

1. **Pull latest notes first** — build on what's there.
2. **Sources fail independently** — a dead API renders `(unavailable)`; the note
   always ships. Partial data beats no briefing.
3. **Append a section only if its heading is absent** — an early manual start or
   a phone capture never gets clobbered. Idempotent per-section; safe to re-run.
4. **Commit only the day's file, push** — every machine and client sees it.
5. **One deterministic heartbeat** (ntfy) — "ready" + source flags, never the
   data itself, sent by the script with plain `fetch`. No LLM in the path: put
   notifications where the network and the determinism live.

## Deploy

Same shape as [habit-sentinel's](../habit-sentinel/systemd/): a oneshot systemd
user service + a daily timer (`OnCalendar=*-*-* 08:45:00 <your-tz>`,
`Persistent=true` so a missed run fires on boot). Pair it with the
[notify](../notify/) failure template so a broken morning run pings your phone.

## Pairs well with

Both of these started as "would be nice" and now run in production — the pattern
generalizes cleanly:

- An **intent brief** in the heartbeat: the ready-ping carries today's plan facts
  (session · day type · the day's one number) instead of a bare "ready", so the
  briefing lands on your phone as a sentence you can act on — and your
  [habit-sentinel](../habit-sentinel/) reminders inherit that same framing. Still
  verdict-only: intent, not the underlying data.
- The **morning-restates-the-finalized-number** handoff: anything an evening job
  could only *estimate* (a wearable's daily total is still accruing at night) is
  recomputed here at dawn, when the source has closed the books — so the number on
  the page is the authoritative one, and last night's `~` estimate never becomes
  the record.
- An **evening twin**: the same skeleton at ~18:00 pulling the day's totals
  (activity, food) before an end-of-day reflection ritual — the dusk bookend to
  the dawn one.
