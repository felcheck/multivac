// Shared note-path logic for the Year/Month/Week/Day vault tree.
// Every path component derives from the day's ISO-week MONDAY, so a week is
// always exactly one folder and never splits across months.
// Single source of truth for vault paths — import it from every tool that
// touches the tree, so the rule lives in exactly one place.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Parse YYYY-MM-DD at UTC noon (matches prepull's `${date}T12:00:00Z` idiom).
const parse = (dateStr) => new Date(`${dateStr}T12:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);

// Monday of the ISO week containing dateStr (UTC Date).
export function isoWeekMonday(dateStr) {
  const d = parse(dateStr);
  const dow = (d.getUTCDay() + 6) % 7;              // Mon=0 … Sun=6
  d.setUTCDate(d.getUTCDate() - dow);
  return d;
}

// ISO week number (1–53).
export function isoWeek(dateStr) {
  const d = parse(dateStr);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow + 3);           // Thursday of this week
  const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const fdow = (firstThu.getUTCDay() + 6) % 7;
  firstThu.setUTCDate(firstThu.getUTCDate() - fdow + 3);
  return 1 + Math.round((d - firstThu) / (7 * 86400000));
}

// ISO week-year (the year owning this ISO week) — used for the week-note name.
export function isoWeekYear(dateStr) {
  const d = parse(dateStr);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow + 3);           // Thursday
  return d.getUTCFullYear();
}

// Monday of ISO week (year, week) — for placing a week note from its name.
export function mondayOfIsoWeek(year, week) {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dow = (jan4.getUTCDay() + 6) % 7;
  const mon = new Date(jan4);
  mon.setUTCDate(jan4.getUTCDate() - dow + (week - 1) * 7);
  return mon;
}

// log/YYYY/MM-Mon/W## — folder from the week's Monday (weeks stay whole).
export function noteDir(dateStr) {
  const mon = isoWeekMonday(dateStr);
  const y = mon.getUTCFullYear();
  const m = String(mon.getUTCMonth() + 1).padStart(2, '0');
  const w = String(isoWeek(dateStr)).padStart(2, '0');
  return `log/${y}/${m}-${MONTHS[mon.getUTCMonth()]}/W${w}`;
}

// log/YYYY/MM-Mon/W##/YYYY-MM-DD.md
export function dailyPath(dateStr) {
  return `${noteDir(dateStr)}/${dateStr}.md`;
}

// Week-note basename, e.g. 2026-W24 (ISO week-year + zero-padded week).
export function weekNoteName(dateStr) {
  return `${isoWeekYear(dateStr)}-W${String(isoWeek(dateStr)).padStart(2, '0')}`;
}

// log/YYYY/MM-Mon/W##/YYYY-Www.md
export function weekNotePath(dateStr) {
  return `${noteDir(dateStr)}/${weekNoteName(dateStr)}.md`;
}

// Destination dir for a week note named YYYY-Www (placed via its Monday).
export function weekDirFromName(year, week) {
  return noteDir(iso(mondayOfIsoWeek(year, week)));
}
