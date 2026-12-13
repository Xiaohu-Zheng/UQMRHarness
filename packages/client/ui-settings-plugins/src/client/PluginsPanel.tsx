/** The Plugins sidebar panel body: orientation, run surfaces, settings shortcut. */

import type { ReactNode } from 'react'
import type { PluginsSettingsLocaleKey } from './locales.ts'
import css from './PluginsPanel.module.css'

/** Registrant-private share assembled in apply and handed through the panel registration. */
export interface PluginsPanelProps {
  /**
   * Render the plugin surfaces registered under this panel's body key (the
   * keyed `sidebar.panel.body` slot); the argument is the no-contribution body.
   */
  renderBody: (fallback: ReactNode) => ReactNode
  /** Request opening the settings panel with the Plugins section active. */
  onOpenSettings: () => void
  /** The section's namespace-bound translate function. */
  t: (key: PluginsSettingsLocaleKey) => string
}

/**
 * Render the Plugins panel frame: a one-line orientation, the body area the
 * panel-body slot fills (with the empty copy when nothing is registered),
 * and the settings shortcut.
 * @param props - the body dispatcher, the open request, and the locale seat.
 * @returns the panel element tree.
 */
export function PluginsPanel({ renderBody, onOpenSettings, t }: PluginsPanelProps) {
  return (
    <div className={css.panel} data-plugins-panel>
      <p className={css.intro}>{t('panelIntro')}</p>
      <div className={css.body}>
        {renderBody(<p className={css.empty}>{t('panelEmpty')}</p>)}
      </div>
      <div className={css.actions}>
        <button
          type="button"
          className={css.settings}
          onClick={() => { onOpenSettings() }}
        >
          {t('openSettings')}
        </button>
      </div>
    </div>
  )
}
