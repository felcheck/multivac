# habit-sentinel

A closed-loop habit engine: **remind → detect → flag while recoverable → celebrate → record.**

Habit apps make you do the bookkeeping. This inverts it: a **sensor** detects each
behavior wherever it already leaves data — your scale's API, a food-log file, a
wearable's workout list, a step count your phone posts. You never tick a box.

The loop, over one day:

```
08:45  intent brief        what today asks of you (your morning briefing carries it)
07:52  ✓ celebration       weigh-in detected — low-priority push: glows, doesn't buzz
14:00  ⚠ gap flag          nothing in the food log — buzzes, while lunch is recent memory
17:00  ⚠ gap flag          "6,400 steps — 1,600 short of the floor; a walk closes it"
18:20  ✓ celebration       floor cleared — the walk happened
21:30  🏆 scorecard         the truth, recorded: 4/4, streaks updated, one JSONL line
```

**Silence is the reward** — a day on track makes almost no sound. Flags only fire
inside a recoverable window (a 9:30 weigh-in nag is useless at 21:00, so it stays
silent). Streak milestones (3/7/14/30/60/100 days) escalate celebrations from a
quiet glow to actual fanfare. Perfect days get a trophy.

## Why sensors instead of checkboxes

Self-reported tracking measures bookkeeping, not behavior. In the personal system
this was extracted from, checkbox "completion rates" ran **5–7%** on days where the
underlying data proved the habit actually happened — the behavior stuck, the
record lied. Sensors make the record true, which makes the streaks real, which
makes the feedback worth feeling something about.

## Quick start

Requires Node 18+. Zero dependencies.

```sh
git clone https://github.com/felcheck/multivac && cd multivac/habit-sentinel
cp config.example.mjs config.mjs   # make it yours: timezone, ntfy topic, habits
node sentinel.mjs --dry-run        # see what a tick would do, no pings
node sentinel.mjs                  # one real tick
```

Install the [ntfy](https://ntfy.sh) app, subscribe to your topic (pick something
unguessable — the topic name is the auth), and schedule a tick every 15 minutes
during waking hours (see [Deploy](#deploy)).

## Anatomy of a habit

```js
{
  name: 'steps',
  tag: 'athletic_shoe',                 // ntfy emoji for its pings
  sense: async (ctx) => ({ detected: true, count: 8214 }),   // the only required field
  appliesOn: (ctx) => !ctx.weekend,     // optional schedule gate (not_scheduled ≠ missed)
  senseWhen: (ctx) => true,             // optional throttle for expensive/unofficial APIs
  flagAt: ['17:00'],                    // checkpoint(s), or (ctx) => [...] for dynamic ones
  flagMessage: (info, ctx) => '...',    // make it actionable: say the gap, not the guilt
  celebrateMessage: (info, streak) => '...',
}
```

Four sensor factories ship in [`sensors.mjs`](sensors.mjs):

- **`fileSensor`** — the behavior produces a file (journal entry, food log, export)
- **`commandSensor`** — a script you already have prints JSON that knows the answer
- **`ntfyNumberSensor`** — your phone posts a number to a private topic
  (steps, minutes, anything) — see [docs/ios-steps-bridge.md](docs/ios-steps-bridge.md)
- **`ntfyConfirmSensor`** — for habits with no data trail: you tap to confirm
  (see below)

A custom sensor is any `async (ctx) => ({ detected, ...info })`.

### Manual habits, without the checkbox

Some habits leave no data anywhere — meds, a stretch, a call home. Rather than
regress to a checkbox you have to remember to tick, make the **reminder itself the
input**: the gap flag carries a `Done ✅` button (an [ntfy http action](https://docs.ntfy.sh/publish/#action-buttons))
that POSTs to a private confirm topic, and `ntfyConfirmSensor` polls that topic for
the tap. One tap from the lock screen both records the habit and dismisses the
nag (`clear=true`). A habit becomes a tap-input purely by config — a `sense:`
using `ntfyConfirmSensor` and a matching `flagActions` button, both pointed at the
same unguessable topic (see the `meds` habit in
[`config.example.mjs`](config.example.mjs)). No new code, and it still flows
through the same detect → celebrate → score loop as every sensed habit.

## The record

Each night at `scorecardAt`, one line lands in `habit-log.jsonl`:

```json
{"date":"2026-06-12","habits":{"weigh-in":{"status":"done","detected_at":"07:52"},"steps":{"status":"done","count":8214,"threshold":8000},"workout":{"status":"not_scheduled"}}}
```

`not_scheduled` is transparent to streaks — rest days don't break them. The
`onScorecard` hook additionally hands you the day's results to write anywhere
else: a daily note, a database, a dashboard.

## Deploy

systemd user units are in [`systemd/`](systemd/) — edit paths, then:

```sh
cp systemd/habit-sentinel.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now habit-sentinel.timer
```

Or cron: `5,20,35,50 6-21 * * * cd ~/multivac/habit-sentinel && node sentinel.mjs`

Tips from running this in production:

- **Offset the tick minutes** (:05/:20/:35/:50) from any other job that shares an
  OAuth token — two processes refreshing the same rotating token concurrently is
  a classic silent breakage.
- **Throttle unofficial APIs** with `senseWhen` — a sensor that does a full login
  per call shouldn't run 64 times a day.
- Modes: `ladder` (everything — good for installing a habit), `flags-only`
  (no celebrations), `scorecard-only` (pure measurement, no intraday pings).
  Dialing down later is a one-line change.

## Design rules

1. **Detect, don't ask.** If the behavior leaves data, sense it there.
2. **Flag while recoverable.** "800 short — a walk closes it" at 5pm changes the
   day; a midnight "you failed" is an obituary.
3. **Celebrate the transition,** the moment it lands. Quiet for routine, loud for
   milestones.
4. **Keep payloads to verdicts.** Pings carry streaks and gaps — not weights, not
   calories. The detail belongs in your private record.
5. **The record must be true.** Otherwise none of the stats deserve your trust.
