/**
 * Plugin configuration: what to watch, how often, and how much to retain.
 *
 * A configuration with no `sources` keeps the original behaviour — one built-in
 * PMLR watch — so an upgraded profile keeps working without an edit. Adding
 * `sources` replaces that default entirely; each entry declares its own kind.
 */

import { defaultSources, normalizeSource } from './sources.js'
import { DEFAULT_INDEX_LIMIT, DEFAULT_MAX_EVENTS } from './watch.js'

/** Longest accepted sweep interval: a year. */
const MAX_INTERVAL_MINUTES = 525_600

/**
 * Project normalized sources back to the raw rows a config override stores.
 *
 * The panel edits the source list, and a saved override must be readable by the
 * same normalizer that reads the YAML patch: regular expressions become their
 * source text so the value stays plain JSON.
 * @param sources - normalized source descriptions.
 * @returns raw config entries.
 */
export function rawSources(sources) {
  return sources.map((source) => {
    if (source.kind === 'pmlr') {
      return {
        id: source.id,
        kind: 'pmlr',
        title: source.title,
        url: source.url,
        recentVolumes: source.recentVolumes,
        ...source.volumes.length > 0 ? { volumes: source.volumes } : {},
        ...source.keywords.length > 0 ? { keywords: source.keywords } : {},
      }
    }
    if (source.kind === 'listing') {
      return {
        id: source.id,
        kind: 'listing',
        title: source.title,
        url: source.url,
        hrefPattern: source.hrefPattern.source,
        ...source.titlePattern === null ? {} : { titlePattern: source.titlePattern.source },
        ...source.keywords.length > 0 ? { keywords: source.keywords } : {},
        maxItems: source.maxItems,
      }
    }
    return {
      id: source.id,
      kind: 'feed',
      title: source.title,
      url: source.url,
      ...source.keywords.length > 0 ? { keywords: source.keywords } : {},
      maxItems: source.maxItems,
    }
  })
}

/**
 * Read the row's configuration, applying defaults and validating sources.
 * @param config - the row's `config` mapping, possibly undefined.
 * @returns `{ settings, errors }`; `errors` never blocks activation.
 */
export function normalizeConfig(config) {
  const raw = config !== null && typeof config === 'object' ? config : {}
  const errors = []

  const interval = Number(raw.intervalMinutes)
  const intervalMinutes = Number.isFinite(interval) && interval >= 60
    ? Math.min(MAX_INTERVAL_MINUTES, Math.trunc(interval))
    : 1440

  const recent = Number(raw.recentVolumes)
  // -1 is the shipped default: every volume the site lists. A narrower window is
  // an opt-in trade of coverage for a shorter sweep.
  const recentVolumes = Number.isFinite(recent) ? Math.trunc(recent) : -1

  const indexLimit = Number(raw.indexLimit)
  const maxEvents = Number(raw.maxEvents)

  const defaults = {
    recentVolumes,
    // Top-level `volumes` is the original short form for extra PMLR volumes.
    volumes: Array.isArray(raw.volumes)
      ? raw.volumes.filter((id) => typeof id === 'string' && /^[vr]\d+$/.test(id.trim())).map((id) => id.trim())
      : [],
  }

  let sources = []
  if (Array.isArray(raw.sources) && raw.sources.length > 0) {
    raw.sources.forEach((entry, index) => {
      const normalized = normalizeSource(entry, defaults, index)
      if (normalized.error !== undefined) {
        errors.push(normalized.error)
        return
      }
      // Duplicate ids would make two sources share one snapshot slot.
      if (sources.some((source) => source.id === normalized.source.id)) {
        errors.push(`${normalized.source.id}: duplicate source id`)
        return
      }
      sources.push(normalized.source)
    })
  } else {
    sources = defaultSources(defaults)
  }

  return {
    settings: {
      intervalMinutes,
      recentVolumes,
      indexLimit: Number.isFinite(indexLimit) && indexLimit > 0 ? Math.trunc(indexLimit) : DEFAULT_INDEX_LIMIT,
      maxEvents: Number.isFinite(maxEvents) && maxEvents > 0 ? Math.trunc(maxEvents) : DEFAULT_MAX_EVENTS,
      statePath: typeof raw.statePath === 'string' && raw.statePath.length > 0 ? raw.statePath : undefined,
      initialDelaySeconds: Number.isFinite(Number(raw.initialDelaySeconds)) ? Math.max(5, Number(raw.initialDelaySeconds)) : 20,
      sources,
      // Archive analysis: 'auto' asks the model when a route is configured and falls
      // back to the taxonomy keywords otherwise; 'offline' never calls a model.
      archive: normalizeArchive(raw.archive),
    },
    errors,
  }
}

/**
 * Read the archive settings.
 *
 * `model` exists for a deployment whose default-model service is absent: it is the
 * only way to name a route explicitly. It is deliberately not a UI control, because
 * the panel would then offer a way to point analysis at a different model than the
 * session uses.
 * @param raw - the `archive` mapping, possibly undefined.
 * @returns `{ mode, model }`.
 */
function normalizeArchive(raw) {
  const source = raw !== null && typeof raw === 'object' ? raw : {}
  const mode = source.mode === 'offline' ? 'offline' : 'auto'
  const model = source.model !== null && typeof source.model === 'object'
    && typeof source.model.provider === 'string' && typeof source.model.model === 'string'
    && source.model.provider.length > 0 && source.model.model.length > 0
    ? { provider: source.model.provider, model: source.model.model }
    : undefined
  return { mode, ...model === undefined ? {} : { model } }
}
