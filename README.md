# multivac

Life automation that earns its keep. Modules that progressively take manual work
off your plate — and a philosophy for deciding *what* to automate and *when*.

This is the public, data-free abstraction of a private system that runs my daily
life: morning briefings, habit feedback loops, a markdown vault as a second brain,
and an always-on VPS doing the dull parts. The tools here are generic; your data
never touches this repo and mine isn't in it.

## The ladder: Session → Skill → Script → Service

Workflows progress through tiers. **Don't skip stages.**

| Tier | What it is | Example |
|---|---|---|
| **Session** | Ad-hoc work with an LLM or by hand. Knowledge lives only in context. | "Help me reconcile this statement" |
| **Skill** | A documented procedure. Prose is fine — even a checklist is real leverage. | A markdown file describing the steps |
| **Script** | Fully automated, run on demand. Deterministic, testable. | `node reconcile.mjs statement.ofx` |
| **Service** | Runs on a schedule. A human only shows up when it breaks. | systemd timer + push notification |

The discipline that makes it work: **when you do something twice, capture it as a
skill** — even badly. Friction you notice twice is the backlog. Skills that prove
stable graduate to scripts; scripts that run on a calendar graduate to services.
Skipping stages produces automation you don't trust and can't debug.

## Modules

### [habit-sentinel](habit-sentinel/) — closed-loop habit engine
Remind → detect → flag while recoverable → celebrate → record. Habit tracking
where sensors detect the behavior wherever it leaves data, instead of you
bookkeeping checkboxes. The flagship module and the most immediately adoptable.

### [vault](vault/) — markdown second-brain conventions
The plain-files structure underneath everything: a `log/YYYY/MM-Mon/W##/` tree of
daily and weekly notes, templates, inline-tag streams, and the path logic that
keeps weeks whole. Obsidian-compatible, git-versioned, LLM-greppable.

### [morning-prepull](morning-prepull/) — the briefing pattern
A service-tier skeleton that pulls your data sources before you wake up and
pre-populates the day's note, so your morning ritual starts with data already
on the page. Ships as a pattern with stub sources you replace with your own.

### [notify](notify/) — the notification primitive
One [ntfy](https://ntfy.sh) topic, three rules: deterministic senders only (no
LLM in the notification path), payloads carry verdicts not data, and every
systemd service gets failure-alerting via one template unit.

## Design principles (learned the hard way)

- **Detection over self-report.** If a behavior leaves data somewhere, sense it
  there. Manual tracking measures bookkeeping, not behavior — in my own logs,
  checkbox "completion" ran 5–7% on days where the underlying data proved the
  habit actually happened.
- **Flag while recoverable.** A 5pm "you're 800 steps short — a walk closes it"
  changes the day. A midnight "you failed" is an obituary.
- **Celebrate at the moment of detection.** Positive feedback lands when it's
  immediate. Quiet pings for routine wins, loud ones for milestones.
- **Silence is the reward.** A system that's on track says nothing.
- **Notifications live where the network and determinism live.** A cron'd `curl`
  on a box you control beats an ephemeral agent that might not run.
- **The record must be true.** Adherence stats from sensors are worth analyzing;
  stats from self-ticked boxes are not.

## Status & collaboration

Extracted from a living private system — these modules run my actual days. Issues,
PRs, and forks welcome; the most useful contributions are new **sensors** for
habit-sentinel and new **source adapters** for the prepull pattern.

## License

MIT
