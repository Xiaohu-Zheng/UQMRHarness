/**
 * Settings-panel open-request service. The modal shell keeps its open state
 * component-local (SettingsRoot), so an entry outside the shell — the sidebar
 * footer Plugins action today — requests an open through this cordis service
 * instead of reaching into the shell or a shared import. The shell binds its
 * openSection callback while mounted; an open request with no bound shell is
 * a no-op, which covers the rail states where the wide shell has not mounted.
 */

import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'

declare module '@deepseek-ai/cordis' {
  interface Context {
    settingsPanel: SettingsPanelOpener
  }
}

/**
 * The settings surface's cross-plugin open channel. Cross-plugin
 * collaboration goes through this service, never a value import (client
 * bundle purity gate).
 */
export class SettingsPanelOpener extends Service {
  /** The mounted shell's open callback; bound only while SettingsRoot is mounted. */
  private opener: ((sectionId: string) => void) | undefined

  /**
   * @param ctx - the providing plugin's context.
   */
  constructor(ctx: Context) {
    super(ctx, 'settingsPanel')
  }

  /**
   * Bind the shell's open callback. SettingsRoot owns the binding lifetime:
   * it re-binds per mount and runs the disposer on unmount, so a disposed
   * shell never receives a request meant for a replacement.
   * @param opener - opens the panel with the requested section active.
   * @returns the disposer releasing this binding.
   */
  bind(opener: (sectionId: string) => void): () => void {
    this.opener = opener
    return () => {
      if (this.opener === opener) this.opener = undefined
    }
  }

  /**
   * Open the settings panel with one section active; a no-op while no shell
   * is mounted.
   * @param sectionId - the settings.section registration id to activate.
   */
  open(sectionId: string): void {
    this.opener?.(sectionId)
  }
}
