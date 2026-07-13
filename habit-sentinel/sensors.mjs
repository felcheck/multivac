// Built-in sensor factories for habit-sentinel.
//
// A sensor is just: async (ctx) => { detected: boolean, ...info } — anything that
// can answer "did the behavior leave data today?" These three cover most cases;
// writing your own is a five-line function.
//
// ctx: { date: 'YYYY-MM-DD', time: 'HH:MM', dow: 'Mon', weekend, state, dryRun }

import fs from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';

const exec = promisify(execFile);

// The behavior produces a file (a journal entry, a log, an export).
// pathForDate: (date) => filepath. Detected when the file exists and is non-empty;
// pass `parse` to extract info (and reject bad content by returning null).
//
//   sense: fileSensor(d => `./journal/${d}.md`)
//   sense: fileSensor(d => `./food-log/${d}.json`, {
//     parse: (text) => { const e = JSON.parse(text); return e.length ? { entries: e.length } : null; },
//   })
export function fileSensor(pathForDate, { parse } = {}) {
  return async (ctx) => {
    const file = pathForDate(ctx.date);
    if (!fs.existsSync(file)) return { detected: false };
    const text = fs.readFileSync(file, 'utf-8');
    if (!text.trim()) return { detected: false };
    if (!parse) return { detected: true };
    const info = parse(text, ctx);
    return info ? { detected: true, ...info } : { detected: false };
  };
}

// The behavior is visible to a script you already have (an API fetcher, a scraper).
// The command should print JSON; `judge` decides what it means.
//
//   sense: commandSensor('node', d => ['fetch-scale.mjs', d],
//     (out, ctx) => out.latest?.date === ctx.date ? { detected: true } : { detected: false })
export function commandSensor(cmd, argsForDate, judge) {
  return async (ctx) => {
    const args = typeof argsForDate === 'function' ? argsForDate(ctx.date) : argsForDate;
    const { stdout } = await exec(cmd, args, { maxBuffer: 10 * 1024 * 1024 });
    return judge(JSON.parse(stdout), ctx);
  };
}

// The behavior is counted by your phone (steps, minutes, anything numeric) and an
// automation posts the number to a private ntfy topic a few times a day. The
// sensor polls the topic and takes the day's max. Detected at >= threshold; below
// it, the partial count is still returned so gap flags can say how far you are.
//
// Phone side (iOS Shortcuts): Find Health Samples (Steps, today, group by Day) →
// Get Contents of URL → POST the number to https://ntfy.sh/<your-topic>.
// See docs/ios-steps-bridge.md.
//
//   sense: ntfyNumberSensor({ topic: 'me-steps-CHANGEME', threshold: 8000, timezone: 'America/New_York' })
export function ntfyNumberSensor({ topic, server = 'https://ntfy.sh', threshold, timezone = 'UTC' }) {
  const dateOf = (unixSec) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(unixSec * 1000));
  return async (ctx) => {
    let best = ctx.state?.info?.count || 0;
    const res = await fetch(`${server}/${topic}/json?poll=1&since=20h`);
    for (const line of (await res.text()).split('\n').filter(Boolean)) {
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.event !== 'message' || dateOf(m.time) !== ctx.date) continue;
      // Numbers arrive in shapes like "8,432.000 count" — take the integer part
      // of the first number, never strip a decimal point into extra digits.
      const match = String(m.message).match(/(\d[\d,]*)(?:\.\d+)?/);
      const n = match ? parseInt(match[1].replace(/,/g, ''), 10) : NaN;
      if (!isNaN(n) && n > best) best = n;
    }
    return { detected: best >= threshold, count: best, threshold };
  };
}

// A manual habit with no data trail — you confirm it with a tap. The gap flag
// carries a "Done ✅" button (an ntfy http action) that POSTs to a private confirm
// topic; this sensor polls that topic and detects the tap. The reminder *is* the
// checkbox: no bookkeeping UI, nothing to forget to open. Pair it with the habit's
// `flagActions` so the button ships on the flag (see config.example.mjs).
//
//   sense: ntfyConfirmSensor({ topic: 'me-meds-CHANGEME', timezone: 'America/New_York' })
export function ntfyConfirmSensor({ topic, server = 'https://ntfy.sh', timezone = 'UTC' }) {
  const dateOf = (unixSec) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(unixSec * 1000));
  return async (ctx) => {
    const res = await fetch(`${server}/${topic}/json?poll=1&since=20h`);
    for (const line of (await res.text()).split('\n').filter(Boolean)) {
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.event === 'message' && dateOf(m.time) === ctx.date) return { detected: true };
    }
    return { detected: false };
  };
}
