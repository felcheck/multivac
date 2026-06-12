# notify — the notification primitive

One [ntfy](https://ntfy.sh) topic, pushed to your phone. Every tool in this repo
notifies through it. Three rules keep it trustworthy:

1. **Deterministic senders only.** Notifications are sent by scripts with plain
   `fetch`/`curl` — never by an LLM agent that might not run, might lack network,
   or might phrase things differently each day. Put notifications where the
   network and the determinism live.
2. **Payloads carry verdicts, not data.** "✅ ready", "✗ steps 6.4k/8k",
   "3/4 today" — never weights, balances, or journal content. The topic transits
   a third-party server; your data stays in your private repo.
3. **Topic name = auth.** Pick something unguessable (`yourname-q3w8r2k9vz`),
   treat it like a password, never commit it — pass it via env var or a
   gitignored config.

Priority levels are the UX: `low` pings appear silently (celebrations — they
glow), `default` pings buzz (gap flags), `high` is reserved for failures.

## Failure alerting for services

[`systemd/ntfy-fail@.service`](systemd/ntfy-fail@.service) is a template unit:
any service gets phone-alerts-on-failure by adding one line to its `[Unit]`:

```ini
OnFailure=ntfy-fail@%N.service
```

Deploy once:

```sh
# put your topic in the template first
cp systemd/ntfy-fail@.service ~/.config/systemd/user/
systemctl --user daemon-reload
```
