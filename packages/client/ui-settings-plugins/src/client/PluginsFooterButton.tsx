/** Sidebar-foot entry that opens the settings panel on the Plugins section. */

import { IconPersonalizationOutline16 } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
// Type-only: pulls ui-sidebar's SlotMap merge (the 'sidebar.footer.action'
// entry) into every program that sees these props.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import css from './PluginsFooterButton.module.css'

/** Full component props composed by the sidebar footer-action slot. */
export type PluginsFooterButtonProps =
  PropsRuntime<'sidebar.footer.action'> & InjectFace<PluginsFooterButtonFace> & PropsLocale<'settings.plugins'>

/** Registrant-private injected share (assembled in apply). */
export interface PluginsFooterButtonFace {
  /** Request opening the settings panel with one section active. */
  onOpen: (sectionId: string) => void
}

/**
 * Render the footer action: a full-width labeled row when wide, a rail icon
 * control otherwise. The icon matches the Plugins section's nav glyph, so the
 * entry and its destination read as one surface.
 * @param props - slot runtime share, the injected open request, and the locale seat.
 * @returns the footer button element tree.
 */
export function PluginsFooterButton({ wide, onOpen, t }: PluginsFooterButtonProps) {
  return (
    <div className={wide ? css.layer : `${css.layer} ${css.rail}`}>
      <button
        type="button"
        className={css.button}
        aria-label={t('footerPluginsAria')}
        onClick={() => { onOpen('plugins') }}
      >
        <IconPersonalizationOutline16 size={wide ? 16 : 18} />
        {wide && <span className={css.label}>{t('footerPlugins')}</span>}
      </button>
    </div>
  )
}
