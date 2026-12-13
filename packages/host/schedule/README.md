# @deepseek-ai/dsh-host-schedule

English | [中文](README.zh.md)

Scheduled automation for the harness host: user-authored tasks fired on an every-N-minutes or daily-HH:MM cadence into fresh headless sessions through the API gateway.

- Two firing models only — `interval` (minutes ≥ 5) and `daily` (local `HH:MM`). No cron grammar, so the client form and the host scheduler agree by construction.
- Tasks persist to `~/.uqmr/schedule.yaml` (override with the `path` config). Loading a corrupt document fails the mount loudly; a failed save is logged, never thrown into the RPC path.
- A 30-second unref'd scan fires every due task through the gateway: `session.create` + `session.prompt` (queue mode). The model keeps running after acceptance; `lastRun` records trigger acceptance, not completion.
- Missed fires never replay: on load, an overdue due time re-arms from now. The gateway is resolved at trigger time, so this row composes beside or after the API gateway.

The `schedule.*` RPC surface (list/create/update/remove/setEnabled/runNow) is served by the gateway's schedule domain against the `ScheduleCapability` face declared on `@deepseek-ai/dsh-host-apiproxy`; the dependency arrow stays one-way (this package → the gateway contract).

## Model Experience

Indirectly, through the sessions it triggers: each firing submits the task's prompt as an ordinary user message into a fresh headless session, and that composed session owns every model-visible effect of the prompt.

#### KV Cache effect

None from this package; it never assembles a provider request — each triggered session carries its own context, outside this package's accounting.

## Known Limitations and Deferred Work

- **Runs while the app is closed never replay** — the scheduler lives in the desktop runtime process, so a due time that passes while the app is shut down is recomputed from the next launch instead of being fired late.
- **Two firing models only** — the capability serves `interval` and `daily`; there is no cron grammar, so the client form and this scheduler agree by construction. A richer cadence is a contract change, not a scheduler change.
- **Last run records acceptance, not completion** — a run's entry marks whether the gateway accepted the prompt submission; the model may still be working. The run's output lives in the fired session's history.
