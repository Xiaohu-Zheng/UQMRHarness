/**
 * The dock column's panel host: renders the active dock-placement panel
 * beside the conversation and drives the column's open state through the
 * layout service — open while a dock panel is active, closed otherwise.
 * The keyed `sidebar.panel.body` seat is an overlay-channel authorization
 * (PanelsOverlay's renderSlot); dock panels render whole trees in their
 * content, so the render share here only ever serves the fallback.
 */

import { useEffect, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { IconCloseOutline16 } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ILayout } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { PanelBodyRender, PanelsService } from './panels-service.ts'
import css from './DockPane.module.css'

/**
 * Render the active dock panel, or nothing. The pane hands the panel body the
 * render share's fallback-only face (see module doc).
 * @param props - the panel registry and the layout face driving the column.
 * @returns the pane element tree, or null while no dock panel is active.
 */
export function DockPane({ panels, layout }: {
  panels: PanelsService
  layout: Pick<ILayout, 'openDock' | 'closeDock'>
}) {
  const snapshot = useSyncExternalStore(panels.subscribe, panels.getSnapshot)
  const active = snapshot.entries.find(entry => entry.id === snapshot.activeDockId)

  // Geometry follows content: opening a dock panel claims the column,
  // closing the last one releases it. Switching between dock panels keeps
  // the column claimed (openDock is a no-op while open).
  useEffect(() => {
    if (active !== undefined) layout.openDock()
    else layout.closeDock()
  }, [active, layout])
  // Teardown release: plugin dispose unmounts this component while a dock
  // panel may still be active, leaving the column open otherwise.
  useEffect(() => () => { layout.closeDock() }, [layout])

  // Escape mirrors the overlay's dismiss affordance.
  useEffect(() => {
    if (active === undefined) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') panels.closePanel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown) }
  }, [active, panels])

  if (active === undefined) return null
  const render: PanelBodyRender = {
    renderBody: (fallback?: ReactNode): ReactNode => fallback ?? null,
  }
  return (
    <div className={css.pane}>
      <header className={css.header}>
        <h2 className={css.title}>{active.label()}</h2>
        <button
          type="button"
          className={css.close}
          aria-label="close"
          onClick={() => { panels.closePanel() }}
        >
          <IconCloseOutline16 size={16} />
        </button>
      </header>
      <div className={css.body}>{active.content(render)}</div>
    </div>
  )
}
