/**
 * Sidebar shell: column geometry only. Collapse is a slide plus crossfade:
 * content freezes at its expanded width (inline style) and fades out in place
 * while the sliding column (AppFrame grid tracks) clips it — nothing reflows
 * mid-slide. At settle the wide-only content unmounts and the four upper
 * controls enter the 56px rail from the same horizontal offset (one icon each,
 * same top-down order) on one fade that ends with the slide. The bottom-pinned
 * settings control only fades. The workspace/session browsing region between
 * the New Session button and the foot is the `sidebar.workspaces` registrant's,
 * and the foot holds `sidebar.settings` plus `sidebar.footer.action`; the shell
 * hands them the wide flag (plus an expand request callback for the browser).
 *
 * The column also owns whether the scroll regions nested in it draw a
 * scrollbar at all: the shell tracks the pointer and rebinds ui-theme's
 * scrollbar indirection away while it is elsewhere, so a list the user is not
 * pointing at carries no bar.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import clsx from 'clsx'
import {
  BrandWordmark, DolphinLogo,
  IconEllipsisOutline16,
  IconNewChatOutline16, IconPanelLeftOutline16,
  Menu,
  Tooltip,
  type MenuItem,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PanelEntry, PanelsSnapshot } from './panels-service.ts'
import type { SidebarRootComponentProps } from './contract/slots.ts'
import { PanelsOverlay } from './panels-overlay.tsx'
import css from './SidebarRoot.module.css'

/** Wide-content unmount delay; matches the 150ms wide-content fade-out. */
const COLLAPSE_SETTLE_MS = 150

/**
 * How long the column's scrollbars stay drawn after the pointer leaves it.
 * The bar is a pointer affordance here, and hiding it on the leave event
 * itself makes it blink out while the pointer is only crossing the column's
 * edge — on the way to the conversation, or around a portalled menu.
 */
const SCROLLBAR_LINGER_MS = 2000

/**
 * Render the sidebar column shell.
 * @param props - composed slot props (runtime share + injected callbacks, contract/slots.ts).
 * @returns the sidebar element tree.
 */
export function SidebarRoot({
  collapsed,
  width,
  startSession,
  toggleSidebar,
  panels,
  t,
  renderSlot,
}: SidebarRootComponentProps) {
  // Wide content stays mounted while the collapse animates (fading via
  // .collapsed .wide), unmounts at settle, and remounts right away on expand.
  const [settled, setSettled] = useState(collapsed)
  useEffect(() => {
    if (!collapsed) { setSettled(false); return }
    const timer = window.setTimeout(() => { setSettled(true) }, COLLAPSE_SETTLE_MS)
    return () => { window.clearTimeout(timer) }
  }, [collapsed])
  const wide = !collapsed || !settled

  // Freeze the content at its expanded width while it fades out (collapsed
  // && wide): the sliding column then clips it instead of reflowing it. The
  // rail layout (.collapsed styles) only applies once the fade settles.
  const lastWideWidth = useRef(width)
  if (!collapsed) lastWideWidth.current = width

  // Rail-in only crossfades a live collapse: a refresh straight into the
  // collapsed state renders the rail statically (no delay-hidden icons).
  const everWide = useRef(!collapsed)
  if (!collapsed) everWide.current = true

  // Scrollbars in the column follow the pointer (.quietBars rebinds them
  // away): drawn while it is inside, and for SCROLLBAR_LINGER_MS after it
  // leaves. A pointer that returns within that window cancels the pending
  // hide rather than restarting from a hidden bar.
  const column = useRef<HTMLDivElement>(null)
  const [pointerInside, setPointerInside] = useState(false)
  const lingerTimer = useRef<number | undefined>(undefined)
  const armLinger = (): void => {
    if (lingerTimer.current !== undefined) return
    lingerTimer.current = window.setTimeout(() => {
      lingerTimer.current = undefined
      setPointerInside(false)
    }, SCROLLBAR_LINGER_MS)
  }
  const cancelLinger = (): void => {
    window.clearTimeout(lingerTimer.current)
    lingerTimer.current = undefined
  }
  // Leaving is decided by the column's BOX, not by DOM containment, and only
  // while the bars are drawn. ui-settings renders its full-viewport panel as a
  // fixed-position DESCENDANT of this column, so a pointer moved onto that
  // panel — or onto the conversation once it closes — fires no `pointerleave`
  // here, and the bars would stay drawn over a column nobody is pointing at.
  // The element's own leave stays as the one signal geometry cannot give: a
  // pointer that leaves the window emits no further moves.
  useEffect(() => {
    if (!pointerInside) return
    const onMove = (event: PointerEvent): void => {
      const rect = column.current?.getBoundingClientRect()
      /* v8 ignore next -- the listener only exists while the column is mounted and revealed. */
      if (rect === undefined) return
      const inside = event.clientX >= rect.left && event.clientX < rect.right
        && event.clientY >= rect.top && event.clientY < rect.bottom
      if (inside) cancelLinger()
      else armLinger()
    }
    document.addEventListener('pointermove', onMove)
    return () => {
      document.removeEventListener('pointermove', onMove)
      cancelLinger()
    }
  }, [pointerInside])

  return (
    <div
      ref={column}
      className={clsx(
        css.root, !wide && css.collapsed, !wide && everWide.current && css.railIn,
        collapsed && wide && css.fading, !pointerInside && css.quietBars,
      )}
      style={wide ? { width: collapsed ? lastWideWidth.current : width } : undefined}
      onPointerEnter={() => {
        cancelLinger()
        setPointerInside(true)
      }}
      onPointerLeave={() => { armLinger() }}
    >
      <div className={css.logoRow}>
        {/* Expanded, the wordmark doubles as a New Session shortcut; the
            collapsed rail's logo is the expand toggle below instead. */}
        {wide && (
          <button
            type="button"
            className={clsx(css.brand, css.wide)}
            aria-label={t('session.new.label')}
            onClick={() => { startSession() }}
          >
            {/* 32 doubles the shipped default so the wordmark holds the
                logo row like a product header rather than an inline icon. */}
            <BrandWordmark size={32} />
          </button>
        )}
        {/* Rail resting state is the dolphin mark; hovering swaps in the panel
            icon (the expand affordance). */}
        <Tooltip label={collapsed ? t('toggle.open') : t('toggle.collapse')} delayMs={500}>
          <button
            type="button"
            className={clsx(css.iconButton, css.toggle)}
            aria-label={collapsed ? t('toggle.open') : t('toggle.collapse')}
            onClick={() => { toggleSidebar() }}
          >
            {!wide && <DolphinLogo className={css.railFish} size={24} />}
            {/* Rail icons render at 18 (figma rail spec); expanded keeps the glyph-native sizes. */}
            <IconPanelLeftOutline16 className={css.panelIcon} size={wide ? 16 : 18} />
          </button>
        </Tooltip>
      </div>

      {/* Expanded, the button carries its own label — tooltip only on the rail. */}
      <Tooltip label={t('session.new.label')} delayMs={500} disabled={wide}>
        <button
          type="button"
          className={css.newSession}
          aria-label={t('session.new.label')}
          onClick={() => { startSession() }}
        >
          <IconNewChatOutline16 size={wide ? 14 : 18} />
          {wide && <span className={clsx(css.newSessionLabel, css.wide)}>{t('session.new')}</span>}
        </button>
      </Tooltip>

      {/* Panel nav: one fixed row per nav panel, then the More menu over the
          registered action rows; the overlay body reads the same snapshot. */}
      <PanelNav panels={panels} wide={wide} t={t} />

      {/* The browsing region fills the column between the controls and the
          foot in both states; its rail icon column rides the same slot. */}
      <div className={css.regionArea}>
        {renderSlot('sidebar.workspaces', {
          wide,
          expandSidebar: () => { if (collapsed) toggleSidebar() },
        })}
      </div>

      {/* Footer actions stack above Settings in both sidebar widths. */}
      <div className={css.footArea}>
        <div className={css.footerActions}>
          {renderSlot('sidebar.footer.action', { wide })}
        </div>
        <div className={css.settingsArea}>
          {renderSlot('sidebar.settings', { wide })}
        </div>
      </div>

      {/* The panel overlay is a fixed-position descendant of the column (the
          same placement the settings panel uses), so it survives the rail
          unmount rules and covers the whole viewport. The shell's own slot
          authorization is what lets panel bodies render their contributions. */}
      <PanelsOverlay panels={panels} renderSlot={renderSlot} />
    </div>
  )
}

/** A registered panel row: fixed nav block entry, active-highlighted. */
function PanelRow({ entry, snapshot, panels, wide }: {
  entry: PanelEntry
  snapshot: PanelsSnapshot
  panels: SidebarRootComponentProps['panels']
  wide: boolean
}) {
  // Active across both surfaces: the overlay and the dock column share the
  // open/close toggle, so a dock panel's row highlights while it is open.
  const active = snapshot.activePanelId === entry.id || snapshot.activeDockId === entry.id
  return (
    <Tooltip label={entry.label()} delayMs={500} disabled={wide}>
      <button
        type="button"
        className={clsx(css.panelRow, active && css.panelRowActive)}
        aria-label={entry.label()}
        aria-current={active || undefined}
        onClick={() => {
          if (active) panels.closePanel()
          else panels.openPanel(entry.id)
        }}
      >
        {entry.icon(wide, active)}
        {wide && <span className={css.panelRowLabel}>{entry.label()}</span>}
      </button>
    </Tooltip>
  )
}

/**
 * The panel nav block under New Session: one row per nav panel, then the
 * More menu listing every registered action. The menu portals out of the
 * column (the rail clips it) and closes on selection.
 */
function PanelNav({ panels, wide, t }: {
  panels: SidebarRootComponentProps['panels']
  wide: boolean
  t: SidebarRootComponentProps['t']
}) {
  const snapshot = useSyncExternalStore(panels.subscribe, panels.getSnapshot)
  const navEntries = snapshot.entries.filter(entry => entry.nav)
  const [menuOpen, setMenuOpen] = useState(false)

  const items: MenuItem[] = snapshot.actions.map(action => ({
    id: action.id,
    label: action.label(),
    icon: action.icon(),
  }))

  return (
    <nav className={css.panelNav} aria-label={t('panel.more')}>
      {navEntries.map(entry => (
        <PanelRow key={entry.id} entry={entry} snapshot={snapshot} panels={panels} wide={wide} />
      ))}
      {items.length > 0 && (
        <Menu
          open={menuOpen}
          portal
          side="bottom"
          align="start"
          anchor={
            <Tooltip label={t('panel.more')} delayMs={500} disabled={wide}>
              <button
                type="button"
                className={css.panelRow}
                aria-label={t('panel.more')}
                onClick={() => { setMenuOpen(true) }}
              >
                <IconEllipsisOutline16 size={wide ? 16 : 18} />
                {wide && <span className={css.panelRowLabel}>{t('panel.more')}</span>}
              </button>
            </Tooltip>
          }
          items={items}
          onSelect={(id) => {
            setMenuOpen(false)
            snapshot.actions.find(action => action.id === id)?.onSelect()
          }}
          onClose={() => { setMenuOpen(false) }}
        />
      )}
    </nav>
  )
}
