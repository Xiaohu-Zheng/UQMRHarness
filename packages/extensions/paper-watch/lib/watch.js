/**
 * Sweep orchestration: run every configured source, diff against the snapshot,
 * record updates, and maintain the searchable index.
 *
 * One sweep is shared by the background timer, the `paper_updates` tool, and the
 * panel's scan button, so a slow sweep never runs twice at once.
 */

import { fetchVolumeAbstracts, mergeAbstracts } from './abstracts.js'
import { loadIndex, loadState, saveIndex, saveState, indexPaper, paperKey, stateFile } from './store.js'
import { dayKey, publicationDate, recordEvents } from './history.js'
import { mergeJournalItems } from './journals.js'
import { matchesKeywords, readSource } from './sources.js'

/** Default ceiling on retained update events. */
export const DEFAULT_MAX_EVENTS = 400

/**
 * Count the indexed papers that belong to one source.
 * @param papers - keyed index.
 * @param sourceId - source to count.
 * @param volume - when given, count only papers of that volume.
 * @returns the number of indexed papers selected.
 */
function indexedCount(papers, sourceId, volume) {
  let total = 0
  for (const paper of Object.values(papers)) {
    if (paper.sourceId !== sourceId) continue
    if (volume !== undefined && paper.volume !== volume) continue
    total += 1
  }
  return total
}

/**
 * Restore any per-volume count a stored snapshot lost.
 *
 * A snapshot written before the count was persisted, or by a sweep where every
 * volume answered 304, carries zeros; the index still knows the real numbers.
 * @param papers - keyed index.
 * @param sourceId - source whose tracks to repair.
 * @param tracks - volume descriptors from this sweep.
 * @returns the repaired volume descriptors.
 */
function repairVolumeCounts(papers, sourceId, tracks) {
  return tracks.map((volume) => {
    if (volume.count > 0) return volume
    const count = indexedCount(papers, sourceId, volume.id)
    return count === 0 ? volume : { ...volume, count }
  })
}

/**
 * Build one update event from a newly seen item.
 * @param source - owning source.
 * @param item - parsed item.
 * @param at - detection time.
 * @returns the event record.
 */
function paperEvent(source, item, at) {
  return {
    id: `paper:${source.id}:${item.id}`,
    // The index key, so a panel action on this event can name the indexed paper
    // without guessing at the id format.
    key: paperKey(source.id, item.id),
    kind: 'paper',
    at,
    sourceId: source.id,
    sourceTitle: source.title,
    container: item.volume || item.container || '',
    containerTitle: item.volumeTitle ?? item.container ?? '',
    ...(item.doi ? { doi: item.doi } : {}),
    title: item.title,
    authors: item.authors ?? '',
    pages: item.pages ?? '',
    abstract: (item.abstract ?? '').slice(0, 280),
    url: item.url ?? null,
    pdf: item.pdf ?? null,
    publishedAt: item.publishedAt ?? null,
  }
}

/**
 * Compare every source with the snapshot, persist the result, and report.
 *
 * Seed the most recent 30 publication days, then revisit the last successful
 * day inclusively. SQLite keeps the identities even after a feed drops them.
 * @param ctx - plugin context (logging only).
 * @param config - normalized configuration.
 * @param options - `signal` for cancellation.
 * @returns a sweep summary.
 */
export async function sweep(ctx, config, options = {}) {
  const signal = options.signal
  const file = stateFile(config.statePath)
  const loaded = await loadState(file)
  const state = loaded.state
  if (signal?.aborted) throw signal.reason ?? new Error('aborted')

  const index = await loadIndex(file)
  // Do not expose a partially updated scan through the shared index cache.
  const papers = { ...index.papers }
  const notices = []
  // A version-3 snapshot kept its papers inline; fold them into the index once and
  // they migrate to their own file on this sweep's first write.
  let migrated = 0
  if (loaded.papers !== null) {
    for (const [key, paper] of Object.entries(loaded.papers)) {
      if (Object.hasOwn(papers, key)) continue
      papers[key] = paper
      migrated += 1
    }
    if (migrated > 0) notices.push(`migrated ${migrated} indexed paper(s) into the new index file`)
  }
  if (loaded.problem !== null && loaded.papers === null) notices.push(loaded.problem)
  if (index.problem !== null) notices.push(index.problem)

  const started = options.now ?? new Date()
  const now = started.toISOString()
  const today = dayKey(started)
  const windows = new Map()
  const summary = {
    at: now,
    sources: [],
    // A discarded snapshot is a one-time notice, not a failed request.
    notices,
    errors: [],
    newPapers: 0,
    indexed: 0,
  }

  const sourceCount = config.sources.length
  for (const [i, source] of config.sources.entries()) {
    const report = update => options.onProgress?.({
      source: source.id, sourceTitle: source.title, sourceNumber: i + 1, sourceCount, ...update,
    })
    report({ phase: 'source' })
    if (signal?.aborted) throw signal.reason ?? new Error('aborted')
    const previous = state.sources[source.id]
    const baseline = !previous?.publishedThrough
    const recentStart = dayKey(started, -29)
    const lastDay = previous?.publishedThrough ?? recentStart
    const since = ['journal', 'dblp'].includes(source.kind) && lastDay > recentStart ? recentStart : lastDay
    // A recovered provider may finish an older window after the other databases advanced.
    const notifySince = source.kind === 'journal'
      ? (previous?.statuses ?? []).reduce((day, p) => p.name !== 'RSS' && p.retryFrom && p.retryFrom < day ? p.retryFrom : day, since)
      : since

    let result
    try {
      // A PMLR source reuses the volume list from the last sweep: the site index
      // may answer 304 while individual volume pages still change.
      result = await readSource(source, previous?.documents ?? {}, {
        signal, since, today, fetcher: options.fetcher, previousStatuses: previous?.statuses,
        previousPapers: source.kind === 'dblp' ? Object.values(papers).filter(p => p.sourceId === source.id) : undefined,
        knownVolumes: previous?.volumes ?? [],
        onProgress: report,
      })
    } catch (error) {
      if (signal?.aborted) throw signal.reason ?? error
      summary.errors.push(`${source.id}: ${error instanceof Error ? error.message : String(error)}`)
      continue
    }
    if (signal?.aborted) throw signal.reason ?? new Error('aborted')
    report({ phase: 'indexing' })
    const checkedAt = new Date().toISOString()
    if (source.kind === 'journal' && result.items) {
      result.items = mergeJournalItems(Object.values(papers).filter(p => p.sourceId === source.id), result.items)
    }
    const tracks = repairVolumeCounts(papers, source.id, result.tracks ?? previous?.volumes ?? [])
    // A source that reports its containers (PMLR) knows its total as the sum of
    // the per-container counts, including containers this sweep revalidated with a
    // 304 and never re-read.
    const containerTotal = tracks.reduce((total, volume) => total + (Number.isFinite(volume.count) ? volume.count : 0), 0)
    const authoritative = Number.isFinite(result.itemCount) ? result.itemCount : null
    const itemCount = authoritative !== null
      ? Math.max(authoritative, containerTotal)
      : result.items !== null
        ? result.items.length
        : Math.max(containerTotal, previous?.itemCount ?? 0)
    const record = {
      kind: source.kind,
      title: source.title,
      url: source.url,
      baselineAt: previous?.baselineAt ?? (result.items !== null ? checkedAt : null),
      publishedThrough: result.errors.length && (!result.statuses || result.items === null) ? previous?.publishedThrough ?? null : today,
      ...(result.statuses ? { statuses: result.statuses } : {}),
      lastCheckAt: checkedAt,
      lastError: result.errors.length === 0 ? null : result.errors.join('; '),
      documents: result.documents,
      volumes: tracks,
      itemCount,
    }
    state.sources[source.id] = record

    summary.errors.push(...result.errors)
    if (result.items !== null) {
      for (const item of result.items) indexPaper(papers, source.id, item, checkedAt)
      summary.indexed += result.items.length
    }
    if (record.itemCount === 0 || ['dblp', 'journal', 'conference', 'cvf', 'review-catalog'].includes(source.kind)) {
      record.itemCount = indexedCount(papers, source.id)
    }
    const stats = {
      id: source.id, kind: source.kind, items: record.itemCount, new: 0,
      read: result.items?.length ?? 0, unchanged: result.items === null,
      baseline: baseline && (result.items !== null || !result.errors.length),
    }
    summary.sources.push(stats)
    // A partial read may include new papers, but must not advance the date
    // past a failed volume. Revisit the same window on recovery.
    if (result.items !== null || !result.errors.length) windows.set(source.id, { source, since: notifySince, stats })
  }

  options.onProgress?.({ phase: 'saving', sourceCount })
  // Use the index even on 304. This seeds existing installations and lets
  // ahead-of-print records become eligible on their actual publication day.
  const candidates = []
  for (const paper of Object.values(papers)) {
    const window = windows.get(paper.sourceId)
    if (!window) continue
    const date = publicationDate(paper)
    if (!date || date < window.since || date > today) continue
    if (!matchesKeywords(paper, window.source.keywords ?? [])) continue
    candidates.push(paperEvent(window.source, paper, now))
  }
  recordEvents(file, state.events, true)
  // The history writer consumes a newest-first list in reverse. Prefer the
  // earliest publication and preserve index order for same-day duplicates.
  candidates.reverse().sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
  const { added, recent } = recordEvents(file, candidates, false, config.maxEvents ?? DEFAULT_MAX_EVENTS)
  for (const item of added) windows.get(item.sourceId).stats.new += 1
  summary.newPapers = added.length
  state.events = recent
  for (const source of summary.sources) {
    ctx.logger?.info?.(`paper-watch: ${source.id} (${source.kind}) read ${source.read} item(s), ${source.new} new`)
  }
  state.lastCheckOk = summary.errors.length === 0
  state.lastError = summary.errors.length === 0 ? null : summary.errors.join('; ')
  state.lastSweep = summary
  if (summary.indexed > 0 || migrated > 0) await saveIndex(file, papers)
  state.lastCheckAt = new Date().toISOString()
  state.nextCheckAt = new Date(Date.now() + config.intervalMinutes * 60_000).toISOString()
  await saveState(file, state)
  return summary
}

/**
 * Background abstract backfill for volumes that were read from their HTML page.
 *
 * A volume's metadata is the site's largest document — the biggest is well over
 * ten megabytes — so on a slow link it outlasts any sensible sweep deadline. Those
 * volumes still index every paper, just without abstracts. This runs *after* the
 * sweep is saved, one volume at a time, and persists as it goes, so the panel
 * shows the sweep result immediately and the abstracts arrive in the background.
* @param ctx - plugin context (logging only).
 * @param config - normalized settings unused here; kept for symmetry.
 * @param file - absolute snapshot path.
 * @param signal - optional cancellation.
 * @returns how many papers gained an abstract.
 */
export async function backfillAbstracts(ctx, config, file, signal) {
  const loaded = await loadState(file)
  const state = loaded.state
  const pending = []
  for (const [sourceId, record] of Object.entries(state.sources)) {
    if (record.kind !== 'pmlr') continue
    for (const volume of record.volumes ?? []) {
      if (volume.abstractsMissing !== true) continue
      pending.push({ sourceId, volume, url: volume.url || `${record.url.replace(/\/+$/, '')}/${volume.id}/` })
    }
  }
  if (pending.length === 0) return { filled: 0, volumes: [], remaining: 0 }

  const index = await loadIndex(file)
  const papers = index.papers
  let filled = 0
  const volumes = []

  for (const entry of pending) {
    if (signal?.aborted) break
    const result = await fetchVolumeAbstracts({ id: entry.volume.id, url: entry.url }, { signal })
    if (signal?.aborted) break
    if (result.error !== undefined) {
      // Leave the flag set: the next run retries. One failure must not stall the
      // rest of the queue.
      ctx.logger?.info?.(`paper-watch: abstract backfill for ${entry.volume.id} deferred (${result.error})`)
      continue
    }
    filled += mergeAbstracts(papers, entry.volume.id, result.abstracts)
    const record = state.sources[entry.sourceId]
    const stored = record?.volumes?.find((volume) => volume.id === entry.volume.id)
    if (stored !== undefined) {
      stored.abstractsMissing = false
      delete stored.abstractsMissing
    }
    volumes.push(entry.volume.id)
    // Persist after each volume so a restart keeps what was already collected.
    await saveIndex(file, papers)
    await saveState(file, state)
  }
  return { filled, volumes, remaining: pending.length - volumes.length }
}
