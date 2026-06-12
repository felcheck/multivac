#!/usr/bin/env node
// morning-prepull — the briefing pattern: pull your data sources before you wake
// up and pre-populate the day's note, so the morning ritual starts with data
// already on the page. Runs as a service (systemd timer / cron) on an always-on
// box; works even when your laptop is off.
//
// This is a skeleton with stub sources — replace SOURCES with your own fetchers
// (a wearable API, a smart scale, a calendar, yesterday's unfinished tasks).
//
// The pattern's load-bearing rules:
//   1. Pull latest notes first (git pull) — build on what's there.
//   2. Sources fail independently: a dead API renders "(unavailable)", the rest
//      still lands. The note always ships.
//   3. Append a section ONLY if its heading is absent — a manual early start or
//      a phone capture never gets clobbered. (Idempotent per-section.)
//   4. Commit only the day's file, push. Every machine and client sees it.
//   5. Send ONE deterministic ntfy heartbeat — "ready" plus source flags, never
//      the data itself. No LLM anywhere in this path.
//
// Usage:
//   node prepull.example.mjs --dry-run     # print the resulting note, no writes
//   node prepull.example.mjs               # today
//   node prepull.example.mjs YYYY-MM-DD    # backfill a specific date

import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { dailyPath } from '../vault/note-paths.mjs';

const TIMEZONE = 'America/New_York';                 // your IANA timezone
const NTFY_TOPIC = process.env.NTFY_TOPIC;           // unguessable topic = auth
const REPO = path.resolve(import.meta.dirname, '..'); // your vault repo root

const exec = promisify(execFile);
const run = async (cmd, args) => (await exec(cmd, args, { cwd: REPO })).stdout;
const log = (msg) => console.log(`[prepull] ${msg}`);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(new Date());

// ---- Sources: name + fetch + render. Replace these with your real ones. ----
// fetch() returns data or throws; render(data) returns a markdown section whose
// first line is its `## Heading`. A source that throws renders its fallback.
const SOURCES = [
  {
    name: 'sleep',
    fetch: async (date) => {
      // e.g. your wearable's API via a fetcher script:
      // return JSON.parse(await run('node', ['./fetch-wearable.mjs', date]));
      throw new Error('stub — wire up your wearable here');
    },
    render: (d) => `## Morning Vitals\n- Sleep: ${d.hours}h (${d.quality}%)\n- Recovery: ${d.recovery}%\n`,
    fallback: () => `## Morning Vitals\n- Sleep: (unavailable)\n`,
  },
  {
    name: 'carry-overs',
    fetch: async (date) => {
      // Yesterday's unchecked Day Plan items — the cheapest, highest-value source.
      const prev = new Date(new Date(`${date}T12:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
      const file = path.join(REPO, dailyPath(prev));
      if (!fs.existsSync(file)) return [];
      const section = fs.readFileSync(file, 'utf-8').split(/^## /m).find(s => s.startsWith('Day Plan')) || '';
      return [...section.matchAll(/^- \[ \] (.+)$/gm)].map(m => m[1].trim());
    },
    render: (items) => items.length
      ? `## Carry-Over Candidates (auto)\n${items.map(t => `- ${t}`).join('\n')}\n`
      : null,
    fallback: () => null,
  },
];

// ---- The pattern itself — you shouldn't need to change much below ----
function loadOrCreateNote(date) {
  const file = path.join(REPO, dailyPath(date));
  if (fs.existsSync(file)) return { file, text: fs.readFileSync(file, 'utf-8') };
  const dow = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
  const template = fs.readFileSync(path.join(REPO, 'vault', 'templates', 'day.md'), 'utf-8');
  return { file, text: template.replace('{{date:dddd}}', `${dow} — ${date}`) };
}

// Append only sections whose heading is absent (rule 3).
function appendMissingSections(text, sections) {
  let out = text.trimEnd() + '\n';
  for (const section of sections) {
    if (!section) continue;
    const heading = section.split('\n')[0].replace(/ \(.*$/, '');
    if (out.split('\n').some(l => l.startsWith(heading))) continue;
    out += `\n${section}`;
  }
  return out;
}

async function main() {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes('--dry-run');
  const date = argv.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a)) || today();

  if (!dryRun) await run('git', ['pull', '--ff-only']).catch(e => log(`pull skipped: ${e.message.split('\n')[0]}`));

  const issues = [];
  const sections = [];
  for (const src of SOURCES) {
    try {
      sections.push(src.render(await src.fetch(date)));
    } catch (e) {
      log(`${src.name} failed: ${e.message.split('\n')[0]}`);
      issues.push(src.name);
      sections.push(src.fallback());
    }
  }

  const { file, text } = loadOrCreateNote(date);
  const out = appendMissingSections(text, sections);
  if (dryRun) { console.log(out); return; }

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, out);
  await run('git', ['add', path.relative(REPO, file)]);
  await run('git', ['commit', '-m', `prepull: ${date}`]).catch(() => log('nothing to commit'));
  await run('git', ['push']).catch(e => log(`push failed: ${e.message.split('\n')[0]}`));

  // One deterministic heartbeat — verdict only, never the data (rule 5).
  if (NTFY_TOPIC) {
    const body = issues.length
      ? `⚠️ ${date} ready — ${issues.join(', ')} unavailable`
      : `✅ ${date} — note ready, start your day`;
    await fetch(`https://ntfy.sh/${NTFY_TOPIC}`, { method: 'POST', body, headers: { Title: 'morning-prepull' } })
      .catch(() => log('notify failed (non-fatal)'));
  }
  log('done');
}

main().catch(err => { console.error(`[prepull] FATAL: ${err.message}`); process.exit(1); });
