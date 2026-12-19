/**
 * The user-editable source list.
 *
 * The plugin's YAML row is a deployment default; the panel lets the reader add and
 * remove sites at runtime. Those edits are stored as one plain JSON file beside the
 * snapshot rather than by rewriting the profile patch: the plugin owns this list,
 * and writing it must not restart the plugin or touch a file the profile owns.
 *
 * The file holds the same raw entries a `sources:` patch row accepts, so the two
 * paths share one normalizer and one validator.
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { normalizeSource } from './sources.js'

/** File name of the user-managed list, beside the snapshot. */
const SOURCE_FILE = 'sources.json'

/**
 * Path of the user-managed source list.
 * @param snapshotFile - absolute path of the state snapshot.
 * @returns absolute path of the source file.
 */
export function sourceFile(snapshotFile) {
  return path.join(path.dirname(snapshotFile), SOURCE_FILE)
}

/**
 * Validate a candidate source list.
 * @param entries - raw entries, as a `sources:` row would carry them.
 * @param defaults - plugin defaults (PMLR window, extra volumes).
 * @returns `{ sources }`, or `{ error }` naming every problem.
 */
export function validateSources(entries, defaults) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { error: '至少保留一个监测源（at least one source is required）' }
  }
  const sources = []
  const problems = []
  entries.forEach((entry, index) => {
    const normalized = normalizeSource(entry, defaults, index)
    if (normalized.error !== undefined) {
      problems.push(normalized.error)
      return
    }
    if (sources.some((source) => source.id === normalized.source.id)) {
      problems.push(`${normalized.source.id}: 重复的来源 id（duplicate source id）`)
      return
    }
    if (normalized.source.issns && sources.some(s => s.issns?.some(n => normalized.source.issns.includes(n)))) {
      problems.push(normalized.source.issn + ' · 已添加该期刊 (journal already monitored)')
      return
    }
    sources.push(normalized.source)
  })
  if (problems.length > 0) return { error: problems.join('; ') }
  return { sources }
}

/**
 * Project normalized sources back to the raw entries a config row accepts.
 * @param sources - normalized source descriptions.
 * @returns raw entries.
 */
export function rawSources(sources) {
  return sources.map((source) => {
    if (['dblp', 'journal', 'conference', 'cvf', 'review-catalog'].includes(source.kind)) return { ...source }
    if (source.kind === 'pmlr') {
      return {
        id: source.id,
        kind: 'pmlr',
        title: source.title,
        url: source.url,
        recentVolumes: source.recentVolumes,
        ...source.seriesKey ? { seriesKey: source.seriesKey } : {},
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
 * Load the user-managed source list.
 * @param snapshotFile - absolute path of the state snapshot.
 * @param defaults - plugin defaults.
 * @returns `{ entries }` when the file exists, otherwise `{ entries: null }`; a
 *   file that exists but does not parse reports `{ error }` and is left alone.
 */
export async function loadUserSources(snapshotFile, defaults) {
  let text
  try {
    text = await fs.readFile(sourceFile(snapshotFile), 'utf8')
  } catch (error) {
    if (error !== null && typeof error === 'object' && error.code === 'ENOENT') return { entries: null }
    return { entries: null, error: `无法读取来源列表：${String(error?.message ?? error)}` }
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return { entries: null, error: '来源列表不是合法 JSON，已忽略（sources.json is not valid JSON）' }
  }
  const entries = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.sources) ? parsed.sources : null
  if (entries === null) return { entries: null, error: '来源列表格式不对，已忽略（sources.json has no source array）' }
  const validated = validateSources(entries, defaults)
  if (validated.error !== undefined) return { entries: null, error: `来源列表未通过校验，已忽略：${validated.error}` }
  return { entries }
}

/**
 * Replace the user-managed source list atomically.
 * @param snapshotFile - absolute path of the state snapshot.
 * @param entries - raw source entries to store.
 */
export async function saveUserSources(snapshotFile, entries) {
  const file = sourceFile(snapshotFile)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(temp, `${JSON.stringify({ sources: entries }, null, 2)}\n`, 'utf8')
  await fs.rename(temp, file)
}

/**
 * Delete the user-managed list, returning the plugin to its configured sources.
 * @param snapshotFile - absolute path of the state snapshot.
 */
export async function clearUserSources(snapshotFile) {
  await fs.rm(sourceFile(snapshotFile), { force: true })
}
