#!/usr/bin/env node
// habit-sentinel — closed-loop habit engine: remind → detect → flag → record.
//
// Every habit is a small control loop. A SENSOR detects the behavior wherever it
// leaves data (an API, a file, a phone bridge) — no manual bookkeeping. The moment
// a behavior lands, a CELEBRATION fires (low-priority ntfy: it glows, doesn't buzz).
// If a habit is missing inside its recoverable window, a FLAG fires (default
// priority: it buzzes) while there's still daylight to fix it. At night, a
// SCORECARD records the truth — one JSONL line per day — so adherence stats mean
// something. Silence is the reward: a system on track says nothing.
//
// Usage:
//   node sentinel.mjs                       # one tick, ./config.mjs
//   node sentinel.mjs --config my.mjs       # explicit config
//   node sentinel.mjs --dry-run             # evaluate + print, no pings/writes
//   node sentinel.mjs --at HH:MM            # pretend it's that time (testing)
//   node sentinel.mjs --date YYYY-MM-DD     # pretend it's that date
//
// Run it every 15 minutes during waking hours (systemd timer or cron). Per-day
// state makes every ping idempotent — each celebration/flag fires at most once.
// Sensor failures are non-fatal (logged, retried next tick); only a scorecard
// write failure exits non-zero. Zero dependencies; Node 18+.

import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';

// ---- CLI ----
const argv = process.argv.slice(2);
const DRY = argv.includes('--dry-run');
const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const CONFIG_PATH = path.resolve(arg('--config') || './config.mjs');

// ---- Config + defaults ----
const userConfig = (await import(pathToFileURL(CONFIG_PATH))).default;
const cfg = {
  timezone: 'UTC',
  mode: 'ladder',                  // ladder | flags-only | scorecard-only
  scorecardAt: '21:30',
  milestones: [3, 7, 14, 30, 60, 100],
  flagWindowMinutes: 120,          // a flag is useless once the moment has passed
  stateDir: path.join(os.homedir(), '.local', 'state', 'habit-sentinel'),
  logFile: path.join(path.dirname(CONFIG_PATH), 'habit-log.jsonl'),
  ntfy: { server: 'https://ntfy.sh', topic: null },
  habits: [],
  onScorecard: null,               // async (day, ctx) => {} — write it anywhere else you like
  ...userConfig,
};
if (!cfg.ntfy.topic) { console.error('config.ntfy.topic is required'); process.exit(1); }

const log = (msg) => console.log(`[sentinel] ${msg}`);

// ---- Time, in the configured IANA timezone ----
const tzDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: cfg.timezone }).format(d);
const tzTime = (d = new Date()) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: cfg.timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const dowOf = (date) => new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
const addDays = (date, n) => new Date(new Date(`${date}T12:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
const toMin = (hhmm) => parseInt(hhmm.slice(0, 2), 10) * 60 + parseInt(hhmm.slice(3, 5), 10);
const flagDue = (now, at) => toMin(now) >= toMin(at) && toMin(now) < toMin(at) + cfg.flagWindowMinutes;

// ---- Per-day state (idempotent pings) ----
const stateFile = (date) => path.join(cfg.stateDir, `${date}.json`);
function loadState(date) {
  try { return JSON.parse(fs.readFileSync(stateFile(date), 'utf-8')); } catch { return { habits: {} }; }
}
function saveState(date, state) {
  fs.mkdirSync(cfg.stateDir, { recursive: true });
  fs.writeFileSync(stateFile(date), JSON.stringify(state, null, 2));
}

// ---- ntfy ----
async function ntfy({ title, body, priority = 'default', tags = '', actions = '' }) {
  if (DRY) { log(`DRY ntfy [${priority}] ${title}: ${body}${actions ? ` [+action]` : ''}`); return; }
  try {
    await fetch(`${cfg.ntfy.server}/${cfg.ntfy.topic}`, {
      method: 'POST', body,
      headers: {
        Title: title, Priority: priority,
        ...(tags ? { Tags: tags } : {}),
        ...(actions ? { Actions: actions } : {}),   // e.g. tap-to-confirm buttons
      },
    });
    log(`ntfy [${priority}] ${title}: ${body}`);
  } catch (e) {
    log(`ntfy failed (non-fatal): ${e.message}`);
  }
}

// ---- Streaks from the JSONL record ----
// Walk back from yesterday: done extends, not_scheduled is transparent, anything
// else (missed / day absent) breaks. Today's detection adds +1 at the call site.
function loadHistory() {
  try {
    return fs.readFileSync(cfg.logFile, 'utf-8').split('\n').filter(Boolean)
      .map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch { return []; }
}
function streakBefore(habit, date, history) {
  const byDate = new Map(history.map(h => [h.date, h.habits]));
  let streak = 0;
  for (let d = addDays(date, -1); ; d = addDays(d, -1)) {
    const status = byDate.get(d)?.[habit]?.status;
    if (status === 'not_scheduled') continue;
    if (status === 'done') { streak++; continue; }
    return streak;
  }
}

// ---- Celebrations: detection-time, low priority — glow, don't buzz ----
async function celebrate(habit, info, date, history, hstate) {
  if (cfg.mode !== 'ladder') return;
  const streak = streakBefore(habit.name, date, history) + 1;
  const milestone = cfg.milestones.includes(streak);
  const streakBit = streak >= 2 ? ` — ${streak} days straight` : '';
  const body = habit.celebrateMessage
    ? habit.celebrateMessage(info, streak)
    : `✓ ${habit.name}${streakBit}`;
  await ntfy({
    title: milestone ? `${streak}-day streak! 🔥` : 'habit ✓',
    body,
    priority: milestone ? 'default' : 'low',
    tags: milestone ? `tada${habit.tag ? `,${habit.tag}` : ''}` : (habit.tag || ''),
  });
  hstate.celebrated = true;
}

// ---- Scorecard: record the truth, celebrate if earned ----
async function scorecard(date, state, history, ctx) {
  const day = { date, habits: {} };
  for (const habit of cfg.habits) {
    const h = state.habits[habit.name] || {};
    day.habits[habit.name] = h.not_applicable
      ? { status: 'not_scheduled' }
      : h.detected
        ? { status: 'done', detected_at: h.detected_at, ...h.info }
        : { status: 'missed', ...h.info };
  }
  const applicable = Object.entries(day.habits).filter(([, h]) => h.status !== 'not_scheduled');
  const done = applicable.filter(([, h]) => h.status === 'done');
  const mark = ([name, h]) => `${h.status === 'done' ? '✓' : '✗'} ${name}`;
  let body = `${done.length}/${applicable.length} — ${applicable.map(mark).join(' · ')}`;
  const streaks = done.map(([name]) => streakBefore(name, date, history) + 1);
  const top = Math.max(0, ...streaks);
  if (top >= 3) body += ` · best streak ${top}d`;
  const perfect = applicable.length > 0 && done.length === applicable.length;

  if (!DRY) {
    fs.mkdirSync(path.dirname(cfg.logFile), { recursive: true });
    fs.appendFileSync(cfg.logFile, JSON.stringify(day) + '\n');
    if (cfg.onScorecard) await cfg.onScorecard(day, ctx);
  } else {
    log(`DRY scorecard: ${JSON.stringify(day)}`);
  }
  await ntfy({
    title: perfect ? 'Perfect day 🏆' : 'habit scorecard',
    body: perfect ? `${body} — all of it, automatically detected` : body,
    priority: perfect ? 'default' : 'low',
    tags: perfect ? 'trophy,tada' : 'bar_chart',
  });
  state.scorecard_done = true;
}

// ---- Main tick ----
async function main() {
  const date = arg('--date') || tzDate();
  const now = arg('--at') || tzTime();
  const dow = dowOf(date);
  const weekend = dow === 'Sat' || dow === 'Sun';
  log(`tick date=${date} now=${now} dry=${DRY} mode=${cfg.mode}`);

  const state = loadState(date);
  state.habits ||= {};
  const history = loadHistory();

  for (const habit of cfg.habits) {
    const hstate = state.habits[habit.name] ||= {};
    const ctx = { date, time: now, dow, weekend, state: hstate, dryRun: DRY };

    // Applicability — schedule-gated habits (training days, weekdays...) sit out.
    if (habit.appliesOn && !habit.appliesOn(ctx)) { hstate.not_applicable = true; continue; }
    hstate.not_applicable = false;

    // Sense, unless already detected or the habit throttles itself (expensive APIs).
    if (!hstate.detected && (!habit.senseWhen || habit.senseWhen(ctx))) {
      try {
        const result = await habit.sense(ctx);
        if (result?.detected) {
          hstate.detected = true;
          hstate.detected_at = now;
          hstate.info = { ...result };
          delete hstate.info.detected;
        } else if (result) {
          hstate.info = { ...result };       // partial progress (e.g. step count so far)
          delete hstate.info.detected;
        }
      } catch (e) {
        log(`${habit.name} sensor failed (non-fatal): ${e.message}`);
      }
    }

    // Celebrate the transition, once.
    if (hstate.detected && !hstate.celebrated) {
      await celebrate(habit, hstate.info || {}, date, history, hstate);
    }

    // Gap flags, inside their recoverable windows, once per checkpoint.
    if (!hstate.detected && habit.flagAt && cfg.mode !== 'scorecard-only') {
      // flagAt may be a time, an array of times, or a (ctx)=> returning either
      // (e.g. an earlier weekend checkpoint) — resolve the function first, then
      // normalize to a list so a dynamic checkpoint set works.
      const resolved = typeof habit.flagAt === 'function' ? habit.flagAt(ctx) : habit.flagAt;
      const checkpoints = Array.isArray(resolved) ? resolved : [resolved];
      for (const cp of checkpoints) {
        const at = typeof cp === 'function' ? cp(ctx) : cp;
        if (!at) continue;
        const key = `flagged_${at.replace(':', '')}`;
        if (hstate[key] || !flagDue(now, at)) continue;
        await ntfy({
          title: 'habit gap', priority: 'default',
          tags: `warning${habit.tag ? `,${habit.tag}` : ''}`,
          body: habit.flagMessage ? habit.flagMessage(hstate.info || {}, ctx) : `${habit.name}: not detected yet today`,
          actions: habit.flagActions ? habit.flagActions(ctx) : '',   // e.g. a "Done ✅" tap-to-confirm button
        });
        hstate[key] = true;
      }
    }
  }

  if (!state.scorecard_done && toMin(now) >= toMin(cfg.scorecardAt)) {
    await scorecard(date, state, history, { dow, weekend, dryRun: DRY });
  }

  if (!DRY) saveState(date, state);
  log('tick done');
}

main().catch(err => {
  console.error(`[sentinel] FATAL: ${err.message}`);
  process.exit(1);
});
