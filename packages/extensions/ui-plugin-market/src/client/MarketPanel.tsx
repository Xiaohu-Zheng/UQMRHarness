/** The curated plugin catalog panel body: one card per entry, copy + open. */

import { useState } from 'react'
import { writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives'
import { CATALOG } from './catalog.ts'
import type { PluginMarketKey } from './locales.ts'
import css from './MarketPanel.module.css'

/** Registrant-private share assembled in apply. */
export interface MarketPanelProps {
  /** Open one entry's page (the host decides how external pages open). */
  onOpen: (url: string) => void
  /** The namespace-bound translate function. */
  t: (key: PluginMarketKey) => string
}

/**
 * Render the catalog: an orientation line, then one card per curated entry
 * with its page action and, when composable, its patch snippet to copy.
 * @param props - the open request and the locale seat.
 * @returns the panel element tree.
 */
export function MarketPanel({ onOpen, t }: MarketPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const copyPatch = async (entryId: string, patch: string): Promise<void> => {
    const accepted = await writeClipboard(patch)
    setCopiedId(accepted ? entryId : null)
  }

  return (
    <div className={css.panel} data-plugin-market-panel>
      <p className={css.intro}>{t('market.intro')}</p>
      <ul className={css.entries}>
        {CATALOG.map((entry) => {
          const { patch } = entry
          return (
            <li key={entry.id} className={css.entry} data-catalog-entry={entry.id}>
              <span className={css.name}>{entry.name}</span>
              <p className={css.description}>{t(entry.descriptionKey)}</p>
              <div className={css.actions}>
                <button
                  type="button"
                  className={css.button}
                  aria-label={`${t('market.visitAria')}: ${entry.name}`}
                  onClick={() => { onOpen(entry.url) }}
                >
                  {t('market.visit')}
                </button>
                {patch !== undefined && (
                  <button
                    type="button"
                    className={css.button}
                    onClick={() => { void copyPatch(entry.id, patch) }}
                  >
                    {copiedId === entry.id ? t('market.copied') : t('market.copyPatch')}
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
