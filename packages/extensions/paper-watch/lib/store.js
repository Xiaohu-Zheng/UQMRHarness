/**
 * Durable storage: the watch bookkeeping and the searchable paper index.
 *
 * The two live in separate files because they have different shapes and costs:
 *  - `state.json` is small — source validators, per-volume counts, recorded
 *    updates — and is read on every panel request.
 *  - `index.json` holds every paper the watch has read (PMLR alone is 40k papers),
 *    so it is read once per process and cached, keyed by the file's identity.
 *    Reading it on every search would cost a multi-megabyte parse each time.
 *
 * Both are derived caches: deleting them makes the next sweep start over.
 */

import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * Snapshot format version.
 *
 * Version 4 moved the paper index out of `state.json` into `index.json`, so a
 * version-3 file is read only far enough to migrate its papers once.
 */
export const STATE_VERSION = 4

/** Snapshot format written before the index was split out. */
const LEGACY_VERSION = 3

/**
 * Longest abstract retained per paper.
 *
 * Full abstracts are 1–5 KB each; with 40k papers that dominates the file. The
 * panel shows 400 characters and the tool 400, so a 480-character prefix keeps
 * search effective while keeping the index affordable.
 */
const ABSTRACT_LIMIT = 480

/** In-process cache of the parsed index, keyed by the file's size and mtime. */
let indexCache = null

/**
 * Where the snapshot lives.
 * @param configured - explicit `statePath` from configuration, if any.
 * @returns absolute path of the JSON snapshot.
 */
export function stateFile(configured) {
  if (typeof configured === 'string' && configured.length > 0) return path.resolve(configured)
  const home = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.length > 0
    ? process.env.DSH_HOME
    : path.join(os.homedir(), '.dsh')
  return path.join(home, 'plugin-data', 'dsh-paper-watch', 'state.json')
}

/**
 * Path of the paper index that belongs to a state file.
 * @param snapshotPath - absolute path of the state snapshot.
 * @returns absolute path of the index file.
 */
export function indexPath(snapshotPath) {
  return path.join(path.dirname(snapshotPath), 'index.json')
}

/** An empty snapshot. */
export function emptyState() {
  return {
    version: STATE_VERSION,
    createdAt: new Date().toISOString(),
    lastCheckAt: null,
    lastCheckOk: null,
    lastError: null,
    lastSweep: null,
    nextCheckAt: null,
    sources: {},
    events: [],
  }
}

/**
 * Normalize one stored paper record, dropping anything malformed.
 * @param value - stored record.
 * @returns the record, or null when unusable.
 */
function normalizePaper(value) {
  if (value === null || typeof value !== 'object') return null
  const key = typeof value.key === 'string' ? value.key : ''
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (key.length === 0 || title.length === 0) return null
  return {
    key,
    sourceId: typeof value.sourceId === 'string' ? value.sourceId : '',
    id: typeof value.id === 'string' ? value.id : key,
    title,
    authors: typeof value.authors === 'string' ? value.authors : '',
    pages: typeof value.pages === 'string' ? value.pages : '',
    abstract: typeof value.abstract === 'string' ? value.abstract.slice(0, ABSTRACT_LIMIT) : '',
    url: typeof value.url === 'string' ? value.url : null,
    pdf: typeof value.pdf === 'string' ? value.pdf : null,
    publishedAt: typeof value.publishedAt === 'string' ? value.publishedAt : null,
    // The container label a source shows (a volume title) and its id.
    container: typeof value.container === 'string' ? value.container : '',
    volume: typeof value.volume === 'string' ? value.volume : '',
    firstSeenAt: typeof value.firstSeenAt === 'string' ? value.firstSeenAt : null,
  }
}

/**
 * Normalize one stored source record.
 * @param id - source id.
 * @param record - stored record.
 * @returns the record.
 */
function normalizeSourceRecord(id, record) {
  const documents = {}
  for (const [docId, doc] of Object.entries(record?.documents ?? {})) {
    if (doc === null || typeof doc !== 'object') continue
    documents[docId] = {
      etag: typeof doc.etag === 'string' ? doc.etag : null,
      lastModified: typeof doc.lastModified === 'string' ? doc.lastModified : null,
      checkedAt: typeof doc.checkedAt === 'string' ? doc.checkedAt : null,
    }
  }
  const volumes = []
  for (const volume of Array.isArray(record?.volumes) ? record.volumes : []) {
    if (volume === null || typeof volume !== 'object' || typeof volume.id !== 'string') continue
    volumes.push({
      id: volume.id,
      // Kept so a reload preserves which PMLR series the volume belongs to: the
      // reissue series carries no volume number and would otherwise be mistaken
      // for a numbered volume with an unknown number.
      series: /^r\d+$/.test(volume.id) ? 'reissue' : 'volume',
      title: typeof volume.title === 'string' ? volume.title : volume.id,
      number: Number.isFinite(volume.number) ? volume.number : null,
      url: typeof volume.url === 'string' ? volume.url : '',
      count: Number.isFinite(volume.count) ? Math.max(0, Math.trunc(volume.count)) : 0,
      // Its papers were indexed from the HTML page, which carries no abstracts;
      // the abstract backfill retries these volumes.
      ...volume.abstractsMissing === true ? { abstractsMissing: true } : {},
    })
  }
  return {
    kind: typeof record?.kind === 'string' ? record.kind : '',
    title: typeof record?.title === 'string' ? record.title : id,
    url: typeof record?.url === 'string' ? record.url : '',
    baselineAt: typeof record?.baselineAt === 'string' ? record.baselineAt : null,
    lastCheckAt: typeof record?.lastCheckAt === 'string' ? record.lastCheckAt : null,
    lastError: typeof record?.lastError === 'string' ? record.lastError : null,
    documents,
    volumes,
    itemCount: Number.isFinite(record?.itemCount) ? Math.trunc(record.itemCount) : 0,
  }
}

/**
 * Load the watch state, or an empty one when it is absent, unreadable, or from an
 * unknown format.
 * @param file - absolute snapshot path.
 * @returns `{ state, papers, problem }`; `papers` carries any version-3 index that
 *   is still inside the state file, so it can be migrated into `index.json`.
 */
export async function loadState(file) {
  let text
  try {
    text = await fs.readFile(file, 'utf8')
  } catch (error) {
    if (error !== null && typeof error === 'object' && error.code === 'ENOENT') {
      return { state: emptyState(), papers: null, problem: null }
    }
    return { state: emptyState(), papers: null, problem: `snapshot unreadable: ${String(error?.message ?? error)}` }
  }

  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return { state: emptyState(), papers: null, problem: 'snapshot is not valid JSON; a new baseline was started' }
  }
  if (parsed === null || typeof parsed !== 'object') {
    return { state: emptyState(), papers: null, problem: 'snapshot has no object root; a new baseline was started' }
  }
  if (parsed.version !== STATE_VERSION && parsed.version !== LEGACY_VERSION) {
    return {
      state: emptyState(),
      papers: null,
      problem: `snapshot version ${String(parsed.version)} is not ${STATE_VERSION}; a new baseline was started`,
    }
  }

  const state = emptyState()
  const sources = {}
  const rawSources = parsed.sources !== null && typeof parsed.sources === 'object' ? parsed.sources : {}
  for (const [id, record] of Object.entries(rawSources)) {
    if (record === null || typeof record !== 'object') continue
    sources[id] = normalizeSourceRecord(id, record)
  }

  // A version-3 snapshot still carries the index inline.
  let papers = null
  if (parsed.version === LEGACY_VERSION && parsed.papers !== null && typeof parsed.papers === 'object') {
    papers = {}
    for (const record of Object.values(parsed.papers)) {
      const paper = normalizePaper(record)
      if (paper !== null) papers[paper.key] = paper
    }
  }

  return {
    state: {
      ...state,
      ...parsed,
      version: STATE_VERSION,
      sources,
      papers: undefined,
      events: Array.isArray(parsed.events) ? parsed.events : [],
    },
    papers,
    problem: parsed.version === LEGACY_VERSION ? 'index moved out of the snapshot' : null,
  }
}

/**
 * Write the watch state atomically.
 * @param file - absolute snapshot path.
 * @param state - state to persist.
 */
export async function saveState(file, state) {
  const { papers: _papers, ...rest } = state
  await fs.mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(temp, `${JSON.stringify(rest)}\n`, 'utf8')
  await fs.rename(temp, file)
}

/**
 * Load the paper index, reusing the parsed copy when the file has not changed.
 *
 * The cache is keyed by size and modification time, which is enough to notice
 * every write this process makes and most external ones.
 * @param file - absolute snapshot path.
 * @returns `{ papers, problem }`.
 */
export async function loadIndex(file) {
  const target = indexPath(file)
  let stat
  try {
    stat = await fs.stat(target)
  } catch (error) {
    if (error !== null && typeof error === 'object' && error.code === 'ENOENT') {
      return { papers: {}, problem: null }
    }
    return { papers: {}, problem: `index unreadable: ${String(error?.message ?? error)}` }
  }
  const signature = `${target}:${stat.size}:${stat.mtimeMs}`
  if (indexCache !== null && indexCache.signature === signature) {
    return { papers: indexCache.papers, problem: null }
  }

  let text
  try {
    text = await fs.readFile(target, 'utf8')
  } catch (error) {
    return { papers: {}, problem: `index unreadable: ${String(error?.message ?? error)}` }
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return { papers: {}, problem: 'index is not valid JSON; a new sweep rebuilds it' }
  }
  const papers = {}
  for (const record of Array.isArray(parsed) ? parsed : Object.values(parsed?.papers ?? {})) {
    const paper = normalizePaper(record)
    if (paper !== null) papers[paper.key] = paper
  }
  indexCache = { signature, papers }
  return { papers, problem: null }
}

/**
 * Write the paper index atomically and refresh the cache.
 * @param file - absolute snapshot path.
 * @param papers - keyed paper records.
 */
export async function saveIndex(file, papers) {
  const target = indexPath(file)
  await fs.mkdir(path.dirname(target), { recursive: true })
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(temp, `${JSON.stringify(Object.values(papers))}\n`, 'utf8')
  await fs.rename(temp, target)
  const stat = await fs.stat(target)
  indexCache = { signature: `${target}:${stat.size}:${stat.mtimeMs}`, papers }
}

/**
 * Build the index key of one item: the source plus its stable item id.
 * @param sourceId - owning source.
 * @param itemId - item identity within that source.
 * @returns the key.
 */
export function paperKey(sourceId, itemId) {
  return `${sourceId}\u0000${itemId}`
}

/**
 * Add one item to the index.
 * @param papers - keyed index to mutate.
 * @param sourceId - owning source.
 * @param item - item record from a parser.
 * @param now - detection time.
 * @returns whether the paper is newly indexed.
 */
export function indexPaper(papers, sourceId, item, now) {
  const key = paperKey(sourceId, item.id)
  const existing = papers[key]
  papers[key] = {
    key,
    sourceId,
    id: item.id,
    title: item.title,
    authors: item.authors ?? '',
    pages: item.pages ?? '',
    abstract: (item.abstract ?? '').slice(0, ABSTRACT_LIMIT),
    url: item.url ?? null,
    pdf: item.pdf ?? null,
    publishedAt: item.publishedAt ?? null,
    container: item.container ?? '',
    volume: item.volume ?? '',
    firstSeenAt: existing?.firstSeenAt ?? now,
  }
  return existing === undefined
}

/**
 * Drop the oldest indexed papers beyond the configured limit.
 * @param papers - keyed index to prune.
 * @param limit - maximum indexed papers.
 * @returns how many were dropped.
 */
export function pruneIndex(papers, limit) {
  const keys = Object.keys(papers)
  if (keys.length <= limit) return 0
  const ordered = keys
    .map((key) => ({ key, at: papers[key].firstSeenAt ?? '' }))
    .sort((left, right) => (left.at < right.at ? -1 : left.at > right.at ? 1 : 0))
  let dropped = 0
  for (const entry of ordered.slice(0, keys.length - limit)) {
    delete papers[entry.key]
    dropped += 1
  }
  return dropped
}
