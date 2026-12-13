# Agent Note: Sidebar panel system with plugins, schedules, and market panels

Status: implemented

English | [中文](2026-12-13-sidebar-panel-system.zh.md)

## Problem

The fork sidebar's only standing entries were a plugins settings button and the cordis run badge, while upstream DSH 0.2.x presents a panel nav (plugins, schedules) plus a "More" menu (browse more plugins, create your plugin). A desktop user of this fork could not see mounted plugins in place, create timed prompt tasks, or discover extra plugins — all three are first-class sidebar surfaces upstream, and the ask was the upstream menu structure.

## Decision

**Panels are a ui-sidebar service with two slots, not ported upstream infrastructure.** `ui-sidebar` provides `PanelsService` at apply time: `register({ id, order, label, icon, content, nav })` returns a disposer, and `openPanel`/`closePanel` flip `activePanelId` in a hand-written ~30-line snapshot store consumed through `useSyncExternalStore` — this fork has no upstream store/layout package, and UI alignment, not framework alignment, is the goal. `SidebarRoot` renders nav rows under New Session from the `sidebar.panel` slot (wide rows in the expanded column, 18px icons in the rail) and a "More" menu over the `sidebar.panellist.actions` slot. `PanelsOverlay` reuses the settings-panel overlay pattern (fixed cover, 800px card) and renders the active panel's content.

**The plugins panel replaces the settings footer button.** `ui-settings-plugins` registers the `plugins` panel (order 0): the dynamic-plugin run list (the same `CordisPanel` body the footer badge uses, now `variant: 'panel'`) plus an "open plugin settings" action through `SettingsPanelOpener`. The `plugins-settings` `sidebar.footer.action` entry is removed; the footer keeps only the cordis badge, whose order resets to 0.

**Automation tasks are end-to-end: a host capability plus a client panel.** `packages/host/schedule` is a capability service over `~/.uqmr/schedule.yaml` (fork home-paths, fail loud): tasks `{ id, name, schedule, prompt, enabled, createdAt, nextDueAt?, lastRun? }`, exactly two cadences (`interval` minutes ≥ 5, `daily` HH:MM local), a 30-second node-timer scan, and `fireTask` starting a real headless session programmatically through the apiProxy `sessions.create` + `prompt` seam, stamping `lastRun` with the acceptance outcome and advancing `nextDueAt` only for scheduled fires. The api contract adds six privileged `schedule.*` RPC methods (PRIVILEGED_METHODS, connection fixture, rpc schema); the `ui-schedules` package renders the task panel and creation form against them.

**The More rows live in one new package.** `ui-plugin-market` registers both `panellist.actions` rows and two `nav: false` panels: a curated plugin catalog (copy install command, open GitHub) and a three-step plugin-creation wizard (what a plugin is → copy the `cordis.yml` template → where it installs and how to reload).

## Alternatives considered

- **Porting upstream's store/layout/panel packages.** Rejected: those packages assume infra this fork does not share, and the ask was UI alignment; a minimal local service keeps the dependency surface flat.
- **A full cron library in the scheduler.** Rejected: both cadences are closed-form arithmetic, exhaustively testable without a dependency.
- **Running scheduled tasks in a subprocess.** Rejected: the host session service is in-process; driving `sessions.create` + `prompt` programmatically reuses the real session path with no IPC or serialization boundary.
- **Keeping the footer plugins button beside the panel.** Rejected: two standing entries to one settings section is drift; the panel subsumes it.

## Consequences

Four panels ship — plugins and schedules in the nav, market and create behind More — and the schedule engine lives inside the desktop runtime process: tasks do not fire while the app is closed and missed fires are not replayed, `lastRun` records acceptance rather than completion, and every run consumes the configured API quota. The [settings-panel-opener note](2026-12-12-settings-panel-opener-service.md) loses its footer-entry decision to this panel system; its opener service remains the settings-section seam the plugins panel uses. The [dock placement note](2026-12-13-sidebar-panel-dock-placement.md) later extends `openPanel`/`closePanel` with a second, dock surface; the service structure described here is otherwise unchanged.
