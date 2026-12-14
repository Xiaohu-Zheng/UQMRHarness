/**
 * The pending-archive store.
 *
 * A separate file beside the snapshot and the index, because a pending entry is a
 * decision record rather than watch state: it holds the paper as it was when judged
 * (the index may later drop it under its cap), the verdict and its reasons, and who
 * asked for it. Entries survive index pruning.
 *
 * The store only ever grows by an explicit user action. Nothing here writes to the
 * UQMRLab repository.
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'

/** Bumped when the stored shape changes incompatibly. */
export const PENDING_VERSION = 1

/** Ceiling on retained entries; the oldest non-kept entry is dropped beyond it. */
export const PENDING_LIMIT = 2000

/** The pending file that sits beside `state.json`. */
export function pendingFile(statePath) {
  return path.join(path.dirname(statePath), 'pending-archive.json')
}

/** Normalize one entry read from disk. */
function normaliseEntry(raw) {
  if (raw === null || typeof raw !== 'object') return null
  if (typeof raw.key !== 'string' || raw.key.length === 0) return null
  const verdict = raw.verdict !== null && typeof raw.verdict === 'object' ? raw.verdict : {}
  return {
    key: raw.key,
    // The paper is copied, not referenced: the index can prune it later.
    title: typeof raw.title === 'string' ? raw.title : '',
    authors: typeof raw.authors === 'string' ? raw.authors : '',
    abstract: typeof raw.abstract === 'string' ? raw.abstract : '',
    url: typeof raw.url === 'string' ? raw.url : null,
    pdf: typeof raw.pdf === 'string' ? raw.pdf : null,
    container: typeof raw.container === 'string' ? raw.container : '',
    volume: typeof raw.volume === 'string' ? raw.volume : '',
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : null,
    sourceId: typeof raw.sourceId === 'string' ? raw.sourceId : 'pmlr',
    verdict: {
      method: verdict.method === 'model' ? 'model' : 'offline',
      worthArchiving: verdict.worthArchiving === true,
      confidence: Number.isFinite(verdict.confidence) ? verdict.confidence : 0,
      primary: typeof verdict.primary === 'string' ? verdict.primary : null,
      secondary: Array.isArray(verdict.secondary) ? verdict.secondary.filter((item) => typeof item === 'string') : [],
      reasons: Array.isArray(verdict.reasons) ? verdict.reasons.filter((item) => typeof item === 'string') : [],
      keywords: Array.isArray(verdict.keywords) ? verdict.keywords.filter((item) => typeof item === 'string') : [],
    },
    category: typeof raw.category === 'string' ? raw.category : (typeof verdict.primary === 'string' ? verdict.primary : null),
    note: typeof raw.note === 'string' ? raw.note : null,
    addedAt: typeof raw.addedAt === 'string' ? raw.addedAt : new Date(0).toISOString(),
    // A user can mark an entry as already transferred to the library.
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null,
    // When the user approved the entry's ArchReproPlan file. Any later plan
    // edit clears it again (the write route in index.js owns that rule).
    planApprovedAt: typeof raw.planApprovedAt === 'string' ? raw.planApprovedAt : null,
  }
}

/**
 * Read the pending store.
 * @param statePath - the plugin's snapshot path.
 * @returns `{ entries, problem }`; a missing file is an empty store, not an error.
 */
export async function loadPending(statePath) {
  try {
    const text = await fs.readFile(pendingFile(statePath), 'utf8')
    const parsed = JSON.parse(text)
    if (parsed === null || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) {
      return { entries: [], problem: '待归档文件格式不正确，已按空列表处理。' }
    }
    const entries = parsed.entries.map(normaliseEntry).filter((entry) => entry !== null)
    return { entries, problem: null }
  } catch (error) {
    if (error?.code === 'ENOENT') return { entries: [], problem: null }
    return { entries: [], problem: `待归档文件无法读取：${String(error?.message ?? error)}` }
  }
}

/** Write the store atomically, so an interrupted write cannot truncate it. */
export async function savePending(statePath, entries) {
  const file = pendingFile(statePath)
  const body = JSON.stringify({ version: PENDING_VERSION, entries }, null, 0)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  await fs.writeFile(temp, body, 'utf8')
  await fs.rename(temp, file)
}

/**
 * Add one paper to the store.
 *
 * Adding a paper that is already pending updates its verdict instead of creating a
 * duplicate: the same paper judged twice should not appear twice.
 * @param statePath - snapshot path.
 * @param paper - the paper as judged.
 * @param verdict - analysis result.
 * @param options - `category` override, `note`, `now`, `keepExisting`.
 * @returns `{ entries, added, entry }`.
 */
export async function addPending(statePath, paper, verdict, options = {}) {
  const { entries } = await loadPending(statePath)
  const key = String(paper.key ?? paper.id ?? paper.title)
  const now = options.now ?? new Date().toISOString()
  const existing = entries.find((entry) => entry.key === key)

  // Re-judging the same paper can reach a different conclusion from one call to the
  // next. When a caller has nothing new to say about it, the recorded decision stands:
  // the reader already approved those reasons, and the queue is a decision log rather
  // than a cache of the latest model output.
  if (existing !== undefined && options.keepExisting !== false) {
    return { entries, added: false, entry: existing, kept: true }
  }

  const entry = normaliseEntry({
    ...paper,
    key,
    verdict,
    category: options.category ?? verdict.primary ?? null,
    note: options.note ?? null,
    addedAt: existing?.addedAt ?? now,
    exportedAt: existing?.exportedAt ?? null,
    // A re-recorded judgement replaces the reasons the reader saw, so a plan
    // approval from the old text no longer applies.
    planApprovedAt: null,
  })

  // A caller that insists on re-recording (keepExisting: false) replaces the entry
  // in place; otherwise this is a new paper.
  const next = existing === undefined
    ? [entry, ...entries]
    : entries.map((current) => (current.key === key ? entry : current))

  // The cap drops the oldest entry that was never exported, and falls back to the
  // oldest entry at all when every one of them has been — otherwise a fully
  // exported store could grow without bound.
  while (next.length > PENDING_LIMIT) {
    const unexported = next.map((current) => current.exportedAt === null)
    const index = unexported.lastIndexOf(true)
    if (index >= 0) {
      next.splice(index, 1)
      continue
    }
    next.pop()
  }

  await savePending(statePath, next)
  return { entries: next, added: existing === undefined, entry }
}

/**
 * Remove one entry by key.
 * @returns `{ entries, removed }`.
 */
export async function removePending(statePath, key) {
  const { entries } = await loadPending(statePath)
  const next = entries.filter((entry) => entry.key !== key)
  await savePending(statePath, next)
  return { entries: next, removed: entries.length !== next.length }
}

/**
 * Render the store as the Markdown the library's own docs use.
 *
 * The library documents each algorithm with a `## References` section, so the
 * export groups by the category path it would be filed under.
 * @param entries - pending entries.
 * @param options - `onlyNew` to skip already-exported entries.
 * @returns a Markdown document.
 */
export function renderPendingMarkdown(entries, options = {}) {
  const list = options.onlyNew === true ? entries.filter((entry) => entry.exportedAt === null) : entries
  if (list.length === 0) return '# 待归档论文\n\n（没有待归档条目）\n'

  const byCategory = new Map()
  for (const entry of list) {
    const category = entry.category ?? '未分类'
    if (!byCategory.has(category)) byCategory.set(category, [])
    byCategory.get(category).push(entry)
  }

  const lines = [
    '# 待归档论文',
    '',
    `导出时间：${new Date().toISOString()}`,
    `条目数：${list.length}`,
    '',
    '> 本文件由论文监测插件生成，等待并入 UQMRLab 算法库的对应子类。',
    '',
  ]
  for (const [category, items] of [...byCategory.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(`## ${category}`, '')
    for (const entry of items) {
      lines.push(`### ${entry.title}`)
      lines.push('')
      if (entry.authors) lines.push(`- 作者：${entry.authors}`)
      if (entry.container) lines.push(`- 会议/卷：${entry.container}`)
      if (entry.publishedAt) lines.push(`- 发表：${entry.publishedAt}`)
      if (entry.url) lines.push(`- 链接：${entry.url}`)
      if (entry.pdf) lines.push(`- PDF：${entry.pdf}`)
      lines.push(`- 判定：${entry.verdict.method === 'model' ? '模型分析' : '主题词打分'}`
        + `，置信度 ${entry.verdict.confidence.toFixed(2)}`)
      if (entry.verdict.reasons.length > 0) lines.push(`- 理由：${entry.verdict.reasons.join(' ')}`)
      if (entry.note) lines.push(`- 备注：${entry.note}`)
      lines.push('')
    }
  }
  return `${lines.join('\n')}\n`
}

/** Mark every listed key as exported. */
export async function markExported(statePath, keys, now = new Date().toISOString()) {
  const { entries } = await loadPending(statePath)
  const set = new Set(keys)
  const next = entries.map((entry) => (set.has(entry.key) ? { ...entry, exportedAt: now } : entry))
  await savePending(statePath, next)
  return { entries: next, marked: next.filter((entry) => set.has(entry.key)).length }
}

/**
 * Record or clear one entry's ArchReproPlan approval. The five-step execution
 * task is only offered while the stamp is present.
 * @param statePath - snapshot path.
 * @param key - the pending entry key.
 * @param approved - true stamps `planApprovedAt`, false clears it.
 * @param now - approval timestamp.
 * @returns `{ entries, changed }`; `changed` is false when the key is unknown.
 */
export async function setPlanApproved(statePath, key, approved, now = new Date().toISOString()) {
  const { entries } = await loadPending(statePath)
  let changed = false
  const next = entries.map((entry) => {
    if (entry.key !== key) return entry
    changed = true
    return { ...entry, planApprovedAt: approved === true ? now : null }
  })
  if (changed) await savePending(statePath, next)
  return { entries: next, changed }
}

/** Windows-illegal and control characters fold to a dash in plan file names. */
const PLAN_NAME_ILLEGAL = /[\\/:*?"<>|\u0000-\u001f]/g

/** Name ceiling in characters, leaving headroom under the 255-character limit. */
const PLAN_NAME_MAX = 180

/** Sanitize one segment of a plan file name: fold illegal characters to dashes, collapse dash runs, drop a trailing run of spaces or dots. */
function planSegment(text) {
  return String(text ?? '')
    .replace(PLAN_NAME_ILLEGAL, '-')
    .replace(/-{2,}/g, '-')
    .replace(/[\s.]+$/, '')
}

/**
 * The ArchReproPlan file name for one pending entry: the entry key, the paper
 * title, and the venue joined with ' - ', so a directory listing reads like a
 * bibliography line. The server derives the name from the stored entry, so a
 * client can never choose the file it writes.
 * @param entry - the pending-archive entry.
 * @returns a sanitized file name ending in `.md`.
 */
export function planFileNameFor(entry) {
  const parts = [planSegment(entry?.key), planSegment(entry?.title), planSegment(entry?.container)]
    .filter((part) => part.length > 0)
  let name = parts.join(' - ')
  if (name.length > PLAN_NAME_MAX) name = name.slice(0, PLAN_NAME_MAX).replace(/[\s-]+$/, '')
  return `${name}.md`
}