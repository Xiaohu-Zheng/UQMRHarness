/**
 * Source adapters: how to read one configured site.
 *
 * Every source resolves to the same vocabulary — a list of items, each with a
 * stable id, a title, an optional abstract, links, and a date — so the sweep, the
 * index, and the panel never branch on which site produced a record.
 *
 * Supported sources:
 *  - `conference`: a rolling series with an official catalog.
 *  - `pmlr`: the built-in proceedings layout, read from the site index plus each
 *    volume's machine-readable `citeproc.yaml` (falling back to the volume HTML).
 *  - `feed`: any RSS 2.0 or Atom document.
 *  - `listing`: an announcement page whose items are links; the source names
 *    which hrefs count with a regular expression.
 */

import { dblpSource, readDblp } from './dblp.js'
import { journalSource, readJournal } from './journals.js'
import { readConference, readReviewCatalog } from './conferences.js'
import { cvfUrl, readCvf } from './cvf.js'
import { CONFERENCES } from './source-presets.js'
import { pmlrKey, reviewLink, validTemplate } from './catalog.js'
import { fetchFollowing } from './http.js'
import {
  parseCiteproc, parseCompiledAt, parseDate, parseFeed, parseListing, parseVolumeIndex, parseVolumePage, resolveLink,
} from './parse.js'

/** The built-in proceedings source id. */
export const PMLR_SOURCE_ID = 'pmlr'

/** Longest accepted regular expression source, so a config cannot hang a sweep. */
const MAX_PATTERN_LENGTH = 400

/**
 * Compile a user-supplied regular expression safely.
 * @param source - pattern text.
 * @param flags - regular expression flags.
 * @returns the pattern, or null when it is absent, too long, or invalid.
 */
export function compilePattern(source, flags = 'i') {
  if (typeof source !== 'string' || source.length === 0) return null
  if (source.length > MAX_PATTERN_LENGTH) return null
  try {
    return new RegExp(source, flags)
  } catch {
    return null
  }
}

/**
 * Read one source's configuration into a normalized adapter description.
 * @param raw - the configured source entry.
 * @param defaults - plugin defaults (interval, PMLR window, keywords).
 * @param index - position, used for a fallback id.
 * @returns `{ source }` or `{ error }`.
 */
export function normalizeSource(raw, defaults, index) {
  const entry = raw !== null && typeof raw === 'object' ? raw : {}
  const parse = (value) => {
    if (typeof value !== 'string') return []
    return value.split(/[,\s]+/).map((word) => word.trim()).filter((word) => word.length > 0)
  }
  const keywords = [
    ...(Array.isArray(entry.keywords) ? entry.keywords : parse(entry.keywords)),
  ].filter((word) => typeof word === 'string' && word.trim().length > 0).map((word) => word.trim())

  const kind = typeof entry.kind === 'string' && entry.kind.length > 0 ? entry.kind : 'feed'
  const id = typeof entry.id === 'string' && entry.id.trim().length > 0
    ? entry.id.trim().replace(/[^A-Za-z0-9_.-]/g, '-')
    : `source-${index + 1}`

  if (kind === 'dblp') {
    const source = dblpSource(entry.stream, entry.title, keywords)
    return source ? { source } : { error: id + ': invalid DBLP venue' }
  }
  const journal = journalSource(entry, id, keywords)
  if (journal) return journal

  // Preserve the old preset's source id and paper URLs so its existing
  // index, history, library references and baseline continue to match.
  const legacyCvpr = id === 'cvpr-2026' && kind === 'listing'
    && entry.url === 'https://openaccess.thecvf.com/CVPR2026?day=all'
    && compilePattern(entry.hrefPattern)?.source === /\/content\/CVPR2026\/html\/[^/?]+_paper\.html$/.source
    && !entry.titlePattern
  if (kind === 'cvf' && entry.url === cvfUrl) {
    if (entry.cvfSeries !== undefined && (typeof entry.cvfSeries !== 'string'
      || !/^(CVPR|ICCV|WACV|ACCV):(main|findings|demos|workshop:[\w+@.-]+)$/.test(entry.cvfSeries))) {
      return { error: id + ': invalid CVF series' }
    }
    return { source: { id, kind, title: entry.title || 'CVF Open Access', url: cvfUrl, keywords,
      ...(entry.cvfSeries ? { cvfSeries: entry.cvfSeries } : {}) } }
  }
  if (kind === 'review-catalog' && entry.url === 'https://api2.openreview.net/groups?id=venues') {
    return { source: { id, kind, title: entry.title || 'OpenReview', url: entry.url, keywords } }
  }
  if (kind === 'conference' && validTemplate(entry.venueTemplate) && entry.url === reviewLink(entry.venueTemplate)) {
    return { source: { id, kind, title: entry.title || entry.venueTemplate, url: entry.url, venueTemplate: entry.venueTemplate, keywords,
      ...(entry.allVolumes === true ? { allVolumes: true } : {}) } }
  }
  if (kind === 'conference' || legacyCvpr) {
    const series = CONFERENCES.find(row => legacyCvpr ? row.id === 'cvpr' : row.url === entry.url)
    if (!series) return { error: id + ': unknown conference catalog' }
    const title = typeof entry.title === 'string' ? entry.title.trim() : ''
    return { source: {
      id, kind: 'conference', url: series.url, keywords,
      ...(entry.allVolumes === true ? { allVolumes: true } : {}),
      title: !title || (legacyCvpr && title === 'CVPR 2026 · Open Access') ? series.title : title,
    } }
  }

  if (kind === 'pmlr') {
    const origin = typeof entry.url === 'string' && entry.url.length > 0 ? entry.url : 'https://proceedings.mlr.press'
    let parsed
    try {
      parsed = new URL(origin)
    } catch {
      return { error: `${id}: url is not a valid URL` }
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { error: `${id}: url must be http(s)` }
    }
    const recent = Number.isFinite(Number(entry.recentVolumes)) ? Math.trunc(Number(entry.recentVolumes)) : defaults.recentVolumes
    return {
      source: {
        id,
        kind: 'pmlr',
        title: typeof entry.title === 'string' && entry.title.length > 0 ? entry.title : 'PMLR proceedings',
        url: `${parsed.origin}/`,
        recentVolumes: recent,
        ...(typeof entry.seriesKey === 'string' && entry.seriesKey.trim() ? { seriesKey: entry.seriesKey.trim() } : {}),
        volumes: Array.isArray(entry.volumes)
          ? entry.volumes.filter((volume) => typeof volume === 'string' && /^[vr]\d+$/.test(volume.trim())).map((volume) => volume.trim())
          : [],
        keywords,
        includeAbstracts: entry.includeAbstracts !== false,
      },
    }
  }

  if (kind === 'feed' || kind === 'listing') {
    const url = typeof entry.url === 'string' ? entry.url.trim() : ''
    let parsed
    try {
      parsed = new URL(url)
    } catch {
      return { error: `${id}: url is required and must be absolute` }
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { error: `${id}: url must be http(s)` }
    }
    if (kind === 'feed') {
      return {
        source: {
          id,
          kind,
          title: typeof entry.title === 'string' && entry.title.length > 0 ? entry.title : parsed.host,
          url: parsed.href,
          keywords,
          maxItems: Number.isFinite(Number(entry.maxItems)) ? Math.max(1, Math.min(500, Math.trunc(Number(entry.maxItems)))) : 100,
        },
      }
    }
    const hrefPattern = compilePattern(entry.hrefPattern ?? '', 'i')
    if (hrefPattern === null) {
      return { error: `${id}: listing sources need hrefPattern, a valid regular expression (max ${MAX_PATTERN_LENGTH} characters)` }
    }
    const titlePattern = typeof entry.titlePattern === 'string' && entry.titlePattern.length > 0
      ? compilePattern(entry.titlePattern, 'i')
      : null
    if (typeof entry.titlePattern === 'string' && entry.titlePattern.length > 0 && titlePattern === null) {
      return { error: `${id}: titlePattern is not a valid regular expression` }
    }
    return {
      source: {
        id,
        kind,
        title: typeof entry.title === 'string' && entry.title.length > 0 ? entry.title : parsed.host,
        url: parsed.href,
        keywords,
        hrefPattern,
        titlePattern,
        maxItems: Number.isFinite(Number(entry.maxItems)) ? Math.max(1, Math.min(10000, Math.trunc(Number(entry.maxItems)))) : 200,
      },
    }
  }

  return { error: `${id}: unknown kind "${kind}" (expected pmlr, conference, feed, or listing)` }
}

/**
 * The zero-configuration source list: the built-in PMLR watch.
 *
 * `recentVolumes: -1` means every volume the site lists. PMLR is about 349 volumes
 * and 40k papers, which one sweep reads in roughly three minutes at the volume
 * concurrency below, so full coverage is the default rather than an option a
 * reader has to discover.
 * @param defaults - plugin defaults.
 * @returns source descriptions.
 */
export function defaultSources(defaults) {
  return [{
    id: PMLR_SOURCE_ID,
    kind: 'pmlr',
    title: 'PMLR proceedings',
    url: 'https://proceedings.mlr.press/',
    recentVolumes: defaults.recentVolumes,
    volumes: defaults.volumes,
    keywords: [],
    includeAbstracts: true,
  }]
}

/**
 * Fetch one document, retrying a transport failure.
 *
 * A full sweep makes hundreds of requests, so a single slow or reset connection
 * must not cost a whole volume its papers. A non-2xx response is not retried: the
 * server answered, and that answer is the result.
 * @param url - absolute URL.
 * @param options - `cache`, `signal`, `timeoutMs`.
 * @returns the final response.
 */
async function fetchWithRetry(url, options) {
  const attempts = 2
  let response
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    response = await fetchFollowing(url, options)
    // status 0 means no response at all (timeout, reset, DNS); anything else is
    // the server's answer and is returned as-is.
    if (response.status !== 0) return response
    if (options?.signal?.aborted) return response
    if (attempt < attempts) {
      await new Promise((resolve) => setTimeout(resolve, 1_500))
    }
  }
  return response
}

/**
 * Fetch one PMLR volume, preferring its machine-readable metadata.
 *
 * `citeproc.yaml` carries the abstract, so it is the only document that makes a
 * volume searchable by keyword. It is roughly twice the HTML page's size but is
 * gzip-compressed by the server, so a daily sweep of an unchanged volume costs one
 * conditional request.
 * @param source - the PMLR source.
 * @param volume - volume descriptor.
 * @param documents - stored validators for this source.
 * @param signal - optional cancellation.
 * @returns `{ status, items, validators, error }`.
 */
async function fetchPmlrVolume(source, volume, documents, signal) {
  const citeprocUrl = `${volume.url}assets/bib/citeproc.yaml`
  const cache = documents[citeprocUrl] ?? {}
  const citeproc = await fetchWithRetry(citeprocUrl, { cache, signal })

  // A 304 means the stored validators still describe this document, so nothing is
  // rewritten and the caller must not treat the volume as freshly read.
  if (citeproc.status === 304) {
    return { status: 304, items: null, validators: null, error: null }
  }
  if (citeproc.status === 200 && citeproc.body.trim().length > 0) {
    const items = parseCiteproc(citeproc.body, volume.url)
    if (items.length > 0) {
      return {
        status: 200,
        items,
        validators: { citeprocUrl, cache: { etag: citeproc.etag, lastModified: citeproc.lastModified } },
        error: null,
        publishedOn: publishedOn(citeproc.body),
      }
    }
  }

  // Older volumes predate the metadata file; the HTML page is the fallback.
  const pageCache = documents[volume.url] ?? {}
  const page = await fetchWithRetry(volume.url, { cache: pageCache, signal })
  if (page.status === 304) {
    return { status: 304, items: null, validators: null, error: null }
  }
  if (page.status !== 200) {
    const detail = page.status === 0 && page.error !== undefined ? ` (${page.error})` : ''
    return { status: page.status, items: null, validators: null, error: `HTTP ${page.status}${detail}` }
  }
  return {
    status: 200,
    items: parseVolumePage(page.body, volume.url),
    validators: { pageUrl: volume.url, cache: { etag: page.etag, lastModified: page.lastModified } },
    error: null,
    // The HTML page lists papers but no abstracts, so these papers are searchable
    // by title and authors only until the abstract backfill reaches this volume.
    abstractsMissing: true,
    publishedOn: publishedOnFromPage(page.body),
  }
}

/**
 * The publication sentence a volume page prints.
 * @param html - the volume page.
 * @returns the date text, or null.
 */
function publishedOnFromPage(html) {
  const match = /Published as Volume\s+\d+\s+by the Proceedings of Machine Learning Research\s+on\s+([^.<]+)/.exec(html)
  return match === null ? null : match[1].trim() || null
}

/**
 * The publication date from a volume's citeproc document.
 * @param text - citeproc YAML.
 * @returns `YYYY-MM-DD`, or null.
 */
function publishedOn(text) {
  // Every record carries `published: 2026-09-30 00:00:00 +0000`; the first is the
  // volume's publication date.
  const match = /^  published:\s*(\d{4}-\d{2}-\d{2})/m.exec(text)
  return match === null ? null : match[1]
}

/**
 * Read one source and return its current items.
 * @param source - normalized source description.
 * @param documents - stored validators, keyed by document URL.
 * @param options - `signal` for cancellation; `knownVolumes` carries the PMLR volume
 *   list from the previous sweep so an unchanged index (304) still reads them;
 *   `onProgress` receives `{ phase, done, total }` while a full sweep advances.
 * @returns `{ items, errors, documents, siteChanged, volumes, volumeInfo }`.
 */
export async function readSource(source, documents, options = {}) {
  const { signal, knownVolumes = [], onProgress } = options
  if (source.kind === 'dblp') return readDblp(source, documents, options)
  if (source.kind === 'journal') return readJournal(source, documents, options)
  if (source.kind === 'conference') return readConference(source, documents, options)
  if (source.kind === 'cvf') return readCvf(source, documents, options)
  if (source.kind === 'review-catalog') return readReviewCatalog(source, documents, options)
  const nextDocuments = { ...documents }

  if (source.kind === 'feed') {
    const cache = documents[source.url] ?? {}
    const response = await fetchFollowing(source.url, { cache, signal })
    if (response.status === 304) return { items: null, errors: [], documents: nextDocuments, siteChanged: false }
    if (response.status !== 200) {
      return { items: null, errors: [`${source.id}: HTTP ${response.status}${response.error ? ` (${response.error})` : ''}`], documents: nextDocuments, siteChanged: false }
    }
    nextDocuments[source.url] = { etag: response.etag, lastModified: response.lastModified, checkedAt: null }
    return {
      items: parseFeed(response.body, source.url).slice(0, source.maxItems),
      itemCount: undefined,
      errors: [],
      documents: nextDocuments,
      siteChanged: true,
    }
  }

  if (source.kind === 'listing') {
    const cache = documents[source.url] ?? {}
    const response = await fetchFollowing(source.url, { cache, signal })
    if (response.status === 304) return { items: null, errors: [], documents: nextDocuments, siteChanged: false }
    if (response.status !== 200) {
      return { items: null, errors: [`${source.id}: HTTP ${response.status}${response.error ? ` (${response.error})` : ''}`], documents: nextDocuments, siteChanged: false }
    }
    nextDocuments[source.url] = { etag: response.etag, lastModified: response.lastModified, checkedAt: null }
    return {
      items: parseListing(response.body, source.url, { hrefPattern: source.hrefPattern, titlePattern: source.titlePattern })
        .slice(0, source.maxItems),
      itemCount: undefined,
      errors: [],
      documents: nextDocuments,
      siteChanged: true,
    }
  }

  // PMLR: the index lists the volumes, then each target volume is read separately.
  const indexUrl = `${source.url}`
  // The site index is small (about 43 KB) and is the only authority on which
  // volumes exist, so it is always read in full. Revalidating it would let a 304
  // pin the volume list to an older snapshot — which is exactly how the reissue
  // series once stayed invisible after the selector learned to read it.
  const index = await fetchFollowing(indexUrl, { cache: {}, signal })
  if (index.status !== 200) {
    return { items: null, errors: [`${source.id}: index HTTP ${index.status}`], documents: nextDocuments, siteChanged: false }
  }

  const volumes = parseVolumeIndex(index.body)
  nextDocuments[indexUrl] = { etag: index.etag, lastModified: index.lastModified, checkedAt: null }

  const targets = selectVolumes(volumes, source, knownVolumes.map((volume) => volume.id))

  const errors = []
  const items = []
  const volumeInfo = []
  // The index always answers 200 now, so a changed volume list means the site
  // published something.
  let siteChanged = true
  let anyFresh = false
  // Per-volume counts survive a 304, so the reported total stays accurate even
  // when only some volumes changed (or none did).
  const counts = new Map()
  for (const volume of knownVolumes) {
    if (typeof volume?.id === 'string' && Number.isFinite(volume?.count)) counts.set(volume.id, volume.count)
  }
  // Whether a volume's abstracts are in the index. An unchanged volume keeps what
  // its snapshot said; a freshly read one says what this read could offer.
  const abstractsMissing = new Map()
  for (const volume of knownVolumes) {
    if (typeof volume?.id === 'string' && volume.abstractsMissing === true) abstractsMissing.set(volume.id, true)
  }

  // Volumes are read concurrently: the shipped default covers every volume the
  // site lists (about 349). The width stays modest because the largest volumes are
  // over a megabyte and parallel downloads of them divide the same bandwidth.
  const queue = [...targets]
  const width = Math.max(1, Math.min(4, queue.length))
  // A full sweep is minutes long, so progress is reported as it advances; the
  // panel shows it instead of an unchanged "indexed N" line.
  const total = queue.length
  let done = 0
  if (typeof options.onProgress === 'function') options.onProgress({ phase: 'volumes', done: 0, total })
  await Promise.all(Array.from({ length: width }, async () => {
    while (queue.length > 0) {
      if (signal?.aborted) throw signal.reason ?? new Error('aborted')
      const volume = queue.shift()
      const result = await fetchPmlrVolume(source, volume, documents, signal)
      done += 1
      if (typeof options.onProgress === 'function') options.onProgress({ phase: 'volumes', done, total, volume: volume.id })
      if (result.error !== null) {
        errors.push(`${source.id}/${volume.id}: ${result.error}`)
        continue
      }
      if (result.validators !== null) {
        const key = result.validators.citeprocUrl ?? result.validators.pageUrl
        nextDocuments[key] = { ...result.validators.cache, checkedAt: null }
        anyFresh = true
      }
      if (result.items === null) continue
      counts.set(volume.id, result.items.length)
      if (result.abstractsMissing === true) abstractsMissing.set(volume.id, true)
      else abstractsMissing.delete(volume.id)
      // PMLR paper ids are unique only within their volume — v350 and v340 both
      // publish a `banerjee26a` — so the volume id is part of the item identity.
      // Without this prefix, papers from different volumes collide in the index.
      const publishedAt = parseDate(result.publishedOn)
      for (const item of result.items) {
        items.push({ ...item, publishedAt: item.publishedAt ?? publishedAt, id: `${volume.id}/${item.id}`, volume: volume.id, volumeTitle: volume.title })
      }
      volumeInfo.push({ id: volume.id, title: volume.title, count: result.items.length, publishedOn: result.publishedOn ?? null })
    }
  }))

  // Every volume answered 304: nothing changed, so report no item list at all and
  // the sweep keeps the previous counts rather than reading an empty list as
  // "this source lost its items".
  const unchanged = !anyFresh
  return {
    items: unchanged ? null : items,
    itemCount: targets.reduce((total, volume) => total + (counts.get(volume.id) ?? 0), 0),
    errors,
    documents: nextDocuments,
    siteChanged: siteChanged || anyFresh,
    // The volumes actually in scope this sweep, persisted so the next sweep can
    // keep verifying them even when every volume answers 304.
    tracks: targets.map((volume) => ({
      id: volume.id,
      series: volume.series,
      title: volume.title,
      number: volume.number,
      url: volume.url,
      count: counts.get(volume.id) ?? 0,
      ...abstractsMissing.get(volume.id) === true ? { abstractsMissing: true } : {},
    })),
    volumeInfo,
    index: parseCompiledAt(index.body),
  }
}

/**
 * Resolve the volume descriptors for a PMLR source.
 *
 * A sweep may reuse the previous volume list when the index answers 304, and a
 * brand-new volume must still be read on that path, so the caller passes whatever
 * metadata it already has. A volume without a known title is read with its id as
 * the title.
 *
 * Both PMLR series are covered: numbered volumes and the reissue series (`r0`…),
 * which carries no number. `recentVolumes` counts per series, so a window of 12
 * still means "the newest 12 numbered volumes plus the newest 12 reissues"; `-1`
 * means every volume of both.
 * @param previous - `{ id, title, url, number, series }` records from the last sweep.
 * @param source - the PMLR source.
 * @param extraIds - volumes the caller already tracks, kept in scope regardless.
 * @returns volume descriptors to read.
 */
export function selectVolumes(previous, source, extraIds = []) {
  const byId = new Map()
  for (const volume of previous) {
    if (volume === null || typeof volume !== 'object' || typeof volume.id !== 'string') continue
    const numbered = /^v(\d+)$/.exec(volume.id)
    const reissued = /^r(\d+)$/.exec(volume.id)
    byId.set(volume.id, {
      id: volume.id,
      title: typeof volume.title === 'string' && volume.title.length > 0 ? volume.title : volume.id,
      series: reissued === null ? 'volume' : 'reissue',
      number: Number.isFinite(volume.number) ? volume.number : (numbered === null ? null : Number(numbered[1])),
      reissueNumber: reissued === null ? null : Number(reissued[1]),
      url: typeof volume.url === 'string' && volume.url.length > 0
        ? volume.url
        : `${source.url.replace(/\/+$/, '')}/${volume.id}/`,
    })
  }
  if (source.seriesKey) {
    for (const [id, volume] of byId) if (pmlrKey(volume.title) !== source.seriesKey) byId.delete(id)
  }
  const all = [...byId.values()]
  const window = source.recentVolumes < 0 ? Number.POSITIVE_INFINITY : source.recentVolumes
  const selected = new Map()
  // Each series is ordered by its own sequence and windows independently, so a
  // narrow window never drops an entire series.
  const series = [
    all.filter((volume) => volume.series === 'volume').sort((left, right) => right.number - left.number),
    all.filter((volume) => volume.series === 'reissue').sort((left, right) => right.reissueNumber - left.reissueNumber),
  ]
  for (const ordered of series) {
    for (const volume of ordered.slice(0, window)) selected.set(volume.id, volume)
  }
  // A reissue with no parsable sequence (id `r` with no digits) still belongs to
  // "everything": a full sweep must never drop it.
  if (window === Number.POSITIVE_INFINITY) {
    for (const volume of all) selected.set(volume.id, volume)
  }
  for (const id of source.volumes) {
    const match = byId.get(id)
    if (match !== undefined) selected.set(match.id, match)
  }
  // Volumes the caller already tracks stay in scope even after they leave the
  // newest window, so their paper lists keep being verified.
  for (const id of extraIds) {
    const match = byId.get(id)
    if (match !== undefined) selected.set(match.id, match)
  }
  return [...selected.values()]
}

/**
 * Match one item against a source's keyword list.
 *
 * Matching is case-insensitive and fires when at least one keyword appears in
 * the title, authors, or abstract. An empty keyword list matches everything.
 * @param item - parsed item.
 * @param keywords - lowercase keywords.
 * @returns whether the item is in scope.
 */
export function matchesKeywords(item, keywords) {
  if (keywords.length === 0) return true
  const haystack = `${item.title}\n${item.authors ?? ''}\n${item.abstract ?? ''}`.toLowerCase()
  return keywords.some((keyword) => haystack.includes(keyword.toLowerCase()))
}

/**
 * Resolve an item's canonical URL, falling back to its id when it is itself a URL.
 * @param item - parsed item.
 * @param base - the source or volume URL.
 * @returns an absolute URL, or null.
 */
export function itemUrl(item, base) {
  const direct = typeof item.url === 'string' ? resolveLink(item.url, base) : null
  if (direct !== null) return direct
  return /^https?:\/\//i.test(item.id) ? item.id : null
}
