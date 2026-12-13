/** The built-in curated catalog: real, shipped entry points of this ecosystem. */

import type { PluginMarketKey } from './locales.ts'

/** One catalog row: a real page plus, when it exists, a composable patch snippet. */
export interface CatalogEntry {
  /** Stable row key. */
  id: string
  /** Display name (proper noun, locale-independent). */
  name: string
  /** Page to open in the browser. */
  url: string
  /** Locale key of the one-line description. */
  descriptionKey: PluginMarketKey
  /** cordis.yml patch snippet to copy, when the entry is directly composable. */
  patch?: string
}

const REPO = 'https://github.com/deepseek-ai/deepseek-harness'

/** The curated catalog, in display order. */
export const CATALOG: readonly CatalogEntry[] = [
  {
    id: 'harness',
    name: 'deepseek-harness',
    url: REPO,
    descriptionKey: 'market.harness.desc',
  },
  {
    id: 'examples',
    name: 'examples',
    url: `${REPO}/tree/main/examples`,
    descriptionKey: 'market.examples.desc',
  },
  {
    id: 'docs-basic',
    name: 'docs/user/develop/basic',
    url: `${REPO}/tree/main/docs/user/develop/basic`,
    descriptionKey: 'market.docs.desc',
  },
  {
    id: 'hmr',
    name: '@deepseek-ai/cordis-plugin-hmr',
    url: `${REPO}/tree/main/vendor/hmr`,
    descriptionKey: 'market.hmr.desc',
    patch: ['- insert:', '    - id: hmr', "      name: '@deepseek-ai/cordis-plugin-hmr'"].join('\n'),
  },
]
