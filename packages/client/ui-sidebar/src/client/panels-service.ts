/**
 * Sidebar panel registry and open-state service. The shell renders one fixed
 * nav block of panel rows under New Session; every visible surface — the nav
 * rows, the "More" menu rows, and the overlay body — reads one snapshot from
 * this service, so a registrant contributes a panel (or a More-menu row)
 * through `register` alone and never touches the shell or the DOM.
 *
 * The snapshot follows the observable-store shape React's
 * `useSyncExternalStore` consumes (getSnapshot + subscribe); the object identity
 * changes only on a real mutation, which is what keeps the subscription from
 * looping. Label and icon thunks are resolved at render time, so a locale
 * revision that reaches a re-render re-reads them without a store change.
 * @module @deepseek-ai/dsh-client-ui-sidebar/client
 */

import type { ReactNode } from 'react'
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'

declare module '@deepseek-ai/cordis' {
  interface Context {
    panels: PanelsService
  }
}

/**
 * Render share handed to a panel body: the authorized dispatcher for the
 * panel's body contributions (the keyed `sidebar.panel.body` slot). The shell
 * builds it from its own slot authorization; registrants never touch slots.
 */
export interface PanelBodyRender {
  /**
   * Render the body contributions registered for the open panel id.
   * @param fallback - body rendered when no contribution is registered.
   * @returns the rendered node(s).
   */
  renderBody: (fallback?: ReactNode) => ReactNode
}

/** One sidebar panel: a nav row (nav) and/or an overlay body (content). */
export interface PanelEntry {
  /** Stable open/close address; also the registration replace key. */
  id: string
  /** Nav-block and menu sort key; ties keep registration order. */
  order: number
  /** Display name, resolved per render so a locale swap re-reads it. */
  label: () => string
  /**
   * Nav-row icon. `wide` distinguishes the expanded row (inline glyph) from
   * the collapsed rail (18px spec size); `active` matches the open panel.
   */
  icon: (wide: boolean, active: boolean) => ReactNode
  /**
   * Overlay body, mounted only while this panel is active. Contributions
   * from other packages arrive through `render.renderBody`; the frame itself
   * (intro copy, shortcuts) is the registrant's.
   */
  content: (render: PanelBodyRender) => ReactNode
  /** Whether the panel owns a fixed nav row; false rows open from a More action. */
  nav: boolean
  /**
   * Where the open panel renders: the centered overlay (default) or the
   * frame's right dock column — a persistent tool pane beside the
   * conversation, for panels meant to stay visible while chatting.
   */
  placement?: 'overlay' | 'dock'
  /** Opt into a maximized dock that can fold to a rail without unmounting. */
  dockToggle?: () => { collapse: string; expand: string }
}

/** One "More" menu row: opens a hidden panel or runs a standalone action. */
export interface PanelListAction {
  /** Stable menu-row key. */
  id: string
  /** Menu sort key; ties keep registration order. */
  order: number
  /** Row label, resolved per render so a locale swap re-reads it. */
  label: () => string
  /** Leading icon. */
  icon: () => ReactNode
  /** Row activation; a panel-opening action calls `openPanel` itself. */
  onSelect: () => void
}

/** Immutable read model the shell subscribes to. */
export interface PanelsSnapshot {
  /** Registered panels sorted by order (ties keep registration order). */
  entries: readonly PanelEntry[]
  /** Registered More rows sorted by order. */
  actions: readonly PanelListAction[]
  /** The open overlay panel id, or null when no overlay panel is open. */
  activePanelId: string | null
  /** The open dock panel id, or null when no dock panel is open. */
  activeDockId: string | null
}

/**
 * Cross-plugin panel collaboration channel. Registrants call `register` /
 * `registerAction` inside their apply effect; the sidebar shell consumes the
 * snapshot. Never a value import between packages (client bundle purity gate).
 */
export class PanelsService extends Service {
  private entries: PanelEntry[] = []
  private actions: PanelListAction[] = []
  private activeId: string | null = null
  private activeDockId: string | null = null
  private readonly listeners = new Set<() => void>()
  private snapshot: PanelsSnapshot = { entries: [], actions: [], activePanelId: null, activeDockId: null }

  /**
   * @param ctx - the providing plugin's context.
   */
  constructor(ctx: Context) {
    super(ctx, 'panels')
  }

  /**
   * Add one panel, replacing any prior registration with the same id (the
   * dispose/re-register lifecycle of a re-applied plugin lands here).
   * @param entry - the panel description.
   * @returns the disposer removing this panel (and closing it if open).
   */
  register(entry: PanelEntry): () => void {
    this.entries = this.entries.filter(candidate => candidate.id !== entry.id)
    this.entries.push(entry)
    this.rebuild()
    return () => {
      this.entries = this.entries.filter(candidate => candidate !== entry)
      if (this.activeId === entry.id) this.activeId = null
      if (this.activeDockId === entry.id) this.activeDockId = null
      this.rebuild()
    }
  }

  /**
   * Add one More-menu row, replacing any prior registration with the same id.
   * @param action - the row description.
   * @returns the disposer removing this row.
   */
  registerAction(action: PanelListAction): () => void {
    this.actions = this.actions.filter(candidate => candidate.id !== action.id)
    this.actions.push(action)
    this.rebuild()
    return () => {
      this.actions = this.actions.filter(candidate => candidate !== action)
      this.rebuild()
    }
  }

  /**
   * Open one panel in its placement's surface (overlay or dock column); a
   * second click on its nav row closes it. The surfaces are mutually
   * exclusive: opening one closes the other.
   * @param id - the registered panel id.
   */
  openPanel(id: string): void {
    const dock = this.entries.find(candidate => candidate.id === id)?.placement === 'dock'
    if (dock ? this.activeDockId === id : this.activeId === id) return
    if (dock) {
      this.activeDockId = id
      this.activeId = null
    } else {
      this.activeId = id
      this.activeDockId = null
    }
    this.rebuild()
  }

  /** Close the open panel (either surface), keeping every registration. */
  closePanel(): void {
    if (this.activeId === null && this.activeDockId === null) return
    this.activeId = null
    this.activeDockId = null
    this.rebuild()
  }

  /**
   * The immutable read model; identity changes only on a mutation. Bound
   * (field syntax) so it can pass to `useSyncExternalStore` as a bare
   * reference without losing `this`.
   */
  getSnapshot: () => PanelsSnapshot = () => this.snapshot

  /**
   * Subscribe to snapshot changes; bound for the same reason.
   * @param listener - called after each rebuild.
   * @returns the disposer removing the listener.
   */
  subscribe: (listener: () => void) => () => void = (listener) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Rebuild the sorted snapshot and notify every listener. */
  private rebuild(): void {
    this.snapshot = {
      entries: [...this.entries].sort((left, right) => left.order - right.order),
      actions: [...this.actions].sort((left, right) => left.order - right.order),
      activePanelId: this.activeId,
      activeDockId: this.activeDockId,
    }
    for (const listener of this.listeners) listener()
  }
}
