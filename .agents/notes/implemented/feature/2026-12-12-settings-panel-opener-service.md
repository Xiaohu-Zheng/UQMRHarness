# Agent Note: Settings-panel opener service and the standing sidebar plugin entry

Status: implemented

English | [中文](2026-12-12-settings-panel-opener-service.zh.md)

## Problem

The settings panel's open-section state was component-local to `SettingsRoot`, so a client plugin owning a surface elsewhere — a sidebar footer button, for example — had no way to open the panel directly on its own section; the Plugins section was reachable only by opening Settings and scanning the nav list. The one existing sidebar-foot entry, the `ui-cordis` plugin-run badge, renders nothing while no dynamic plugins are mounted, which is the normal case for a desktop deployment, so the sidebar had no standing plugin entry at all.

## Decision

**Opening the panel is a cordis service, not shared state.** `ui-settings-general` provides `SettingsPanelOpener` at apply time under the service name `settingsPanel`. `SettingsRoot` binds its local `openSection` to the service on mount and releases the binding on unmount; a consumer declares `inject: ['settingsPanel']` and calls `open(sectionId)`. `open` before any bind and after dispose is a no-op, so consumer ordering relative to the shell never matters. The shape follows the settingsScope binder precedent.

**The opener rides InjectFace verbatim, not the hooks compartment.** `HooksSources` requires every member to be a `HostObservable`; a service instance mixed into `hooks` fails the `InjectFace` conditional and every hook prop — sections, onboarding steps — stops expanding. `SettingsRootInjected` therefore carries `panelOpener` at its top level, and `shellInjected` returns it beside `hooks`, where non-observable members pass through untouched.

**The plugins standing entry moved into the sidebar panel nav.** The `sidebar.footer.action` entry (`plugins-settings`, order 0) registered here was removed when [the sidebar panel system](2026-12-13-sidebar-panel-system.md) landed — the plugins panel is the standing entry now, and it still opens this section through `SettingsPanelOpener`. The footer keeps the `ui-cordis` badge, whose order resets to 0.

**No entry for surfaces this fork cannot serve.** Written when this fork had no workflow, automation, or marketplace packages; automation and marketplace now exist as panels ([the sidebar panel system](2026-12-13-sidebar-panel-system.md)), and the rule continues to hold only for capabilities the fork genuinely lacks.

## Alternatives considered

- **A slot-framework event to open the panel.** Rejected: `openSection` is shell-local UI state with no owner outside the panel, and an event channel would let every plugin drive shell UI with no lifecycle behind it.
- **A hash deep link (`#settings/plugins`).** Rejected: the desktop shell has no router and owns no hash semantics; inventing them for one call site is the speculative option.
- **Un-nulling the `ui-cordis` badge as the standing entry.** Rejected: an empty badge is the badge's correct empty state — it manages mounted dynamic plugins, not plugin configuration.
- **A hardcoded button in `SidebarRoot`.** Rejected: the sidebar is a generic shell plugin and must not know that a `plugins` settings section exists; cross-plugin reach goes through a service.

## Consequences

Another plugin adds a standing entry with one registration in its own package; vertical stacking, spacing, and order come from the shell container and the slot's `order`. Automation and marketplace entries went the panel-nav route ([the sidebar panel system](2026-12-13-sidebar-panel-system.md)); a future one-action surface — open settings section X and nothing else — is this slot's remaining shape.
