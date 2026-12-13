# dsh-client-ui-schedules

English | [中文](README.zh.md)

The **Schedules** sidebar panel: the browser surface over the Host's scheduled automation. Each task pairs a prompt with a cadence — every N minutes, or daily at a local `HH:MM` — and the Host submits that prompt to a fresh session each time the cadence comes due. The panel lists every persisted task, starts, stops, and deletes them, fires one immediately, and creates new ones.

## What the panel shows

One card per task: the name, an enabled/disabled badge, the composed cadence line, and the last run's start time. A run the gateway refused shows the gateway's one-line summary under the card, so the failure is visible where the task lives. Disabled tasks keep their card but hide the next-run line; the Host recomputes the due time on create, enable, edit, and after every trigger, so what the panel shows is always the Host's own answer.

## Creating a task

The create form mirrors the two cadence models the wire contract serves and validates against their bounds before submitting: an interval of at least 5 minutes, or a local time in 24-hour `HH:MM`. Because every run starts a real session, the form says so where the user commits — each run consumes API quota.

## Where the state lives

The panel keeps no state between renders: every mutation re-reads the list from the Host. Persistence, scheduling, and firing all live in the Host's schedule capability; the browser half stores nothing durable, so closing the panel can never strand a schedule.

## Model Experience

None, as this surface writes schedule rows over the Host's `schedule.*` RPC surface; the prompt each task carries is submitted by the Host's trigger path, which opens its own session.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- **Runs while the app is closed never replay** — the scheduler lives in the desktop runtime process, so a due time that passes while the app is shut down is recomputed from the next launch instead of being fired late.
- **Two cadence models only** — the wire contract serves `interval` and `daily`; there is no cron grammar, so the form and the Host agree by construction. A richer cadence is a contract change, not a form change.
- **Last run records acceptance, not completion** — a run's entry marks whether the gateway accepted the prompt submission; the model may still be working. The run's output lives in the named session's history.
