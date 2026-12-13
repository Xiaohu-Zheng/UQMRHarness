/**
 * The sidebar panel overlay: one fixed full-viewport layer over the app with
 * a centered card hosting the active overlay-placement panel's body. Dock
 * placement panels render in the frame's dock column instead (DockPane). The
 * placement mirrors the settings panel (a fixed-position descendant of the
 * sidebar column) so the shell keeps one mount point; Escape, the mask, and
 * the header button close.
 */

import { useEffect, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { IconCloseOutline16 } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SidebarRootComponentProps } from './contract/slots.ts'
import type { PanelBodyRender, PanelsService } from './panels-service.ts'
import css from './PanelsOverlay.module.css'

/**
 * Render the active panel, or nothing. The overlay hands each panel body the
 * render share built from the shell's own slot authorization, so registrant
 * frames stay slot-agnostic.
 * @param props - the panel registry (snapshot + close) and the shell's renderSlot face.
 * @returns the overlay element tree, or null while no panel is open.
 */
export function PanelsOverlay({ panels, renderSlot }: {
  panels: PanelsService
  renderSlot: SidebarRootComponentProps['renderSlot']
}) {
  const snapshot = useSyncExternalStore(panels.subscribe, panels.getSnapshot)
  // Dock placement panels render in the frame's dock column (DockPane), not here.
  const active = snapshot.entries.find(entry =>
    entry.id === snapshot.activePanelId && entry.placement !== 'dock')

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
    renderBody: (fallback?: ReactNode): ReactNode => renderSlot('sidebar.panel.body', { wide: true }, {
      entryKey: active.id,
      fallback,
    }),
  }
  return (
    <div className={css.overlay}>
      <div className={css.mask} onClick={() => { panels.closePanel() }} />
      <div className={css.panel}>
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
    </div>
  )
}
