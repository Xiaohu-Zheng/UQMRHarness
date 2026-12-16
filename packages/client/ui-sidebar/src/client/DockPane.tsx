/**
 * The dock column's panel host: renders the active dock-placement panel
 * beside the conversation and drives the column's open state through the
 * layout service — open while a dock panel is active, closed otherwise.
 * The keyed `sidebar.panel.body` seat is an overlay-channel authorization
 * (PanelsOverlay's renderSlot); dock panels render whole trees in their
 * content, so the render share here only ever serves the fallback.
 */

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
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

  const [foldedId, setFoldedId] = useState<string | null>(null)
  const toggle = active?.dockToggle?.()
  const folded = toggle !== undefined && foldedId === active?.id
  const label = folded ? toggle?.expand : toggle?.collapse

  // The width preference changes only on activation or toggle. Dragging
  // stays local to the layout store until the next explicit transition.
  useLayoutEffect(() => {
    if (!folded) setFoldedId(null)
    if (!active) layout.closeDock()
    else if (active.dockToggle) layout.openDock(folded ? 'rail' : 'maximum')
    else layout.openDock()
  }, [active, folded, layout])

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
    <div className={css.pane} data-folded={folded || undefined}>
      <header className={css.header}>
        <h2 className={css.title} hidden={folded}>{active.label()}</h2>
        <button
          type="button"
          className={css.close}
          aria-label={label ?? 'close'}
          title={label}
          aria-expanded={toggle ? !folded : undefined}
          onClick={() => {
            if (toggle) setFoldedId(folded ? null : active.id)
            else panels.closePanel()
          }}
        >
          {toggle ? (
            <svg className={css.toggle} width="18" height="18" viewBox="0 0 20 20" fill="none"
              stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="1.75" y="2.75" width="16.5" height="14.5" rx="3" />
              <path d="M13 3v14" />
              <path className={css.arrow} d="m6.5 7 3 3-3 3" />
            </svg>
          ) : <IconCloseOutline16 size={16} />}
        </button>
      </header>
      <div className={css.body} hidden={folded}>{active.content(render)}</div>
    </div>
  )
}
