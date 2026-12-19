/**
 * The `paperLibrary` service — host half of the paper-management plugin.
 *
 * One class owns the whole surface: the SQLite-backed library domain (papers
 * and the A-track dictionaries), dedup on insert, the PDF file layer under
 * the two-track `pdfRoot`, the model tool (`paper_library`), and the JSON
 * routes the panel reads. The paper-watch panel saves interesting papers
 * here through the same service (resolved lazily with `ctx.get`), which is
 * why every method returns structured results — `duplicated` is a marker for
 * the caller to render, not an error.
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { downloadPdf, pdfCandidates, webUrl } from './pdf.js'
import { openCopies, readContact, setContact, literature } from './literature.js'
import { exportPdfs } from './remote-pdf.js'
import { PLAN_LIMIT, readLibraryPlan, saveLibraryPlan } from './plan.js'
import { Service } from '@deepseek-ai/cordis'
import s from '@deepseek-ai/schemastery'
import { CATEGORIES, DIRECTIONS } from '@deepseek-ai/dsh-paper-taxonomy'
import {
  ARCHIVE_STATUSES, CATEGORY_MAX_DEPTH, CATEGORY_NAME_MAX, CATEGORY_TREES, DICT_KIND_ACTIVE,
  PAPER_SOURCES, TITLE_MAX,
  categoryKey, dictKey, newCategoryId, newPaperId, normalizeTitle, paperKey, paperLibraryDomainSpec,
} from './spec.js'
import {
  loadUserSettings, resolvePdfRoot, resolvePreviousPdfRoot, saveUserSettings,
} from './store.js'

/** Routes owned by this plugin. */
const ROUTE_STATE = '/paper-management/state'
const ROUTE_PAPERS = '/paper-management/papers'
const ROUTE_PAPER = '/paper-management/paper'
const ROUTE_DICTS = '/paper-management/dicts'
const ROUTE_TREE = '/paper-management/tree'
const ROUTE_PAPER_CATEGORY = '/paper-management/paper-category'
const ROUTE_SETTINGS = '/paper-management/settings'
const ROUTE_TAXONOMY = '/paper-management/taxonomy'
const ROUTE_EVENTS = '/paper-management/events'
const ROUTE_PDF = '/paper-management/pdf'
const ROUTE_MIGRATE = '/paper-management/settings/migrate-pdfs'

/** Largest one page/list may ask for; the panel pages at this size. */
const MAX_PAGE_SIZE = 200
/** Idle keepalive between SSE heartbeat comments. */
const SSE_HEARTBEAT_MS = 30000
/** Largest PDF upload accepted in one request body. */
const PDF_MAX_BYTES = 64 * 1024 * 1024
/** The stored PDF file name for one paper: flat, `<paperId>.pdf`. */
const pdfFileName = (paperId) => `${paperId}.pdf`

/**
 * Trim a text field down to its cap.
 * @param value - raw input.
 * @param max - longest accepted length.
 * @returns the cleaned text, or `''` when the input is not a string.
 */
function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/**
 * Clean one string-list field: keep non-empty trimmed strings within caps.
 * @param value - raw input.
 * @returns the cleaned list.
 */
function cleanList(value) {
  if (!Array.isArray(value)) return []
  const items = value
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .map((item) => item.slice(0, 200))
  return [...new Set(items)].slice(0, 100)
}

/**
 * Coerce one page bound into a usable integer.
 * @param value - raw input.
 * @param fallback - value when the input is not a finite number.
 * @returns the truncated number.
 */
function toInt(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.trunc(n) : fallback
}

/**
 * Clamp one page bound into the accepted range.
 * @param value - raw input.
 * @param min - lower bound.
 * @param max - upper bound.
 * @returns the clamped integer.
 */
function clampInt(value, min, max) {
  return Math.min(max, Math.max(min, toInt(value, min)))
}

/**
 * Display order of category nodes within one level: stored position first,
 * then arrival time, then id.
 * @param left - one node.
 * @param right - the other node.
 * @returns a stable sort order.
 */
function categoryOrder(left, right) {
  return left.position - right.position
    || left.createdAt - right.createdAt
    || (left.id < right.id ? -1 : 1)
}

/**
 * Validate and clean one paper input against the stored-document fields.
 * Unknown fields are ignored; `id`, timestamps, and (on update) `sourceRef`
 * are never taken from input.
 * @param raw - the JSON object to clean.
 * @param options - whether the title is required and whether `sourceRef` is
 *   accepted (`false` on update: the entry's origin is fixed at creation).
 * @returns `{ value }` with only the provided fields, or `{ error }`.
 */
function cleanPaperInput(raw, { requireTitle = true, withSourceRef = true } = {}) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'paper input must be a JSON object' }
  }
  const value = {}
  if (raw.title !== undefined || requireTitle) {
    const title = cleanText(raw.title, TITLE_MAX)
    if (title === '') return { error: 'title-required' }
    value.title = title
  }
  if (raw.link !== undefined) value.link = cleanText(raw.link, 2000)
  if (raw.pdfPath !== undefined) value.pdfPath = cleanText(raw.pdfPath, 300)
  if (raw.codeLink !== undefined) value.codeLink = cleanText(raw.codeLink, 2000)
  if (raw.direction !== undefined) value.direction = cleanText(raw.direction, 100)
  if (raw.taxonomyRef !== undefined) value.taxonomyRef = cleanText(raw.taxonomyRef, 300)
  if (raw.abstract !== undefined) value.abstract = cleanText(raw.abstract, 20000)
  if (raw.notes !== undefined) value.notes = cleanText(raw.notes, 20000)
  if (raw.publicationDate !== undefined) value.publicationDate = cleanText(raw.publicationDate, 40)
  if (raw.keywords !== undefined) value.keywords = cleanList(raw.keywords)
  if (raw.authors !== undefined) value.authors = cleanList(raw.authors)
  if (withSourceRef && raw.sourceRef !== undefined) value.sourceRef = cleanText(raw.sourceRef, 300)
  if (raw.source !== undefined) {
    if (!PAPER_SOURCES.includes(raw.source)) {
      return { error: `source must be one of ${PAPER_SOURCES.join('|')}` }
    }
    value.source = raw.source
  }
  if (raw.archiveStatus !== undefined) {
    if (!ARCHIVE_STATUSES.includes(raw.archiveStatus)) {
      return { error: `archiveStatus must be one of ${ARCHIVE_STATUSES.join('|')}` }
    }
    value.archiveStatus = raw.archiveStatus
  }
  // Category attachments are validated against the stored nodes by the
  // service (cleanCategoryIds), not here — this is a pure function.
  if (raw.categoryIds !== undefined) value.categoryIds = raw.categoryIds
  return { value }
}

/**
 * Read one request body as raw bytes, up to the upload cap.
 *
 * The named routes hand each handler the raw Node req/res pair, so binary
 * uploads stream exactly like the JSON bodies already do — chunked `data`
 * events aggregated into one Buffer, oversize rejected mid-stream.
 * @param req - the incoming request.
 * @param maxBytes - the largest accepted body.
 * @returns `{ value }` with the Buffer, or `{ error }`.
 */
function readBinaryBody(req, maxBytes) {
  return new Promise((resolve) => {
    const chunks = []
    let size = 0
    let failure = null
    req.on('data', (chunk) => {
      if (failure !== null) return
      size += chunk.length
      if (size > maxBytes) {
        failure = 'payload-too-large'
        req.resume()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      resolve(failure === null ? { value: Buffer.concat(chunks) } : { error: failure })
    })
    req.on('error', () => resolve({ error: 'request-stream-failed' }))
  })
}

/**
 * Join one stored `pdfPath` onto a PDF root, refusing anything that escapes
 * the root (absolute entries, `..` climbs) so a stored path can never point
 * outside the storage area.
 * @param root - the PDF root in effect.
 * @param pdfPath - the stored relative path.
 * @returns the absolute file path, or `null` when the entry escapes.
 */
function pdfFilePath(root, pdfPath) {
  const base = path.resolve(root)
  const full = path.resolve(base, pdfPath)
  return full !== base && full.startsWith(`${base}${path.sep}`) ? full : null
}

/**
 * The paper library service.
 */
export class PaperLibraryService extends Service {
  static inject = ['storageDomain', 'tools', 'webServer']

  /** `pdfRoot` is optional: unset means the plugin-data default. */
  static Config = s.object({
    pdfRoot: s.string(),
  })

  /** The papers table once the domain is open. */
  papers
  /** The A-track dictionary table once the domain is open. */
  dicts
  /** The category-tree table once the domain is open. */
  categories

  /** Explicitly configured PDF root, `''` when unset. */
  pdfRootConfigured
  /** Largest PDF upload accepted; an instance field so tests can shrink it. */
  pdfMaxBytes
  /** Response objects of the open panel event streams. */
  sseClients
  /** Heartbeat interval handle, `null` when stopped. */
  heartbeatTimer

  /**
   * @param ctx - host context carrying the domain, tools, and web server.
   * @param config - validated plugin config.
   */
  constructor(ctx, config) {
    super(ctx, 'paperLibrary')
    this.pdfRootConfigured = cleanText(config?.pdfRoot, 2000)
    this.pdfMaxBytes = PDF_MAX_BYTES
    this.sseClients = new Set()
    this.heartbeatTimer = null
  }

  /** Open the library domain, then register the tool and the panel routes. */
  async [Service.init]() {
    const domain = await this.ctx.storageDomain.open(paperLibraryDomainSpec)
    this.ctx.effect(() => async () => {
      this.stopHeartbeat()
      for (const res of this.sseClients) res.end()
      this.sseClients.clear()
      await domain.close()
    }, 'paper-management.domainClose')
    this.papers = domain.table('papers')
    this.dicts = domain.table('dicts')
    this.categories = domain.table('categories')
    await this.ensureCategorySeed()
    // Retired dictionary kind: stale algorithm entries left by older media
    // would inflate the state count and keep answering the dicts routes.
    for (const entry of this.dictEntries()) {
      if (entry.kind === 'algorithm') await this.dicts.delete(dictKey(entry.kind, entry.name))
    }
    this.registerTools()
    this.registerRoutes()
    this.startHeartbeat()
  }

  // ── library operations ────────────────────────────────────────────────

  /**
   * Panel/summary state: record counts and the PDF root in effect.
   * @returns the state snapshot.
   */
  async state() {
    const { settings, problem } = await this.loadSettings()
    const resolved = resolvePdfRoot(this.pdfRootConfigured, settings)
    return {
      paperCount: this.requirePapers().size,
      dictCount: this.requireDicts().size,
      pdfRoot: resolved.root,
      pdfRootSource: resolved.source,
      problem,
    }
  }

  /**
   * Add one paper. A duplicate (same `sourceRef`, or the same normalized
   * title) is reported back instead of being written, unless `force` — the
   * caller decides what the user sees.
   * @param input - paper fields (`title` required).
   * @param options - `force: true` skips the duplicate check.
   * @returns `{ status: 'added', paper }`, `{ status: 'duplicated', field, existing }`,
   *   or `{ error }` for malformed input.
   */
  async addPaper(input, { force = false, pdfUrl, planFile = '', cachePdf = false } = {}) {
    const cleaned = cleanPaperInput(input)
    if (cleaned.error !== undefined) return cleaned
    const now = Date.now()
    const explicitIds = this.cleanCategoryIds(cleaned.value.categoryIds)
    const doc = {
      id: newPaperId(now),
      title: cleaned.value.title,
      link: '', pdfPath: '', codeLink: '', direction: '',
      taxonomyRef: '', abstract: '', keywords: [], authors: [], publicationDate: '',
      createdAt: now, updatedAt: now,
      source: 'manual', sourceRef: '', archiveStatus: 'none', notes: '',
      categoryIds: [],
      ...cleaned.value,
      pdfUrl: webUrl(pdfUrl), planFile, planApproval: '',
    }
    if (cachePdf) doc.pdfPath = ''
    // Explicit attachments win; otherwise the A/B-track fields seed the
    // initial ones by name (the watch/save path), unmatched fields attach
    // nothing and the paper shows as uncategorized.
    doc.categoryIds = explicitIds ?? this.matchTreeCategories(doc)
    const duplicate = this.findDuplicate(doc, '')
    if (duplicate !== null && !force) {
      return { status: 'duplicated', field: duplicate.field, existing: duplicate.paper }
    }
    await this.requirePapers().put(paperKey(doc.id), doc)
    let dictAdded = false
    dictAdded = (await this.ensureDict('direction', doc.direction)) || dictAdded
    this.broadcast({ kind: 'papers' })
    if (dictAdded) this.broadcast({ kind: 'dicts' })
    if (cachePdf) {
      // The library commit must survive a broken URL, timeout or unwritable root.
      const { local, pdfError } = await this.ensurePdf(doc)
      return { status: 'added', paper: this.getPaper(doc.id) ?? doc, pdfStatus: local ? 'saved' : 'unavailable', pdfError }
    }
    return { status: 'added', paper: doc }
  }

  /**
   * List papers, newest change first, with optional filters, a whole-string
   * search, and one page window. The category filters come in three forms:
   * a node id (the paper attaches to that node or any descendant), a tree
   * name with `uncategorized` (the paper attaches to nothing in that tree),
   * or a tree name with `tree` (the paper attaches to anything in it).
   * @param query - filters, search text, and the page window.
   * @returns `{ total, papers }` — total is the filtered count before paging.
   */
  listPapers({ query = '', direction = '', source = '', taxonomyRef = '', category = '', uncategorized = '', tree = '', offset = 0, limit = 50 } = {}) {
    const words = String(query).toLowerCase().split(/\s+/).filter((word) => word !== '')
    const dirFilter = String(direction)
    const sourceFilter = String(source)
    const taxonomyFilter = String(taxonomyRef)
    let subtreeIds = null
    let uncategorizedIds = null
    let treeIds = null
    if (String(category) !== '') {
      const root = this.requireCategories().get(categoryKey(String(category)))
      if (root === undefined) return { total: 0, papers: [] }
      subtreeIds = new Set([root.id, ...this.descendantIdsOf(root.id)])
    } else if (String(uncategorized) !== '') {
      if (!CATEGORY_TREES.includes(String(uncategorized))) return { total: 0, papers: [] }
      uncategorizedIds = new Set(
        this.categoryDocs().filter((node) => node.tree === String(uncategorized)).map((node) => node.id),
      )
    } else if (String(tree) !== '') {
      if (!CATEGORY_TREES.includes(String(tree))) return { total: 0, papers: [] }
      treeIds = new Set(
        this.categoryDocs().filter((node) => node.tree === String(tree)).map((node) => node.id),
      )
    }
    const all = this.paperDocs()
      .sort((left, right) => right.updatedAt - left.updatedAt)
    const filtered = all.filter((doc) => {
      if (dirFilter !== '' && doc.direction !== dirFilter) return false
      if (sourceFilter !== '' && doc.source !== sourceFilter) return false
      if (taxonomyFilter !== '' && doc.taxonomyRef !== taxonomyFilter) return false
      if (subtreeIds !== null && !(doc.categoryIds ?? []).some((id) => subtreeIds.has(id))) return false
      if (uncategorizedIds !== null
        && (doc.categoryIds ?? []).some((id) => uncategorizedIds.has(id))) return false
      if (treeIds !== null && !(doc.categoryIds ?? []).some((id) => treeIds.has(id))) return false
      if (words.length > 0) {
        const haystack = [
          doc.title, doc.abstract, doc.notes, doc.direction,
          doc.authors.join(' '), doc.keywords.join(' '),
        ].join(' ').toLowerCase()
        if (!words.every((word) => haystack.includes(word))) return false
      }
      return true
    })
    const start = Math.max(0, toInt(offset, 0))
    const size = Math.min(MAX_PAGE_SIZE, Math.max(1, toInt(limit, 50)))
    return { total: filtered.length, papers: filtered.slice(start, start + size) }
  }

  /**
   * Read one paper.
   * @param id - paper id.
   * @returns the stored document, or `undefined` when absent.
   */
  getPaper(id) {
    return this.requirePapers().get(paperKey(String(id)))
  }

  /**
   * Update one paper's editable fields. A changed title or `sourceRef` that
   * would collide with another paper is reported back untouched. A changed
   * direction or `taxonomyRef` without an explicit `categoryIds` list
   * re-derives attachments only in the tree whose field changed.
   * @param id - paper id.
   * @param patch - the fields to replace; omitted fields keep their values.
   * @returns `{ status: 'updated', paper }`, `{ status: 'not-found' }`,
   *   `{ status: 'duplicated', field, existing }`, or `{ error }`.
   */
  async updatePaper(id, patch) {
    const key = paperKey(String(id))
    const existing = this.requirePapers().get(key)
    if (existing === undefined) return { status: 'not-found' }
    const cleaned = cleanPaperInput(patch, { requireTitle: false, withSourceRef: false })
    if (cleaned.error !== undefined) return cleaned
    const changedTrees = new Set()
    if (cleaned.value.direction !== undefined && cleaned.value.direction !== existing.direction) changedTrees.add('mine')
    if (cleaned.value.taxonomyRef !== undefined && cleaned.value.taxonomyRef !== existing.taxonomyRef) changedTrees.add('uqmr')
    if (cleaned.value.categoryIds !== undefined) {
      const explicitIds = this.cleanCategoryIds(cleaned.value.categoryIds)
      // An explicit list replaces the attachments wholesale (an empty list
      // clears them); an absent field keeps them, unless a track field
      // changed above and re-derives them by name as the add path does.
      if (explicitIds === null) delete cleaned.value.categoryIds
      else cleaned.value.categoryIds = explicitIds
    } else if (changedTrees.size) {
      const changed = id => changedTrees.has(this.requireCategories().get(categoryKey(id))?.tree)
      const matched = this.matchTreeCategories({ ...existing, ...cleaned.value })
      cleaned.value.categoryIds = [
        ...(existing.categoryIds ?? []).filter(id => !changed(id)),
        ...matched.filter(changed),
      ]
    }
    const duplicate = this.findDuplicate(
      { title: cleaned.value.title ?? existing.title, sourceRef: existing.sourceRef },
      existing.id,
    )
    if (duplicate !== null) {
      return { status: 'duplicated', field: duplicate.field, existing: duplicate.paper }
    }
    const doc = { ...existing, ...cleaned.value, updatedAt: Date.now() }
    await this.requirePapers().put(key, doc)
    let dictAdded = false
    dictAdded = (await this.ensureDict('direction', doc.direction)) || dictAdded
    this.broadcast({ kind: 'papers' })
    if (dictAdded) this.broadcast({ kind: 'dicts' })
    return { status: 'updated', paper: doc }
  }

  /**
   * Replace one paper's notes; an empty string clears them.
   * @param id - paper id.
   * @param note - the new notes text.
   * @returns `{ status: 'updated', paper }` or `{ status: 'not-found' }`.
   */
  async setPaperNote(id, note) {
    return this.updatePaper(String(id), { notes: typeof note === 'string' ? note : '' })
  }

  /**
   * Remove one paper. The stored `pdfPath` travels with the record; the file
   * layer decides whether the PDF file itself is deleted.
   * @param id - paper id.
   * @returns whether a record was removed.
   */
  async removePaper(id) {
    const removed = await this.requirePapers().delete(paperKey(String(id)))
    if (removed) this.broadcast({ kind: 'papers' })
    return removed
  }

  /**
   * List the A-track dictionary, optionally one kind, name-sorted.
   * @param kind - `'direction'` to filter, or `''` for everything stored.
   * @returns the sorted entries.
   */
  listDicts(kind = '') {
    const wanted = String(kind)
    return this.dictEntries()
      .filter((entry) => wanted === '' || entry.kind === wanted)
      .sort((left, right) => left.kind.localeCompare(right.kind) || left.name.localeCompare(right.name, 'zh'))
  }

  /**
   * Add one dictionary entry; a same-kind duplicate is reported, not written.
   * @param kind - the dictionary kind, `'direction'`.
   * @param name - the entry name.
   * @returns `{ status: 'added', entry }`, `{ status: 'duplicated', entry }`, or `{ error }`.
   */
  async addDict(kind, name) {
    if (kind !== DICT_KIND_ACTIVE) {
      return { error: `kind must be ${DICT_KIND_ACTIVE}` }
    }
    const clean = typeof name === 'string' ? name.trim().slice(0, 200) : ''
    if (clean === '') return { error: 'name-required' }
    const key = dictKey(kind, clean)
    const existing = this.requireDicts().get(key)
    if (existing !== undefined) return { status: 'duplicated', entry: existing }
    const now = Date.now()
    const entry = { kind, name: clean, createdAt: now, updatedAt: now }
    await this.requireDicts().put(key, entry)
    this.broadcast({ kind: 'dicts' })
    return { status: 'added', entry }
  }

  /**
   * Remove one dictionary entry.
   * @param kind - the dictionary kind, `'direction'`.
   * @param name - the entry name.
   * @returns whether an entry was removed.
   */
  async removeDict(kind, name) {
    if (kind !== DICT_KIND_ACTIVE || typeof name !== 'string') return false
    const removed = await this.requireDicts().delete(dictKey(kind, name.trim()))
    if (removed) this.broadcast({ kind: 'dicts' })
    return removed
  }

  /**
   * The shared UQMRLab taxonomy (the B track), served verbatim from the
   * paper-taxonomy package.
   * @returns `{ directions, categories }`.
   */
  taxonomy() {
    return { directions: DIRECTIONS, categories: CATEGORIES }
  }

  /**
   * The PDF-root settings view: what is in effect, where it came from, the
   * configured default behind it, and the root files lived in before the
   * latest change (the source a PDF migration copies from).
   * @returns the settings snapshot.
   */
  async settings() {
    const { settings, problem } = await this.loadSettings()
    const resolved = resolvePdfRoot(this.pdfRootConfigured, settings)
    return {
      pdfRoot: resolved.root,
      pdfRootSource: resolved.source,
      configuredPdfRoot: this.pdfRootConfigured === '' ? null : this.pdfRootConfigured,
      previousPdfRoot: resolvePreviousPdfRoot(settings),
      problem,
    }
  }

  /**
   * Store the user PDF-root override; takes effect on the next read. The
   * root that was in effect is kept as `pdfRootPrevious` so the panel can
   * then offer a migration of the stored files from there.
   * @param value - the new root directory.
   * @returns the effective settings snapshot, or `{ error }`.
   */
  async setPdfRoot(value) {
    const clean = typeof value === 'string' ? value.trim().slice(0, 2000) : ''
    if (clean === '') return { error: 'pdf-root-required' }
    const next = await this.recordPreviousRoot()
    await saveUserSettings({ pdfRoot: clean, pdfRootPrevious: next.previous })
    this.broadcast({ kind: 'settings' })
    return this.settings()
  }

  /**
   * Delete the user PDF-root override, falling back to the configured
   * default. The overridden root is kept as `pdfRootPrevious`, so files
   * stored there can migrate back too.
   * @returns the effective settings snapshot.
   */
  async resetPdfRoot() {
    const next = await this.recordPreviousRoot()
    await saveUserSettings({ pdfRootPrevious: next.previous })
    this.broadcast({ kind: 'settings' })
    return this.settings()
  }

  /**
   * Store one uploaded PDF under the root in effect, flat as
   * `<paperId>.pdf`, and point the paper's `pdfPath` at it. The file is
   * written before the record changes, so a failed write leaves the
   * library untouched.
   * @param paperId - the paper to attach the file to.
   * @param bytes - the PDF bytes.
   * @returns `{ status: 'saved', paper }`, `{ status: 'not-found' }`, or `{ error }`.
   */
  async savePdf(paperId, bytes, { automatic = false } = {}) {
    const doc = this.getPaper(paperId)
    if (doc === undefined) return { status: 'not-found' }
    if (!Buffer.isBuffer(bytes) || bytes.length === 0) return { error: 'pdf-body-required' }
    const { settings } = await this.loadSettings()
    const root = resolvePdfRoot(this.pdfRootConfigured, settings).root
    const name = pdfFileName(doc.id)
    const target = pdfFilePath(root, name)
    if (target === null) return { error: 'pdf-path-invalid' }
    await fs.mkdir(path.dirname(target), { recursive: true })
    // Publish complete files only. An in-flight download must never replace
    // a user's upload. Linking the temporary file fails if the target exists.
    const temporary = target + '.' + randomUUID() + '.tmp'
    try {
      await fs.writeFile(temporary, bytes, { flag: 'wx' })
      if (automatic) {
        try {
          await fs.link(temporary, target)
        } catch (error) {
          if (!['ENOSYS', 'ENOTSUP', 'EPERM'].includes(error.code)) throw error
          await fs.copyFile(temporary, target, fs.constants.COPYFILE_EXCL)
        }
      } else {
        await fs.rename(temporary, target)
      }
    } finally {
      await fs.unlink(temporary).catch(() => {})
    }
    const current = this.getPaper(doc.id)
    if (!current) return { status: 'not-found' }
    const paper = { ...current, pdfPath: name, updatedAt: Date.now() }
    await this.requirePapers().put(paperKey(doc.id), paper)
    this.broadcast({ kind: 'papers' })
    return { status: 'saved', paper }
  }

  /** Resolve only a managed PDF. Check both roots before reaching the network. */
  async localPdf(doc) {
    if (!doc.pdfPath || doc.pdfPath !== pdfFileName(doc.id)) return null
    const { pdfRoot, previousPdfRoot } = await this.settings()
    for (const root of [pdfRoot, previousPdfRoot]) {
      if (!root) continue
      const file = pdfFilePath(root, doc.pdfPath)
      if (!file) continue
      try {
        const stat = await fs.lstat(file)
        if (!stat.isFile() || stat.size > this.pdfMaxBytes) continue
        const handle = await fs.open(file, 'r')
        try {
          const header = Buffer.alloc(5)
          await handle.read(header)
          if (header.toString() === '%PDF-') return file
        } finally {
          await handle.close()
        }
      } catch { /* missing or unreadable: try the previous root */ }
    }
    return null
  }

  downloads = new Map()

  async ensurePdf(doc) {
    const local = await this.localPdf(doc).catch(() => null)
    if (local) return { local }
    if (this.downloads.has(doc.id)) return this.downloads.get(doc.id)
    const task = this.cacheRemotePdf(doc)
      .catch(() => ({ local: null, pdfError: 'storage' }))
      .finally(() => this.downloads.delete(doc.id))
    this.downloads.set(doc.id, task)
    return task
  }

  /** Preview a watch record without adding it to the library or saving a new file. */
  async previewPdf({ key, url, pdf }, signal) {
    const link = webUrl(url)
    const pdfUrl = webUrl(pdf)
    const saved = this.paperDocs().filter(doc => doc.pdfPath && (
      doc.sourceRef === 'watch:' + key || (link && doc.link === link) || (pdfUrl && doc.pdfUrl === pdfUrl)))
    for (const doc of saved) {
      const result = await this.readPdf(doc.id, true).catch(() => null)
      if (result?.status === 'found') return { bytes: result.bytes }
    }
    return this.fetchRemotePdf({ link, pdfUrl }, signal)
  }

  /** Use the same size limits, validation and mirror fallback for previews and saves. */
  async fetchRemotePdf(doc, cancellation) {
    let candidates = pdfCandidates(doc).map(url => ({ url, retryAt: 0 }))
    const direct = new Set(candidates.map(c => c.url))
    const expires = Date.now() + 120000
    const timeout = AbortSignal.timeout(120000)
    const deadline = cancellation ? AbortSignal.any([cancellation, timeout]) : timeout
    let pdfError = candidates.length ? 'network' : 'noSource'
    const tryOpen = async () => {
      const urls = (await openCopies(doc, deadline)).filter(url => !direct.has(url))
      if (urls.length) pdfError = 'network'
      return urls.map(url => ({ url, retryAt: 0 }))
    }
    if (!direct.size) candidates = await tryOpen()
    // Visit every mirror before repeating a transient failure. A publisher's
    // Retry-After applies only to that URL, never to the other sources.
    for (const backoff of [0, 600, 1600]) {
      if (!candidates.length || deadline.aborted) break
      const next = []
      const roundStart = Date.now() + backoff
      for (const { url, retryAt } of candidates.sort((a, b) => a.retryAt - b.retryAt)) {
        const start = Math.max(roundStart, retryAt)
        if (start >= expires || deadline.aborted) break
        try {
          if (start > Date.now()) await delay(start - Date.now(), undefined, { signal: deadline })
          const signal = AbortSignal.any([deadline, AbortSignal.timeout(60000)])
          return { bytes: await downloadPdf(url, this.pdfMaxBytes, signal) }
        } catch (error) {
          if (error.message === 'pdf-too-large') return { pdfError: 'tooLarge' }
          if (['pdf-invalid', 'pdf-incomplete'].includes(error.message)) pdfError = 'invalid'
          if (!['pdf-http', 'pdf-invalid', 'pdf-unavailable', 'private-address'].includes(error.message)) {
            next.push({ url, retryAt: error.retryAt || 0 })
          }
        }
      }
      if (!backoff && direct.size && !deadline.aborted) next.unshift(...await tryOpen())
      candidates = next
    }
    return { pdfError }
  }

  async cacheRemotePdf(doc) {
    const { bytes, pdfError } = await this.fetchRemotePdf(doc)
    if (!bytes) return { local: null, pdfError }
    try {
      await this.savePdf(doc.id, bytes, { automatic: true })
    } catch (error) {
      // A concurrent manual upload may have already published a good copy.
      if (error.code !== 'EEXIST') return { local: null, pdfError: 'storage' }
    }
    const current = this.getPaper(doc.id)
    const local = current && await this.localPdf(current)
    return local ? { local } : { local: null, pdfError: 'storage' }
  }

  /**
   * Read one paper's PDF from the root in effect. A missing file is a
   * structured result, not a silent fallback — the caller decides what the
   * user sees.
   * @param paperId - the paper whose PDF to read.
   * @returns `{ status: 'found', bytes }`, `{ status: 'no-pdf' }`,
   *   `{ status: 'missing', path }`, or `{ error }`.
   */
  async readPdf(paperId, resolved = false) {
    const doc = this.getPaper(paperId)
    if (doc === undefined) return { status: 'not-found' }
    if (typeof doc.pdfPath !== 'string' || doc.pdfPath === '') return { status: 'no-pdf' }
    const { settings } = await this.loadSettings()
    const root = resolvePdfRoot(this.pdfRootConfigured, settings).root
    const target = resolved ? await this.localPdf(doc) : pdfFilePath(root, doc.pdfPath)
    if (target === null) return { error: 'pdf-path-invalid' }
    try {
      return { status: 'found', bytes: await fs.readFile(target) }
    } catch (error) {
      if (error !== null && typeof error === 'object' && error.code === 'ENOENT') {
        return { status: 'missing', path: target }
      }
      return { error: `pdf-read-failed: ${String(error?.message ?? error)}` }
    }
  }

  /**
   * Copy every referenced PDF from the previous root into the root now in
   * effect. The old files stay where they are — a migration is additive and
   * repeatable, and a second run only fills what is still missing.
   * @param options - `from`: override the source root (defaults to the
   *   recorded `pdfRootPrevious`).
   * @returns `{ from, to, moved, skipped, missing }`, or `{ error }`.
   */
  async migratePdfs({ from } = {}) {
    const { settings } = await this.loadSettings()
    const sourceRoot = typeof from === 'string' && from.trim().length > 0
      ? path.resolve(from.trim())
      : resolvePreviousPdfRoot(settings)
    if (sourceRoot === null) return { error: 'no-previous-root' }
    const targetRoot = resolvePdfRoot(this.pdfRootConfigured, settings).root
    const moved = []
    const skipped = []
    const missing = []
    for (const doc of this.paperDocs()) {
      if (typeof doc.pdfPath !== 'string' || doc.pdfPath === '') continue
      const source = pdfFilePath(sourceRoot, doc.pdfPath)
      const target = pdfFilePath(targetRoot, doc.pdfPath)
      if (source === null || target === null) {
        missing.push(doc.pdfPath)
        continue
      }
      let sourceBytes
      try {
        sourceBytes = await fs.readFile(source)
      } catch {
        missing.push(doc.pdfPath)
        continue
      }
      try {
        const existing = await fs.readFile(target)
        if (existing.equals(sourceBytes)) {
          skipped.push(doc.pdfPath)
          continue
        }
      } catch { /* absent target: fall through to the copy */ }
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, sourceBytes)
      moved.push(doc.pdfPath)
    }
    return { from: sourceRoot, to: targetRoot, moved, skipped, missing }
  }

  // ── category trees ────────────────────────────────────────────────────

  /**
   * Seed the UQMR tree once: on the first open of an empty categories
   * table, create the official taxonomy skeleton (five direction roots, the
   * 29 sub-categories under them) and attach existing papers whose stored
   * `taxonomyRef` names one of those paths. Later runs keep user edits —
   * detaching or renaming a seeded node is never undone on restart.
   */
  async ensureCategorySeed() {
    if (this.categoryDocs().length > 0) return
    const now = Date.now()
    const pathToId = new Map()
    const nextPosition = new Map()
    const positionFor = (parent) => {
      const value = nextPosition.get(parent) ?? 0
      nextPosition.set(parent, value + 1)
      return value
    }
    const created = []
    for (const direction of DIRECTIONS) {
      const node = {
        id: newCategoryId(now), tree: 'uqmr', parentId: '', name: direction.zh,
        sourcePath: direction.id, position: positionFor(''), createdAt: now, updatedAt: now,
      }
      pathToId.set(direction.id, node.id)
      created.push(node)
    }
    for (const category of CATEGORIES) {
      const parentId = pathToId.get(category.path.slice(0, category.path.indexOf('/')))
      if (parentId === undefined) continue
      const node = {
        id: newCategoryId(now), tree: 'uqmr', parentId, name: category.zh,
        sourcePath: category.path, position: positionFor(parentId), createdAt: now, updatedAt: now,
      }
      pathToId.set(category.path, node.id)
      created.push(node)
    }
    for (const node of created) await this.requireCategories().put(categoryKey(node.id), node)
    // One-time backfill: a stored taxonomyRef naming a seeded path attaches
    // there; attachment bookkeeping keeps the paper's own updatedAt.
    for (const doc of this.paperDocs()) {
      const matched = pathToId.get(doc.taxonomyRef)
      if (matched === undefined) continue
      await this.requirePapers().put(paperKey(doc.id), {
        ...doc, categoryIds: [matched], updatedAt: doc.updatedAt,
      })
    }
  }

  /**
   * One category tree view: its nodes in display order, the number of
   * papers attached to each node (direct attachment only — a parent's count
   * does not include its descendants), the papers attached to nothing in
   * the tree, and the papers attached to anything in it.
   * @param tree - `'mine'` or `'uqmr'`.
   * @returns `{ tree, nodes, counts, uncategorized, mounted }` or `{ error }`.
   */
  tree(tree) {
    if (!CATEGORY_TREES.includes(tree)) {
      return { error: `tree must be one of ${CATEGORY_TREES.join('|')}` }
    }
    const nodes = this.categoryDocs()
      .filter((node) => node.tree === tree)
      .sort(categoryOrder)
    const ownIds = new Set(nodes.map((node) => node.id))
    const counts = new Map()
    let uncategorized = 0
    let mounted = 0
    for (const doc of this.paperDocs()) {
      const own = (doc.categoryIds ?? []).filter((entry) => ownIds.has(entry))
      if (own.length === 0) {
        uncategorized += 1
        continue
      }
      mounted += 1
      for (const entry of own) counts.set(entry, (counts.get(entry) ?? 0) + 1)
    }
    return { tree, nodes, counts: Object.fromEntries(counts), uncategorized, mounted }
  }

  /**
   * Create one category node. A root-level node has an empty `parentId`;
   * otherwise the parent must exist in the same tree. A sibling with the
   * same name is rejected — names distinguish nodes only among siblings.
   * @param input - `{ tree, parentId, name }`; `parentId` `''` means root level.
   * @returns `{ status: 'created', category }` or `{ error }`.
   */
  async createCategory({ tree, parentId = '', name } = {}) {
    if (!CATEGORY_TREES.includes(tree)) {
      return { error: `tree must be one of ${CATEGORY_TREES.join('|')}` }
    }
    const clean = cleanText(name, CATEGORY_NAME_MAX)
    if (clean === '') return { error: 'name-required' }
    let parent = null
    if (String(parentId) !== '') {
      parent = this.requireCategories().get(categoryKey(String(parentId)))
      if (parent === undefined) return { error: 'parent-not-found' }
      if (parent.tree !== tree) return { error: 'parent-tree-mismatch' }
      if (this.categoryDepth(parent) + 1 > CATEGORY_MAX_DEPTH) return { error: 'too-deep' }
    }
    const parentKey = parent === null ? '' : parent.id
    const siblings = this.categoryDocs().filter((node) => node.parentId === parentKey)
    if (siblings.some((node) => node.name === clean)) return { error: 'duplicate-name' }
    const now = Date.now()
    const node = {
      id: newCategoryId(now), tree, parentId: parentKey, name: clean, sourcePath: '',
      position: siblings.length === 0 ? 0 : Math.max(...siblings.map((entry) => entry.position)) + 1,
      createdAt: now, updatedAt: now,
    }
    await this.requireCategories().put(categoryKey(node.id), node)
    this.broadcast({ kind: 'tree' })
    return { status: 'created', category: node }
  }

  /**
   * Rename one category node. Names must stay unique among siblings.
   * @param id - the node id.
   * @param name - the new name.
   * @returns `{ status: 'renamed', category }` or `{ error }`.
   */
  async renameCategory(id, name) {
    const key = categoryKey(String(id))
    const node = this.requireCategories().get(key)
    if (node === undefined) return { error: 'not-found' }
    const clean = cleanText(name, CATEGORY_NAME_MAX)
    if (clean === '') return { error: 'name-required' }
    const clash = this.categoryDocs().some((other) =>
      other.id !== node.id && other.parentId === node.parentId && other.name === clean)
    if (clash) return { error: 'duplicate-name' }
    const updated = { ...node, name: clean, updatedAt: Date.now() }
    await this.requireCategories().put(key, updated)
    this.broadcast({ kind: 'tree' })
    return { status: 'renamed', category: updated }
  }

  /**
   * Move one category node under another parent of the same tree. Moving
   * under the node itself or one of its descendants is rejected as a
   * cycle, as is a move that would push the subtree past the depth cap.
   * @param id - the node id.
   * @param parentId - the new parent (`''` moves to root level).
   * @returns `{ status: 'moved', category }` or `{ error }`.
   */
  async moveCategory(id, parentId) {
    const key = categoryKey(String(id))
    const node = this.requireCategories().get(key)
    if (node === undefined) return { error: 'not-found' }
    const parentKey = String(parentId ?? '')
    if (parentKey !== '') {
      const parent = this.requireCategories().get(categoryKey(parentKey))
      if (parent === undefined) return { error: 'parent-not-found' }
      if (parent.tree !== node.tree) return { error: 'parent-tree-mismatch' }
      // Walk up from the new parent: landing on the moved node is a cycle.
      let walker = parent
      while (walker !== null) {
        if (walker.id === node.id) return { error: 'category-cycle' }
        walker = walker.parentId === ''
          ? null
          : (this.requireCategories().get(categoryKey(walker.parentId)) ?? null)
      }
      if (this.categoryDepth(parent) + this.subtreeHeight(node) > CATEGORY_MAX_DEPTH) {
        return { error: 'too-deep' }
      }
    }
    const siblings = this.categoryDocs().filter((entry) =>
      entry.parentId === parentKey && entry.id !== node.id)
    if (siblings.some((entry) => entry.name === node.name)) return { error: 'duplicate-name' }
    const updated = {
      ...node,
      parentId: parentKey,
      position: siblings.length === 0 ? 0 : Math.max(...siblings.map((entry) => entry.position)) + 1,
      updatedAt: Date.now(),
    }
    await this.requireCategories().put(key, updated)
    this.broadcast({ kind: 'tree' })
    return { status: 'moved', category: updated }
  }

  /**
   * Remove one category node and its whole subtree. Attached papers lose
   * exactly those attachments (bookkeeping only — their `updatedAt` and
   * all content fields stay untouched) and fall back to the tree's
   * uncategorized view.
   * @param id - the node id.
   * @returns `{ status: 'removed', removed, unbound }` or `{ error }`.
   */
  async removeCategory(id) {
    const node = this.requireCategories().get(categoryKey(String(id)))
    if (node === undefined) return { error: 'not-found' }
    const doomed = new Set([node.id, ...this.descendantIdsOf(node.id)])
    let unbound = 0
    for (const doc of this.paperDocs()) {
      const stored = doc.categoryIds ?? []
      const kept = stored.filter((entry) => !doomed.has(entry))
      if (kept.length === stored.length) continue
      await this.requirePapers().put(paperKey(doc.id), {
        ...doc, categoryIds: kept, updatedAt: doc.updatedAt,
      })
      unbound += 1
    }
    for (const entry of doomed) await this.requireCategories().delete(categoryKey(entry))
    this.broadcast({ kind: 'tree' })
    if (unbound > 0) this.broadcast({ kind: 'papers' })
    return { status: 'removed', removed: doomed.size, unbound }
  }

  /**
   * Replace the target tree's memberships in one write, retaining the other
   * tree's current IDs even if the dragged card was loaded before a change.
   * @param paperId - paper to move.
   * @param categoryId - destination node, including custom or parent nodes.
   * @returns the updated paper or an error if either record is missing.
   */
  async movePaper(paperId, categoryId) {
    const key = paperKey(String(paperId))
    const doc = this.requirePapers().get(key)
    if (!doc) return { error: 'not-found' }
    const categories = this.requireCategories()
    const node = categories.get(categoryKey(String(categoryId)))
    if (!node) return { error: 'category-not-found' }
    const ids = doc.categoryIds ?? []
    const kept = ids.filter(id => categories.get(categoryKey(id))?.tree !== node.tree)
    if (kept.length >= 200) return { error: 'too-many-categories' }
    const field = node.tree === 'mine' ? 'direction' : 'taxonomyRef'
    const value = node.tree === 'mine' ? cleanText(node.name, 100) : node.sourcePath
    if (ids.includes(node.id) && ids.length === kept.length + 1 && doc[field] === value) {
      return { status: 'moved', paper: doc }
    }
    const paper = { ...doc, [field]: value, categoryIds: [...kept, node.id], updatedAt: Date.now() }
    await this.requirePapers().put(key, paper)
    this.broadcast({ kind: 'papers' })
    if (node.tree === 'mine' && await this.ensureDict('direction', value)) this.broadcast({ kind: 'dicts' })
    return { status: 'moved', paper }
  }

  /**
   * Attach one paper to one category node. Idempotent: attaching twice
   * reports the already-stored paper.
   * @param paperId - the paper id.
   * @param categoryId - the node id.
   * @returns `{ status: 'attached', paper }` or `{ error }`.
   */
  async attachCategory(paperId, categoryId) {
    const key = paperKey(String(paperId))
    const doc = this.requirePapers().get(key)
    if (doc === undefined) return { error: 'not-found' }
    const node = this.requireCategories().get(categoryKey(String(categoryId)))
    if (node === undefined) return { error: 'category-not-found' }
    const stored = doc.categoryIds ?? []
    if (stored.includes(node.id)) return { status: 'attached', paper: doc }
    const updated = { ...doc, categoryIds: [...stored, node.id], updatedAt: Date.now() }
    await this.requirePapers().put(key, updated)
    this.broadcast({ kind: 'tree' })
    this.broadcast({ kind: 'papers' })
    return { status: 'attached', paper: updated }
  }

  /**
   * Detach one paper from one category node. Idempotent: detaching a paper
   * that is not attached reports the already-stored paper.
   * @param paperId - the paper id.
   * @param categoryId - the node id.
   * @returns `{ status: 'detached', paper }` or `{ error }`.
   */
  async detachCategory(paperId, categoryId) {
    const key = paperKey(String(paperId))
    const doc = this.requirePapers().get(key)
    if (doc === undefined) return { error: 'not-found' }
    const stored = doc.categoryIds ?? []
    const kept = stored.filter((entry) => entry !== String(categoryId))
    if (kept.length === stored.length) return { status: 'detached', paper: doc }
    const updated = { ...doc, categoryIds: kept, updatedAt: Date.now() }
    await this.requirePapers().put(key, updated)
    this.broadcast({ kind: 'tree' })
    this.broadcast({ kind: 'papers' })
    return { status: 'detached', paper: updated }
  }

  /**
   * Derive a paper's initial attachments from its A/B-track fields by
   * name. The UQMR tree matches the stored `taxonomyRef` against the
   * seeded nodes' `sourcePath` (the B-track vocabulary); the mine tree
   * matches a same-named node for the direction. Nothing is created
   * automatically: a paper matching nothing stays uncategorized.
   * @param doc - the cleaned paper about to be stored.
   * @returns the deduplicated attachment ids.
   */
  matchTreeCategories(doc) {
    const matched = []
    const seeded = doc.taxonomyRef === ''
      ? undefined
      : this.categoryDocs().find((node) => node.sourcePath === doc.taxonomyRef)
    if (seeded !== undefined) matched.push(seeded.id)
    const mine = doc.direction === ''
      ? undefined
      : this.categoryDocs()
        .filter((node) => node.tree === 'mine' && node.name === doc.direction)
        .sort(categoryOrder)[0]
    if (mine !== undefined) matched.push(mine.id)
    return [...new Set(matched)]
  }

  // ── internals ─────────────────────────────────────────────────────────

  /** The open papers table, failing loud on a broken lifecycle. */
  requirePapers() {
    if (this.papers === undefined) throw new Error('paper-management: library domain is not initialized')
    return this.papers
  }

  /** The open dictionary table, failing loud on a broken lifecycle. */
  requireDicts() {
    if (this.dicts === undefined) throw new Error('paper-management: library domain is not initialized')
    return this.dicts
  }

  /** The open categories table, failing loud on a broken lifecycle. */
  requireCategories() {
    if (this.categories === undefined) throw new Error('paper-management: library domain is not initialized')
    return this.categories
  }

  /** Snapshot of every stored category node (values of the categories table). */
  categoryDocs() {
    return [...this.requireCategories().entries()].map(([, doc]) => doc)
  }

  /**
   * Every descendant id of one node (excluding the node itself).
   * @param id - the node id.
   * @returns the id set.
   */
  descendantIdsOf(id) {
    const childrenByParent = new Map()
    for (const entry of this.categoryDocs()) {
      const list = childrenByParent.get(entry.parentId) ?? []
      list.push(entry)
      childrenByParent.set(entry.parentId, list)
    }
    const ids = new Set()
    const walk = (parent) => {
      for (const child of childrenByParent.get(parent) ?? []) {
        ids.add(child.id)
        walk(child.id)
      }
    }
    walk(String(id))
    return ids
  }

  /**
   * Depth of one node in its tree: root-level nodes are depth 1.
   * @param node - the node.
   * @returns the depth.
   */
  categoryDepth(node) {
    let depth = 1
    let current = node
    while (current.parentId !== '') {
      current = this.requireCategories().get(categoryKey(current.parentId))
      if (current === undefined) break
      depth += 1
    }
    return depth
  }

  /**
   * Height of the subtree rooted at one node (a lone node is height 1).
   * @param node - the node.
   * @returns the height.
   */
  subtreeHeight(node) {
    const children = this.categoryDocs().filter((other) => other.parentId === node.id)
    if (children.length === 0) return 1
    return 1 + Math.max(...children.map((child) => this.subtreeHeight(child)))
  }

  /**
   * Keep only the ids that name stored category nodes, deduplicated.
   * @param value - raw id list.
   * @returns the validated id list, or `null` when the field was absent.
   */
  cleanCategoryIds(value) {
    if (!Array.isArray(value)) return null
    const ids = value
      .filter((entry) => typeof entry === 'string')
      .map((entry) => entry.trim())
      .filter((entry) => entry !== '')
    const known = new Set(this.categoryDocs().map((node) => node.id))
    return [...new Set(ids.filter((id) => known.has(id)))]
  }

  /** Snapshot of every stored paper document (values of the papers table). */
  paperDocs() {
    return [...this.requirePapers().entries()].map(([, doc]) => doc)
  }

  /** Snapshot of every stored dictionary entry (values of the dicts table). */
  dictEntries() {
    return [...this.requireDicts().entries()].map(([, entry]) => entry)
  }

  /** Load the user-override settings, warning (not failing) on a bad file. */
  async loadSettings() {
    const loaded = await loadUserSettings()
    if (loaded.problem !== null) this.ctx.logger?.warn?.(`paper-management: ${loaded.problem}`)
    return loaded
  }

  /**
   * Resolve the root in effect right now — the value a root change keeps as
   * `pdfRootPrevious` so files can follow the move.
   */
  async recordPreviousRoot() {
    const { settings } = await this.loadSettings()
    return { previous: resolvePdfRoot(this.pdfRootConfigured, settings).root }
  }

  /**
   * Find an existing paper that would collide with the given fields: the
   * same non-empty `sourceRef` first, then the same normalized title.
   * @param candidate - the fields to compare (`title`, optional `sourceRef`).
   * @param excludeId - paper id to ignore (the paper being updated).
   * @returns `{ field, paper }` or `null`.
   */
  findDuplicate(candidate, excludeId) {
    const ref = typeof candidate.sourceRef === 'string' ? candidate.sourceRef : ''
    if (ref !== '') {
      for (const doc of this.paperDocs()) {
        if (doc.sourceRef === ref && doc.id !== excludeId) return { field: 'sourceRef', paper: doc }
      }
    }
    const title = normalizeTitle(candidate.title)
    if (title !== '') {
      for (const doc of this.paperDocs()) {
        if (normalizeTitle(doc.title) === title && doc.id !== excludeId) {
          return { field: 'title', paper: doc }
        }
      }
    }
    return null
  }

  /**
   * Add a dictionary entry only when absent; used to grow the direction
   * dictionary as papers arrive.
   * @param kind - the dictionary kind, `'direction'`.
   * @param rawName - the name from the paper fields.
   * @returns whether an entry was newly added.
   */
  async ensureDict(kind, rawName) {
    const name = cleanText(rawName, 200)
    if (name === '') return false
    if (this.requireDicts().get(dictKey(kind, name)) !== undefined) return false
    const now = Date.now()
    await this.requireDicts().put(dictKey(kind, name), { kind, name, createdAt: now, updatedAt: now })
    return true
  }

  /**
   * Push one notice to every open panel event stream.
   * @param event - the notice (`{ kind: 'papers' | 'dicts' | 'settings' | 'tree' }`).
   */
  broadcast(event) {
    if (this.sseClients.size === 0) return
    const frame = `data: ${JSON.stringify(event)}\n\n`
    for (const res of this.sseClients) res.write(frame)
  }

  /** Start the SSE keepalive; comments keep idle intermediaries from cutting the stream. */
  startHeartbeat() {
    this.stopHeartbeat()
    this.heartbeatTimer = setInterval(() => {
      if (this.sseClients.size === 0) return
      for (const res of this.sseClients) res.write(': ping\n\n')
    }, SSE_HEARTBEAT_MS)
    this.heartbeatTimer.unref?.()
  }

  /** Stop the SSE keepalive. */
  stopHeartbeat() {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  // ── model tool ────────────────────────────────────────────────────────

  /** Register the `paper_library` tool. */
  registerTools() {
    this.ctx.inject(['tools'], (scoped) => {
      scoped.effect(() => scoped.tools.register({
        name: 'paper_library',
        description: 'Manage the personal paper library: list, search, add, remove papers, edit notes, '
          + 'and show the UQMRLab category taxonomy. Adding a paper that already exists (same source '
          + 'reference or same title) reports the stored copy instead of writing a duplicate; '
          + 'pass force=true to add it anyway. Before looking online for a paper, search the library, '
          + 'then use get. For SSH workspaces use export_pdf to transfer cached Host PDFs over the current '
          + 'SSH connection. Full Access uses a separate one-time transfer confirmation even when ordinary '
          + 'approval prompts are disabled. The transfer creates missing directories and does not require '
          + 'Bash, bwrap or internet access on the server. Call it directly without shell preflight. For the whole library use '
          + 'all=true once, without pagination. Never try to read a Host path on the server.',
        parameters: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: ['list', 'get', 'add', 'remove', 'note', 'search', 'taxonomy', 'export_pdf'],
              description: 'list: page through the library; get: one paper by id; add: insert a paper '
                + '(title required, other fields optional); remove: delete by id; note: replace a paper\'s '
                + 'notes; search: keyword filter over title/abstract/authors/keywords; taxonomy: list the '
                + 'five directions and 29 sub-categories. export_pdf: upload a paper by id or the whole library to an SSH workspace.',
            },
            id: { type: 'string', description: 'Paper id, for get/remove/note/export_pdf.' },
            directory: { type: 'string', description: 'export_pdf: destination within the current SSH workspace, e.g. papers. Created if absent.' },
            all: { type: 'boolean', description: 'export_pdf: true only for an explicit request to transfer the whole library. Mutually exclusive with id.' },
            downloadMissing: { type: 'boolean', description: 'export_pdf: also try downloading missing PDFs on the Host before transfer. Defaults to false.' },
            title: { type: 'string', description: 'Paper title, required for add.' },
            link: { type: 'string', description: 'Abs/page URL, optional for add.' },
            codeLink: { type: 'string', description: 'Code repository URL, optional for add.' },
            direction: { type: 'string', description: 'A-track direction name, optional for add.' },
            taxonomyRef: { type: 'string', description: 'B-track sub-category path from the taxonomy action, optional for add.' },
            abstract: { type: 'string', description: 'Abstract text, optional for add.' },
            keywords: { type: 'array', items: { type: 'string' }, description: 'Keyword list, optional for add.' },
            authors: { type: 'array', items: { type: 'string' }, description: 'Author list, optional for add.' },
            publicationDate: { type: 'string', description: 'Publication date string, optional for add.' },
            sourceRef: { type: 'string', description: 'Stable origin reference (e.g. a monitor item id), optional for add.' },
            note: { type: 'string', description: 'New notes text, for note (empty string clears).' },
            query: { type: 'string', description: 'Search words; every word must match, for list/search.' },
            limit: { type: 'integer', description: 'Maximum entries to show; default 20, maximum 200.' },
            offset: { type: 'integer', description: 'Entries to skip, for paging.' },
            force: { type: 'boolean', description: 'Add even when a duplicate was found; default false.' },
          },
          required: ['action'],
        },
        output: {
          schema: { type: 'string' },
          render(_args, value) {
            return [{ type: 'text', text: String(value) }]
          },
        },
        execute: async (args, exec) => this.executeTool(args, exec),
      }), 'paper-management: paper_library tool')
    })
  }

  /**
   * Run one `paper_library` invocation.
   * @param args - the tool arguments.
   * @param exec - invoking agent and cancellation signal.
   * @returns a Markdown report for the model.
   */
  async executeTool(args, exec) {
    const object = args !== null && typeof args === 'object' ? args : {}
    const action = String(object.action ?? 'list')
    const id = typeof object.id === 'string' ? object.id.trim() : ''
    const limit = clampInt(object.limit, 1, MAX_PAGE_SIZE)

    const remote = !!exec?.agent?.session?.header?.executionWorld
    if (action === 'export_pdf') return exportPdfs(this, object, exec)
    if (action === 'taxonomy') return this.renderTaxonomy()

    if (action === 'list' || action === 'search') {
      const query = String(object.query ?? '').trim()
      if (action === 'search' && query === '') return '请提供 query 搜索词。'
      const { total, papers } = this.listPapers({ query, limit, offset: toInt(object.offset, 0) })
      if (total === 0) return query === '' ? '文献库是空的。' : `没有匹配「${query}」的论文。`
      const lines = [query === '' ? `文献库共 ${total} 篇：` : `匹配「${query}」共 ${total} 篇：`]
      if (remote) lines.push('可用 paper_library 的 export_pdf 直接传输本机缓存。整库传输使用 all=true 和 directory，无需逐篇下载。')
      lines.push(...papers.map((doc) => this.renderPaperLine(doc)))
      if (total > papers.length) lines.push(`（仅显示前 ${papers.length} 篇，可用 offset 翻页）`)
      return lines.join('\n')
    }

    if (action === 'get') {
      if (id === '') return '请提供 id。'
      const doc = this.getPaper(id)
      return doc === undefined ? `没有找到论文 ${id}。` : this.renderPaperDetail(doc, await this.localPdf(doc).catch(() => null), remote)
    }

    if (action === 'add') {
      const result = await this.addPaper(object, { force: object.force === true })
      if (result.error !== undefined) return `添加失败：${result.error}。`
      if (result.status === 'duplicated') {
        return `发现重复论文（依据 ${result.field === 'sourceRef' ? '来源标识' : '标题'}）：`
          + `《${result.existing.title}》（id: ${result.existing.id}）。`
          + '如仍要添加这份重复记录，请携带 force: true 重试。'
      }
      return `已添加《${result.paper.title}》（id: ${result.paper.id}）。`
    }

    if (action === 'remove') {
      if (id === '') return '请提供 id。'
      const removed = await this.removePaper(id)
      return removed ? `已移除论文 ${id}。` : `没有找到论文 ${id}，未移除。`
    }

    if (action === 'note') {
      if (id === '') return '请提供 id。'
      const result = await this.setPaperNote(id, object.note)
      if (result.status === 'not-found') return `没有找到论文 ${id}。`
      return `已更新《${result.paper.title}》的备注。`
    }

    return `未知 action：${action}。可用：list、get、add、remove、note、search、taxonomy、export_pdf。`
  }

  /**
   * Render one paper as a list line for the model.
   * @param doc - stored paper.
   * @returns one Markdown line.
   */
  renderPaperLine(doc) {
    const meta = []
    if (doc.direction !== '') meta.push(doc.direction)
    if (doc.taxonomyRef !== '') meta.push(doc.taxonomyRef)
    meta.push(doc.source)
    if (doc.archiveStatus !== 'none') meta.push(`归档:${doc.archiveStatus}`)
    if (doc.pdfPath !== '') meta.push('PDF')
    return `- [${doc.id}] ${doc.title}（${meta.join(' / ')}）`
  }

  /**
   * Render one paper's full fields for the model.
   * @param doc - stored paper.
   * @param local - verified cache path, if available.
   * @param ssh - whether to return transfer instructions in place of a Host path.
   * @returns a Markdown block.
   */
  renderPaperDetail(doc, local, ssh) {
    const lines = [`- [${doc.id}] ${doc.title}`]
    if (doc.authors.length > 0) lines.push(`  作者：${doc.authors.join('、')}`)
    if (doc.link !== '') lines.push(`  链接：${doc.link}`)
    if (doc.codeLink !== '') lines.push(`  代码：${doc.codeLink}`)
    if (doc.direction !== '') lines.push(`  方向：${doc.direction}`)
    if (doc.taxonomyRef !== '') lines.push(`  归档类别：${doc.taxonomyRef}`)
    if (doc.publicationDate !== '') lines.push(`  发表：${doc.publicationDate}`)
    if (doc.keywords.length > 0) lines.push(`  关键词：${doc.keywords.join('、')}`)
    lines.push(`  来源：${doc.source}${doc.sourceRef === '' ? '' : `（${doc.sourceRef}）`}；归档状态：${doc.archiveStatus}`)
    if (ssh) {
      lines.push(local ? '  本机已缓存 PDF。' : '  本机尚无可用 PDF，可用 downloadMissing=true 尝试补齐。')
      lines.push('  请使用 paper_library 的 export_pdf，指定 id=' + doc.id + ' 和远程工作区内的 directory，再从返回的远端位置读取。')
    } else if (local) lines.push('  优先读取本地 PDF：' + local)
    const remote = pdfCandidates(doc)[0]
    if (remote) lines.push('  备用 PDF 链接：' + remote)
    if (doc.abstract !== '') lines.push(`  摘要：${doc.abstract}`)
    if (doc.notes !== '') lines.push(`  备注：${doc.notes}`)
    return lines.join('\n')
  }

  /**
   * Render the shared taxonomy for the model.
   * @returns a Markdown block.
   */
  renderTaxonomy() {
    const lines = ['UQMRLab 分类体系（B 轨）：五个方向，29 个子类别。']
    for (const direction of DIRECTIONS) {
      lines.push(`- ${direction.zh}（${direction.en}）`)
      for (const category of CATEGORIES.filter((entry) => entry.path.startsWith(`${direction.id}/`))) {
        lines.push(`  - ${category.path} — ${category.zh}（${category.en}）`)
      }
    }
    return lines.join('\n')
  }

  // ── panel routes ──────────────────────────────────────────────────────

  /** Register the JSON routes the panel reads, plus the event stream. */
  registerRoutes() {
    this.ctx.inject(['webServer'], (scoped) => {
      const sendJson = (res, status, value) => {
        const body = JSON.stringify(value)
        res.writeHead(status, {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'content-length': Buffer.byteLength(body),
        })
        res.end(body)
      }

      /**
       * Read a bounded JSON request body.
       * @param req - the request.
       * @returns `{ value }` or `{ error }`.
       */
      const readJsonBody = (req, limit = 256 * 1024) => new Promise((resolve) => {
        const chunks = []
        let size = 0
        let settled = false
        const finish = (value) => {
          if (settled) return
          settled = true
          resolve(value)
        }
        req.on('data', (chunk) => {
          size += chunk.length
          if (size > limit) {
            finish({ error: 'request-body-too-large' })
            req.destroy()
            return
          }
          chunks.push(chunk)
        })
        req.on('end', () => {
          if (settled) return
          const raw = Buffer.concat(chunks).toString('utf8')
          if (raw === '') return finish({ value: {} })
          try {
            finish({ value: JSON.parse(raw) })
          } catch {
            finish({ error: 'invalid-json' })
          }
        })
        req.on('error', () => finish({ error: 'request-read-failed' }))
      })

      /**
       * Wrap one handler so an unexpected failure answers 500 instead of
       * crashing the connection.
       * @param handler - the route handler.
       * @returns the guarded handler.
       */
      const guarded = (handler) => async (req, res) => {
        try {
          await handler(req, res)
        } catch (error) {
          sendJson(res, 500, { error: String(error?.message ?? error) })
        }
      }

      const requireGet = (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          sendJson(res, 405, { error: 'method-not-allowed' })
          return false
        }
        return true
      }

      /**
       * The id segment of a paper route (`/paper-management/paper/<id>`).
       * @param url - the raw request URL.
       * @returns the decoded id, or `''`.
       */
      const paperIdOf = (url) => {
        const raw = String(url ?? '')
        if (!raw.startsWith(`${ROUTE_PAPER}/`)) return ''
        const segment = raw.slice(ROUTE_PAPER.length + 1).split('?')[0]
        try {
          return decodeURIComponent(segment)
        } catch {
          return ''
        }
      }

      /**
       * The decoded path segments after a route prefix
       * (`/paper-management/tree/<a>` → `['<a>']`).
       * @param url - the request URL.
       * @param routePath - the registered prefix.
       * @returns the decoded segments.
       */
      const segmentsOf = (url, routePath) => {
        const raw = url.pathname.slice(routePath.length + 1)
        if (raw === '') return []
        return raw.split('/').map((part) => {
          try {
            return decodeURIComponent(part)
          } catch {
            return part
          }
        })
      }

      scoped.effect(() => scoped.webServer.register({
        kind: 'exact', path: '/paper-management/unpaywall',
        handler: guarded(async (req, res) => {
          if (req.method === 'GET') return sendJson(res, 200, { enabled: !!await readContact() })
          if (req.method === 'DELETE') await setContact('')
          else if (req.method === 'POST') {
            const { value } = await readJsonBody(req, 1024)
            if (!value?.email || !await setContact(value.email)) return sendJson(res, 400, { error: 'invalid-email' })
          } else return sendJson(res, 405, { error: 'method-not-allowed' })
          return sendJson(res, 200, { enabled: req.method === 'POST' })
        }),
      }), 'paper-management: public PDF lookup')
      scoped.effect(() => scoped.webServer.register({
        kind: 'exact', path: '/paper-management/actions',
        handler: guarded(async (req, res) => {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'method-not-allowed' })
          // JSON escaping can expand one Markdown byte into six characters.
          const { value, error } = await readJsonBody(req, 6 * PLAN_LIMIT + 8192)
          if (error || !value) return sendJson(res, 400, { error: error || 'invalid-json' })
          const { action, id, sourceRef, link, cwd, revision } = value
          const doc = action === 'source' && !id
            ? this.paperDocs().find(paper => paper.pdfPath && (
              (sourceRef && paper.sourceRef === sourceRef) || (link && paper.link === link)))
            : this.getPaper(id)
          if (!doc) return sendJson(res, 404, { error: 'paper-not-found' })
          if (action === 'literature') {
            try { return sendJson(res, 200, await literature(doc)) }
            catch { return sendJson(res, 502, { error: 'openalex-unavailable' }) }
          }
          if (action === 'source' || action === 'pdf') {
            const result = action === 'pdf' ? await this.ensurePdf(doc) : { local: await this.localPdf(doc).catch(() => null) }
            return sendJson(res, 200, { ...result, id: doc.id, remote: pdfCandidates(doc)[0] || webUrl(doc.link), link: webUrl(doc.link) })
          }
          if (action === 'savePlan') {
            let saved
            try {
              saved = await saveLibraryPlan(doc, cwd, revision, value.content)
            } catch (error) {
              if (error.message === 'plan-changed') return sendJson(res, 409, { error: error.message })
              if (error.message === 'plan-too-large') return sendJson(res, 413, { error: error.message })
              if (error.message === 'empty-plan') return sendJson(res, 400, { error: error.message })
              return sendJson(res, 500, { error: 'plan-write-failed' })
            }
            if (saved.revision !== revision) {
              const current = this.getPaper(doc.id)
              if (current?.planApproval) {
                await this.requirePapers().put(paperKey(doc.id), { ...current, planApproval: '' })
              }
              if (doc.planFile) await scoped.parallel('paper-library/plan-saved', doc.planFile)
            }
            return sendJson(res, 200, saved)
          }
          if (action !== 'plan' && action !== 'approve') return sendJson(res, 400, { error: 'unknown-action' })
          const plan = await readLibraryPlan(doc, cwd)
          if (action === 'approve') {
            if (!revision || plan.revision !== revision) return sendJson(res, 409, { error: 'plan-changed' })
            const current = this.getPaper(doc.id)
            if (!current) return sendJson(res, 404, { error: 'paper-not-found' })
            await this.requirePapers().put(paperKey(doc.id), { ...current, planApproval: revision })
            plan.approved = true
          }
          sendJson(res, 200, plan)
        }),
      }), 'paper-management: PDF and plan actions')

      scoped.effect(() => scoped.webServer.register({
        kind: 'exact', path: ROUTE_STATE,
        handler: guarded(async (req, res) => {
          if (!requireGet(req, res)) return
          sendJson(res, 200, await this.state())
        }),
      }), 'paper-management: state route')

      scoped.effect(() => scoped.webServer.register({
        kind: 'exact', path: ROUTE_PAPERS,
        handler: guarded(async (req, res) => {
          if (req.method === 'GET' || req.method === 'HEAD') {
            const url = new URL(req.url ?? '/', 'http://localhost')
            const param = (name) => url.searchParams.get(name) ?? ''
            sendJson(res, 200, this.listPapers({
              query: param('q'),
              direction: param('direction'),
              source: param('source'),
              taxonomyRef: param('taxonomyRef'),
              category: param('category'),
              uncategorized: param('uncategorized'),
              tree: param('tree'),
              offset: toInt(param('offset'), 0),
              limit: clampInt(param('limit'), 1, MAX_PAGE_SIZE),
            }))
            return
          }
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'method-not-allowed' })
          const body = await readJsonBody(req)
          if (body.error !== undefined) return sendJson(res, 400, { error: body.error })
          const input = body.value !== null && typeof body.value === 'object' ? body.value : {}
          const result = await this.addPaper(input, { force: input.force === true })
          if (result.error !== undefined) return sendJson(res, 400, { error: result.error })
          // A duplicate is 200 with a status marker: the panel decides the UX.
          sendJson(res, 200, result)
        }),
      }), 'paper-management: papers route')

      scoped.effect(() => scoped.webServer.register({
        kind: 'prefix', path: ROUTE_PAPER,
        handler: guarded(async (req, res) => {
          const id = paperIdOf(req.url)
          if (id === '') return sendJson(res, 404, { error: 'paper-id-missing' })
          if (req.method === 'GET' || req.method === 'HEAD') {
            const doc = this.getPaper(id)
            if (doc === undefined) return sendJson(res, 404, { error: 'paper-not-found' })
            return sendJson(res, 200, { paper: doc })
          }
          if (req.method === 'PUT') {
            const body = await readJsonBody(req)
            if (body.error !== undefined) return sendJson(res, 400, { error: body.error })
            const result = await this.updatePaper(id, body.value)
            if (result.error !== undefined) return sendJson(res, 400, { error: result.error })
            return sendJson(res, 200, result)
          }
          if (req.method === 'DELETE') {
            const removed = await this.removePaper(id)
            return sendJson(res, 200, { status: removed ? 'removed' : 'not-found' })
          }
          sendJson(res, 405, { error: 'method-not-allowed' })
        }),
      }), 'paper-management: paper route')

      scoped.effect(() => scoped.webServer.register({
        kind: 'prefix', path: ROUTE_DICTS,
        handler: guarded(async (req, res) => {
          if (req.method === 'GET' || req.method === 'HEAD') {
            const url = new URL(req.url ?? '/', 'http://localhost')
            sendJson(res, 200, { entries: this.listDicts(url.searchParams.get('kind') ?? '') })
            return
          }
          if (req.method === 'POST') {
            const body = await readJsonBody(req)
            if (body.error !== undefined) return sendJson(res, 400, { error: body.error })
            const input = body.value !== null && typeof body.value === 'object' ? body.value : {}
            const result = await this.addDict(input.kind, input.name)
            if (result.error !== undefined) return sendJson(res, 400, { error: result.error })
            return sendJson(res, 200, result)
          }
          if (req.method === 'DELETE') {
            const raw = String(req.url ?? '').slice(ROUTE_DICTS.length + 1).split('?')[0]
            const parts = raw.split('/').map((part) => {
              try {
                return decodeURIComponent(part)
              } catch {
                return part
              }
            })
            if (parts.length !== 2) return sendJson(res, 404, { error: 'dict-path-missing' })
            const removed = await this.removeDict(parts[0], parts[1])
            return sendJson(res, 200, { status: removed ? 'removed' : 'not-found' })
          }
          sendJson(res, 405, { error: 'method-not-allowed' })
        }),
      }), 'paper-management: dicts route')

      // The two category trees: read one tree view (`?which=`), create a
      // node, rename/move one node, or remove its subtree. Attachment
      // changes answer on the paper-category route below.
      scoped.effect(() => scoped.webServer.register({
        kind: 'prefix', path: ROUTE_TREE,
        handler: guarded(async (req, res) => {
          const url = new URL(req.url ?? '/', 'http://localhost')
          if (req.method === 'GET' || req.method === 'HEAD') {
            const result = this.tree(url.searchParams.get('which') ?? '')
            if (result.error !== undefined) return sendJson(res, 400, { error: result.error })
            return sendJson(res, 200, result)
          }
          if (req.method === 'POST') {
            const body = await readJsonBody(req)
            if (body.error !== undefined) return sendJson(res, 400, { error: body.error })
            const input = body.value !== null && typeof body.value === 'object' ? body.value : {}
            const result = await this.createCategory(input)
            if (result.error !== undefined) return sendJson(res, 400, { error: result.error })
            return sendJson(res, 200, result)
          }
          const segments = segmentsOf(url, ROUTE_TREE)
          if (segments.length !== 1) return sendJson(res, 404, { error: 'category-path-missing' })
          if (req.method === 'PUT') {
            const body = await readJsonBody(req)
            if (body.error !== undefined) return sendJson(res, 400, { error: body.error })
            const input = body.value !== null && typeof body.value === 'object' ? body.value : {}
            if (input.name === undefined && input.parentId === undefined) {
              return sendJson(res, 400, { error: 'category-update-empty' })
            }
            // Rename and move compose: the panel sends whichever changed.
            let latest = null
            let failure = null
            if (input.name !== undefined) {
              const result = await this.renameCategory(segments[0], input.name)
              if (result.error !== undefined) failure = result.error
              else latest = result.category
            }
            if (failure === null && input.parentId !== undefined) {
              const result = await this.moveCategory(segments[0], input.parentId)
              if (result.error !== undefined) failure = result.error
              else latest = result.category
            }
            if (failure !== null) {
              return sendJson(res, failure === 'not-found' ? 404 : 400, { error: failure })
            }
            return sendJson(res, 200, { status: 'updated', category: latest })
          }
          if (req.method === 'DELETE') {
            const result = await this.removeCategory(segments[0])
            if (result.error !== undefined) {
              return sendJson(res, result.error === 'not-found' ? 404 : 400, { error: result.error })
            }
            return sendJson(res, 200, result)
          }
          sendJson(res, 405, { error: 'method-not-allowed' })
        }),
      }), 'paper-management: tree route')

      // POST adds a membership, PUT moves within one tree, DELETE removes one.
      scoped.effect(() => scoped.webServer.register({
        kind: 'prefix', path: ROUTE_PAPER_CATEGORY,
        handler: guarded(async (req, res) => {
          const url = new URL(req.url ?? '/', 'http://localhost')
          if (req.method === 'POST' || req.method === 'PUT') {
            const body = await readJsonBody(req)
            if (body.error !== undefined) return sendJson(res, 400, { error: body.error })
            const input = body.value !== null && typeof body.value === 'object' ? body.value : {}
            const result = req.method === 'PUT'
              ? await this.movePaper(input.paperId, input.categoryId)
              : await this.attachCategory(input.paperId, input.categoryId)
            if (result.error !== undefined) {
              return sendJson(res, result.error === 'not-found' ? 404 : 400, { error: result.error })
            }
            return sendJson(res, 200, result)
          }
          if (req.method === 'DELETE') {
            const segments = segmentsOf(url, ROUTE_PAPER_CATEGORY)
            if (segments.length !== 2) return sendJson(res, 404, { error: 'paper-category-path-missing' })
            const result = await this.detachCategory(segments[0], segments[1])
            if (result.error !== undefined) {
              return sendJson(res, result.error === 'not-found' ? 404 : 400, { error: result.error })
            }
            return sendJson(res, 200, result)
          }
          sendJson(res, 405, { error: 'method-not-allowed' })
        }),
      }), 'paper-management: paper-category route')

      scoped.effect(() => scoped.webServer.register({
        kind: 'exact', path: ROUTE_SETTINGS,
        handler: guarded(async (req, res) => {
          if (req.method === 'GET' || req.method === 'HEAD') {
            return sendJson(res, 200, await this.settings())
          }
          if (req.method === 'POST') {
            const body = await readJsonBody(req)
            if (body.error !== undefined) return sendJson(res, 400, { error: body.error })
            const input = body.value !== null && typeof body.value === 'object' ? body.value : {}
            const result = await this.setPdfRoot(input.pdfRoot)
            if (result.error !== undefined) return sendJson(res, 400, { error: result.error })
            return sendJson(res, 200, result)
          }
          if (req.method === 'DELETE') {
            return sendJson(res, 200, await this.resetPdfRoot())
          }
          sendJson(res, 405, { error: 'method-not-allowed' })
        }),
      }), 'paper-management: settings route')

      scoped.effect(() => scoped.webServer.register({
        kind: 'exact', path: ROUTE_TAXONOMY,
        handler: guarded(async (req, res) => {
          if (!requireGet(req, res)) return
          sendJson(res, 200, this.taxonomy())
        }),
      }), 'paper-management: taxonomy route')

      // PDF upload and open, over the same guarded named routes as the JSON
      // surface: POST carries the raw bytes (capped, content-type checked)
      // bound to one paper via `?paper=<id>`; GET streams the stored file
      // back as application/pdf. A missing file is a 404 with a reason —
      // never a silent fallback.
      scoped.effect(() => scoped.webServer.register({
        kind: 'prefix', path: ROUTE_PDF,
        handler: guarded(async (req, res) => {
          const url = new URL(req.url ?? '/', 'http://localhost')
          if (req.method === 'POST' && url.pathname === ROUTE_PDF) {
            const paperId = url.searchParams.get('paper') ?? ''
            if (paperId === '') return sendJson(res, 400, { error: 'paper-id-missing' })
            const contentType = String(req.headers['content-type'] ?? '').toLowerCase()
            if (!contentType.startsWith('application/pdf')) {
              return sendJson(res, 415, { error: 'content-type must be application/pdf' })
            }
            const body = await readBinaryBody(req, this.pdfMaxBytes)
            if (body.error !== undefined) {
              return sendJson(res, body.error === 'payload-too-large' ? 413 : 400, { error: body.error })
            }
            const automatic = url.searchParams.get('automatic') === '1'
            if (automatic && (body.value.subarray(0, 5).toString() !== '%PDF-' || !body.value.subarray(-1024).includes('%%EOF'))) {
              return sendJson(res, 400, { error: 'pdf-invalid' })
            }
            const result = await this.savePdf(paperId, body.value, { automatic })
            if (result.error !== undefined) return sendJson(res, 400, { error: result.error })
            if (result.status === 'not-found') return sendJson(res, 404, { error: 'paper-not-found' })
            return sendJson(res, 200, { status: result.status, paper: result.paper })
          }
          if (req.method === 'GET' || req.method === 'HEAD') {
            let segment
            try {
              segment = decodeURIComponent(url.pathname.slice(ROUTE_PDF.length + 1).split('?')[0])
            } catch {
              segment = ''
            }
            if (segment === '') return sendJson(res, 404, { error: 'paper-id-missing' })
            const result = await this.readPdf(segment, url.searchParams.get('resolved') === '1')
            if (result.error !== undefined) return sendJson(res, 400, { error: result.error })
            if (result.status === 'not-found') return sendJson(res, 404, { error: 'paper-not-found' })
            if (result.status === 'no-pdf') return sendJson(res, 404, { error: 'paper-has-no-pdf' })
            if (result.status === 'missing') return sendJson(res, 404, { error: 'pdf-file-missing', path: result.path })
            res.writeHead(200, {
              'content-type': 'application/pdf',
              'content-length': result.bytes.length,
              'cache-control': 'no-store',
            })
            if (req.method === 'HEAD') return res.end()
            return res.end(result.bytes)
          }
          sendJson(res, 405, { error: 'method-not-allowed' })
        }),
      }), 'paper-management: pdf route')

      // Root-change migration: copy every referenced PDF from the previous
      // root into the root now in effect, reporting what moved and what is
      // still missing. Additive and repeatable by design.
      scoped.effect(() => scoped.webServer.register({
        kind: 'exact', path: ROUTE_MIGRATE,
        handler: guarded(async (req, res) => {
          if (req.method !== 'POST') return sendJson(res, 405, { error: 'method-not-allowed' })
          const body = await readJsonBody(req)
          if (body.error !== undefined) return sendJson(res, 400, { error: body.error })
          const input = body.value !== null && typeof body.value === 'object' ? body.value : {}
          const result = await this.migratePdfs({ from: input.from })
          if (result.error !== undefined) return sendJson(res, 400, { error: result.error })
          sendJson(res, 200, result)
        }),
      }), 'paper-management: migrate route')

      // One long-lived stream per open panel tab. The Host pushes notices
      // (library, dictionary, tree, and settings changes); the panel
      // refetches what a notice names. Heartbeats keep idle intermediaries
      // from dropping it.
      scoped.effect(() => scoped.webServer.register({
        kind: 'exact', path: ROUTE_EVENTS,
        handler: (req, res) => {
          res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-store',
            connection: 'keep-alive',
          })
          res.write('retry: 3000\n\n')
          this.sseClients.add(res)
          req.on('close', () => { this.sseClients.delete(res) })
        },
      }), 'paper-management: events route')
    })
  }
}

export default PaperLibraryService
