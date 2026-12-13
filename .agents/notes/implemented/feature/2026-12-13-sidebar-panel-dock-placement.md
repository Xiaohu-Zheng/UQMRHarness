# Agent Note: Sidebar panel dock placement: panels beside the conversation

Status: implemented

English | [中文](2026-12-13-sidebar-panel-dock-placement.zh.md)

## Problem

The [sidebar panel system note](2026-12-13-sidebar-panel-system.md) delivered panels through a centered overlay (fixed cover, 800px card). A user working inside a panel — the paper-watch plugin's scanned-paper list is the concrete case — could not talk to the agent at the same time, because the overlay modal blocks the conversation. Panels whose job is to sit next to the chat need a different placement.

## Decision

**Panels get an explicit placement, and the frame gets a fourth column.** `PanelEntry` gains `placement?: 'overlay' | 'dock'` (default `overlay`, so existing registrants are unchanged) and the snapshot gains `activeDockId` beside `activePanelId`; `openPanel` routes by placement and the two surfaces are mutually exclusive — opening one closes the other, and `closePanel` clears both. `ui-layout` widens its grid from three to four tracks (`sidebar | center | details | dock`): the dock column is a persistent right-hand pane with its own drag handle, and `computeColumns` resolves the four widths through a concession chain — everything at preferred, then shrink details, then close details and shrink dock, then close dock and let center absorb any deficit (dock 320/520/440 min/max/default). Each step hands the actual remaining space to center rather than a pinned minimum.

**The dock pane drives the column's geometry from content.** `ui-sidebar` registers a `dock` seat whose `DockPane` reads `activeDockId` and syncs the layout service in effects: active → `openDock()`, none → `closeDock()`, with an unmount teardown release so a plugin dispose cannot leave the column hanging. Switching between dock panels keeps the column claimed (`openDock` is a no-op while open). Escape mirrors the overlay's dismiss affordance. The dock column renders only while a dock panel is active, so there is no persisted layout state to leak across reloads.

**The authorized render-body channel stays overlay-only.** The keyed `sidebar.panel.body` slot's authorized `renderSlot` face is owned by `SidebarRoot` and passed to `PanelsOverlay`; a dock seat component cannot obtain it. Dock panels therefore render their content tree directly, and `DockPane`'s `PanelBodyRender` is a fallback-only implementation.

## Alternatives considered

- **Reuse the details column.** It is occupied by ui-conversation's `DetailsPanel`, and that seat is session-scoped — a register replaces the whole session-details panel, not a second occupant beside it. Rejected.
- **A fixed right-anchored pane over the grid.** At the default 1280px window a 440px pane would cover the right third of the message column — the same conversation-blocking problem in different clothes. Rejected.
- **Grant the dock seat the `sidebar.panel.body` authorization.** The authorized face lives with `SidebarRoot` and is not reachable from the dock seat; threading it through would couple the two slots for no gain. Rejected — dock panels render whole content trees.

## Consequences

Plugin authors opt into the dock form with `placement: 'dock'` (the paper-watch panel ships so); overlay panels behave exactly as before. The [panel system note](2026-12-13-sidebar-panel-system.md) keeps its service structure, schedule capability, and market packages, but its description of `openPanel`/`closePanel` as a single `activePanelId` flip is extended by this note's two-surface contract; that note is retained with this cross-link rather than archived.
