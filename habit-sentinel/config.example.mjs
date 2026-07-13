// habit-sentinel config — copy to config.mjs (gitignored) and make it yours.
// Four example habits showing the three built-in sensors plus a custom one.

import { fileSensor, commandSensor, ntfyNumberSensor, ntfyConfirmSensor } from './sensors.mjs';

const TZ = 'America/New_York';            // your IANA timezone

export default {
  timezone: TZ,
  ntfy: { topic: 'CHANGEME-private-random-topic' },  // topic name = auth; make it unguessable
  mode: 'ladder',                          // ladder | flags-only | scorecard-only
  scorecardAt: '21:30',

  habits: [
    // ── Journaling: the behavior produces a file ─────────────────────────────
    {
      name: 'journal',
      tag: 'memo',
      sense: fileSensor(d => `${process.env.HOME}/notes/journal/${d}.md`),
      flagAt: '20:00',
      flagMessage: () => 'No journal entry yet — even three lines count',
    },

    // ── Weigh-in: a script you already have knows the answer ─────────────────
    // Any fetcher that prints JSON works (smart-scale API, Withings, a CSV export).
    {
      name: 'weigh-in',
      tag: 'balance_scale',
      sense: commandSensor('node', d => ['./fetch-scale.mjs', d],
        (out, ctx) => ({ detected: out.latest?.date === ctx.date })),
      // Unofficial APIs appreciate gentleness: poll every tick until noon, hourly after.
      senseWhen: (ctx) => ctx.time <= '12:00' || ctx.time.endsWith(':05'),
      flagAt: '09:30',
      flagMessage: () => 'No weigh-in yet — the scale takes 10 seconds',
    },

    // ── Steps: your phone counts them; a Shortcut posts the number ───────────
    // (see docs/ios-steps-bridge.md). Weekends get an earlier checkpoint because
    // unstructured mornings are where step counts historically collapse.
    {
      name: 'steps',
      tag: 'athletic_shoe',
      sense: ntfyNumberSensor({ topic: 'CHANGEME-steps-topic', threshold: 8000, timezone: TZ }),
      flagAt: (ctx) => (ctx.weekend ? ['11:00', '17:00'] : ['17:00']),
      flagMessage: (info) => info.count
        ? `${info.count.toLocaleString()} steps — ${(info.threshold - info.count).toLocaleString()} short of the floor; a walk closes it`
        : 'No steps reading yet today — is the phone bridge running?',
      celebrateMessage: (info, streak) =>
        `✓ ${info.count.toLocaleString()} steps — floor cleared${streak >= 2 ? ` — ${streak} days straight` : ''}`,
    },

    // ── Workout: custom sensor + schedule gating ─────────────────────────────
    // Only sensed on scheduled days — derive the schedule from your actual plan,
    // never infer it. Rest days show as not_scheduled and don't break streaks.
    {
      name: 'workout',
      tag: 'muscle',
      appliesOn: (ctx) => ['Mon', 'Wed', 'Fri'].includes(ctx.dow),
      sense: async (ctx) => {
        // Anything goes here: a wearable API, a gym-checkin scrape, a calendar query.
        const res = await fetch(`https://example.invalid/workouts?date=${ctx.date}`);
        const sessions = await res.json();
        return sessions.length
          ? { detected: true, sport: sessions[0].sport, minutes: sessions[0].minutes }
          : { detected: false };
      },
      flagAt: '19:00',
      flagMessage: () => 'Training day — no session detected yet',
      celebrateMessage: (info, streak) =>
        `✓ ${info.sport} detected (${info.minutes} min)${streak >= 2 ? ` — ${streak} days straight` : ''}`,
    },

    // ── Meds: a manual habit with no data trail — you tap to confirm ──────────
    // The gap flag ships a "Done ✅" button (an ntfy http action) that POSTs to a
    // private confirm topic; ntfyConfirmSensor polls that topic and detects the
    // tap. The reminder *is* the checkbox — nothing to open, nothing to tick.
    // Use the SAME unguessable topic in the sensor and the button. `clear=true`
    // dismisses the notification on tap so the button can't be double-fired.
    {
      name: 'meds',
      tag: 'pill',
      sense: ntfyConfirmSensor({ topic: 'CHANGEME-meds-confirm-topic', timezone: TZ }),
      flagAt: '21:00',
      flagMessage: () => 'Meds tonight? Tap Done ✅ when taken',
      flagActions: () =>
        'http, Done ✅, https://ntfy.sh/CHANGEME-meds-confirm-topic, method=POST, body=done, clear=true',
    },
  ],

  // Optional: also write the day's results somewhere of yours (a note, a DB, a
  // dashboard). The JSONL record is always written regardless.
  // onScorecard: async (day) => { ... },
};
