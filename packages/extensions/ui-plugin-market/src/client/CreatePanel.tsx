/** The authoring wizard panel body: three steps, each with its copy action. */

import { useState } from 'react'
import { writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PluginMarketKey } from './locales.ts'
import { LAUNCH_COMMAND, MODULE_TEMPLATE, OVERLAY_TEMPLATE } from './templates.ts'
import css from './CreatePanel.module.css'

/** Registrant-private share assembled in apply. */
export interface CreatePanelProps {
  /** The namespace-bound translate function. */
  t: (key: PluginMarketKey) => string
}

interface Step {
  titleKey: PluginMarketKey
  bodyKey: PluginMarketKey
  copyLabelKey: PluginMarketKey
  snippet: string
}

const STEPS: readonly Step[] = [
  { titleKey: 'create.step1.title', bodyKey: 'create.step1.body', copyLabelKey: 'create.copyModule', snippet: MODULE_TEMPLATE },
  { titleKey: 'create.step2.title', bodyKey: 'create.step2.body', copyLabelKey: 'create.copyOverlay', snippet: OVERLAY_TEMPLATE },
  { titleKey: 'create.step3.title', bodyKey: 'create.step3.body', copyLabelKey: 'create.copyLaunch', snippet: LAUNCH_COMMAND },
]

/**
 * Render the wizard: one card per step, each copying its verbatim template
 * from the shipped first-plugin tutorial.
 * @param props - the locale seat.
 * @returns the panel element tree.
 */
export function CreatePanel({ t }: CreatePanelProps) {
  const [copiedKey, setCopiedKey] = useState<PluginMarketKey | null>(null)

  const copy = async (key: PluginMarketKey, snippet: string): Promise<void> => {
    const accepted = await writeClipboard(snippet)
    setCopiedKey(accepted ? key : null)
  }

  return (
    <div className={css.panel} data-plugin-create-panel>
      <p className={css.intro}>{t('create.intro')}</p>
      <ul className={css.steps}>
        {STEPS.map(step => (
          <li key={step.titleKey} className={css.step} data-wizard-step={step.titleKey}>
            <span className={css.title}>{t(step.titleKey)}</span>
            <p className={css.body}>{t(step.bodyKey)}</p>
            <button
              type="button"
              className={css.button}
              onClick={() => { void copy(step.copyLabelKey, step.snippet) }}
            >
              {copiedKey === step.copyLabelKey ? t('market.copied') : t(step.copyLabelKey)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
