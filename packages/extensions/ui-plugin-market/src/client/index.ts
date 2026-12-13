/** The sidebar "More" rows and the catalog/authoring panels this package ships. */

import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls ui-sidebar's Context merge (ctx.panels).
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { createElement } from 'react'
import { IconGlobeOutline14, IconPlusOutline16 } from '@deepseek-ai/dsh-client-ui-primitives'
import { CreatePanel } from './CreatePanel.tsx'
import { MarketPanel } from './MarketPanel.tsx'
import { en, NS, zh } from './locales.ts'

export type { CatalogEntry } from './catalog.ts'
export type { PluginMarketKey } from './locales.ts'
export { CATALOG } from './catalog.ts'
export { LAUNCH_COMMAND, MODULE_TEMPLATE, OVERLAY_TEMPLATE } from './templates.ts'

/** Dictionary namespace owned by this plugin. */
export { NS }

/** Required services (cordis fiber inject). */
export const inject = ['panels', 'locale']

/**
 * Register the two More-menu rows and their panels. The rows open the
 * nav:false panels through the same service that renders the menu, so this
 * package never touches the sidebar shell.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-plugin-market: dictionaries')

  ctx.effect(
    () => ctx.panels.register({
      id: 'plugin-market',
      order: 10,
      nav: false,
      label: () => t('market.title'),
      icon: () => createElement(IconGlobeOutline14, { size: 16 }),
      content: () => createElement(MarketPanel, {
        onOpen: (url) => { window.open(url, '_blank', 'noopener') },
        t,
      }),
    }),
    'ui-plugin-market: catalog panel',
  )

  ctx.effect(
    () => ctx.panels.register({
      id: 'plugin-create',
      order: 11,
      nav: false,
      label: () => t('create.title'),
      icon: () => createElement(IconPlusOutline16, { size: 16 }),
      content: () => createElement(CreatePanel, { t }),
    }),
    'ui-plugin-market: authoring panel',
  )

  ctx.effect(
    () => ctx.panels.registerAction({
      id: 'browse-plugins',
      order: 0,
      label: () => t('action.browse'),
      icon: () => createElement(IconGlobeOutline14, { size: 16 }),
      onSelect: () => { ctx.panels.openPanel('plugin-market') },
    }),
    'ui-plugin-market: browse row',
  )

  ctx.effect(
    () => ctx.panels.registerAction({
      id: 'create-plugin',
      order: 1,
      label: () => t('action.create'),
      icon: () => createElement(IconPlusOutline16, { size: 16 }),
      onSelect: () => { ctx.panels.openPanel('plugin-create') },
    }),
    'ui-plugin-market: create row',
  )
}
