/**
 * One-shot migration from the iLumR desktop library into paper-management.
 *
 * Read side (never written): the iLumR `ilumr.db` — its `paper_library` table
 * joined with `paper_categories` — plus the uploaded PDFs under
 * `<ilumr>/uploads/pdfs/`. Write side: a paper-management storage-sqlite
 * medium (`library.db` in the exact layout `@deepseek-ai/dsh-storage-sqlite`
 * materializes for the `paper_management` domain) plus the PDFs copied flat
 * as `<id>.pdf` into the PDF root.
 *
 * Field mapping (probed against the live iLumR database):
 * - `title` → `title`; `url` → `link`; `github_url` → `codeLink`;
 *   `pdf_path` → copied to `<pdfRoot>/<id>.pdf` and recorded relatively.
 * - `keywords` / `authors` are comma-ish strings, split into arrays.
 * - `publication_date`, falling back to `year`, → `publicationDate`.
 * - `category_id` joins to `paper_categories.name` → the A-track `direction`
 *   and its dictionary entry. iLumR has no algorithm names, so the algorithm
 *   dictionary stays empty.
 * - The B-track `taxonomyRef` stays empty: no approximate backfill, per the
 *   migration's ground rule that a wrong prefill is worse than an empty one.
 * - `source` is `manual` with `sourceRef: ilumr:<id>`; `archiveStatus` none.
 *
 * The default mode is a dry run: counts, the missing-PDF list, and duplicate
 * titles are reported and nothing is written. `--apply` performs the copy and
 * the write. The script refuses a target medium that already holds a
 * `paper_management` unit — it never overwrites an existing library.
 *
 * Usage:
 *   node scripts/import-ilumr-papers.mjs --ilumr <iLumR backend dir> \
 *     --target <plugin-data dir> [--pdf-root <dir>] [--apply]
 */

import { DatabaseSync } from 'node:sqlite'
import { copyFile, mkdir } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import {
  TITLE_MAX, dictKey, newPaperId, normalizeTitle, paperDocSchema, paperKey,
} from '../packages/extensions/paper-management/src/spec.js'

/** The paper-management domain unit name, as the storage router routes it. */
const UNIT = 'paper_management'
/** Physical layout version stamped by @deepseek-ai/dsh-storage-sqlite. */
const STORAGE_SCHEMA_VERSION = 1
/** Longest accepted abstract; longer iLumR abstracts are truncated with a warning. */
const ABSTRACT_MAX = 20000

/**
 * Parse one iLumR timestamp into epoch milliseconds. The desktop stores
 * `YYYY-MM-DD HH:MM:SS.ffffff` strings; microseconds are beyond what a JS
 * timestamp carries, so they are truncated to milliseconds.
 * @param value - the raw column value.
 * @param fallback - epoch milliseconds used when the value is unusable.
 * @returns epoch milliseconds.
 */
function parseTime(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string') return fallback
  const text = value.trim().replace(' ', 'T')
  // `YYYY-MM-DDTHH:MM:SS.ffffff` truncates its microseconds away; a stamp
  // without any fraction parses as-is.
  const withMs = text.replace(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})\.(\d{3})\d*$/, '$1.$2')
  const ms = Date.parse(withMs)
  return Number.isNaN(ms) ? fallback : ms
}

/**
 * Split one comma-ish iLumR list column into the trimmed, non-empty array the
 * paper document schema expects (each item at most 200 chars, hard-capped).
 * @param value - raw column value.
 * @param limit - maximum items kept.
 * @returns the split list.
 */
function splitList(value, limit = 100) {
  if (typeof value !== 'string' || value.trim() === '') return []
  return value.split(/[,;，；]/)
    .map((item) => item.trim().slice(0, 200))
    .filter((item) => item.length > 0)
    .slice(0, limit)
}

/**
 * Read the iLumR side and map every live row onto a paper-management document.
 * The database is opened read-only and never written.
 * @param ilumrDir - the iLumR backend directory holding `ilumr.db` and `uploads/pdfs`.
 * @returns `{ papers, directions, missingPdfs, duplicateTitles, warnings }`.
 */
export async function collectPapers(ilumrDir) {
  const dbPath = path.join(ilumrDir, 'ilumr.db')
  if (!existsSync(dbPath)) throw new Error(`iLumR database not found: ${dbPath}`)
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    let rows
    try {
      rows = db.prepare(`
        SELECT p.id, p.title, p.url, p.pdf_path, p.github_url, p.abstract, p.keywords,
               p.authors, p.year, p.publication_date, p.category_id, p.created_at,
               p.updated_at, p.updated_at_ms, p.is_deleted, c.name AS category_name
        FROM paper_library p
        LEFT JOIN paper_categories c ON c.id = p.category_id
        ORDER BY p.id
      `).all()
    } catch (error) {
      throw new Error(`iLumR database at ${dbPath} does not hold the expected paper_library/paper_categories tables: ${error.message}`)
    }

    const papers = []
    const directions = new Set()
    const missingPdfs = []
    const duplicateTitles = []
    const warnings = []
    const seenTitles = new Set()
    const pdfRoot = path.join(ilumrDir, 'uploads', 'pdfs')

    for (const row of rows) {
      if (row.is_deleted === 1) continue
      const title = String(row.title ?? '').trim()
      if (title === '') {
        warnings.push(`paper id ${row.id} has no title; skipped`)
        continue
      }
      const normalized = normalizeTitle(title)
      if (seenTitles.has(normalized)) {
        duplicateTitles.push({ id: row.id, title })
        continue
      }
      seenTitles.add(normalized)

      const createdAt = parseTime(row.created_at, Date.now())
      const updatedAtRaw = typeof row.updated_at_ms === 'number' && Number.isFinite(row.updated_at_ms)
        ? row.updated_at_ms
        : parseTime(row.updated_at, createdAt)
      const id = newPaperId(Math.max(createdAt, 0))
      const publicationDate = typeof row.publication_date === 'string' && row.publication_date.trim() !== ''
        ? row.publication_date.trim()
        : (Number.isFinite(row.year) && row.year !== null ? String(row.year) : '')

      let abstract = String(row.abstract ?? '')
      if (abstract.length > ABSTRACT_MAX) {
        warnings.push(`paper id ${row.id} abstract truncated to ${ABSTRACT_MAX} chars`)
        abstract = abstract.slice(0, ABSTRACT_MAX)
      }

      const direction = typeof row.category_name === 'string' && row.category_name.trim() !== ''
        ? row.category_name.trim()
        : ''
      if (direction !== '') directions.add(direction)

      // The PDF travels as <id>.pdf under the target root; a missing source
      // file is reported and the paper keeps no dangling relative path.
      let pdfPath = ''
      const sourcePdf = typeof row.pdf_path === 'string' && row.pdf_path.trim() !== ''
        ? path.join(pdfRoot, path.basename(row.pdf_path.trim().replaceAll('\\', '/')))
        : null
      if (sourcePdf !== null) {
        if (existsSync(sourcePdf) && statSync(sourcePdf).isFile()) pdfPath = `${id}.pdf`
        else missingPdfs.push({ id: row.id, pdf: row.pdf_path })
      }

      const doc = paperDocSchema.parse({
        id,
        title: title.slice(0, TITLE_MAX),
        link: typeof row.url === 'string' ? row.url.trim().slice(0, 2000) : '',
        pdfPath,
        codeLink: typeof row.github_url === 'string' ? row.github_url.trim().slice(0, 2000) : '',
        direction,
        algorithmName: '',
        taxonomyRef: '',
        abstract,
        keywords: splitList(row.keywords),
        authors: splitList(row.authors),
        publicationDate: publicationDate.slice(0, 40),
        createdAt,
        updatedAt: Math.max(updatedAtRaw, createdAt),
        source: 'manual',
        sourceRef: `ilumr:${row.id}`,
        archiveStatus: 'none',
        notes: '',
      })
      papers.push({ doc, sourcePdf: pdfPath === '' ? null : sourcePdf })
    }
    return { papers, directions: [...directions], missingPdfs, duplicateTitles, warnings }
  } finally {
    db.close()
  }
}

/**
 * Create an empty paper-management medium at the target path, in the exact
 * physical layout @deepseek-ai/dsh-storage-sqlite materializes on first open
 * (schema stamp, unit metadata, and the domain's two STRICT record tables).
 * Refuses to touch a file that already holds the domain's unit stamp.
 * @param targetPath - the library.db path to create.
 */
export function createMedium(targetPath) {
  if (existsSync(targetPath)) {
    const db = new DatabaseSync(targetPath, { readOnly: true })
    try {
      const stamped = db.prepare('SELECT version FROM units WHERE name = ?').get(UNIT)
      if (stamped !== undefined) {
        throw new Error(`target ${targetPath} already holds a '${UNIT}' unit; pick another --target (the script never overwrites an existing library)`)
      }
    } finally {
      db.close()
    }
  }
  const db = new DatabaseSync(targetPath)
  try {
    db.exec(`PRAGMA user_version = ${STORAGE_SCHEMA_VERSION}`)
    db.exec('CREATE TABLE units (name TEXT PRIMARY KEY, version INTEGER NOT NULL) STRICT')
    db.exec('CREATE TABLE unit_globals (unit TEXT PRIMARY KEY REFERENCES units(name), value TEXT NOT NULL) STRICT')
    db.exec(`CREATE TABLE u_${UNIT}_papers (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT`)
    db.exec(`CREATE TABLE u_${UNIT}_dicts (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT`)
    db.prepare('INSERT INTO units (name, version) VALUES (?, ?)').run(UNIT, 0)
  } finally {
    db.close()
  }
}

/**
 * Write every paper and dictionary entry into a prepared medium. Each value
 * is stored as the JSON text the runtime records carry — schema validation
 * already happened in {@link collectPapers}.
 * @param targetPath - the library.db path created by {@link createMedium}.
 * @param papers - the mapped papers from {@link collectPapers}.
 * @param directions - the A-track direction names collected alongside them.
 */
export function writeLibrary(targetPath, papers, directions) {
  const db = new DatabaseSync(targetPath)
  try {
    const insertPaper = db.prepare(`INSERT INTO u_${UNIT}_papers (key, value) VALUES (?, ?)`)
    for (const { doc } of papers) insertPaper.run(paperKey(doc.id), JSON.stringify(doc))
    const insertDict = db.prepare(`INSERT INTO u_${UNIT}_dicts (key, value) VALUES (?, ?)`)
    const now = Date.now()
    for (const name of directions) {
      insertDict.run(dictKey('direction', name), JSON.stringify({ kind: 'direction', name, createdAt: now, updatedAt: now }))
    }
  } finally {
    db.close()
  }
}

/**
 * Copy every paper's source PDF flat into the target root as `<id>.pdf`.
 * @param papers - the mapped papers from {@link collectPapers}.
 * @param pdfRoot - the target PDF root directory.
 * @returns the number of files copied.
 */
export async function copyPdfs(papers, pdfRoot) {
  const withPdf = papers.filter((paper) => paper.sourcePdf !== null)
  if (withPdf.length === 0) return 0
  await mkdir(pdfRoot, { recursive: true })
  for (const paper of withPdf) {
    await copyFile(paper.sourcePdf, path.join(pdfRoot, paper.doc.pdfPath))
  }
  return withPdf.length
}

/**
 * Print the dry-run report: what would be imported, what is missing, and
 * which titles collided inside the iLumR data itself.
 * @param collected - the result of {@link collectPapers}.
 * @param pdfRoot - the target PDF root directory.
 * @param targetPath - the target library.db path.
 */
function report(collected, pdfRoot, targetPath) {
  const { papers, directions, missingPdfs, duplicateTitles, warnings } = collected
  const pdfCount = papers.filter((paper) => paper.sourcePdf !== null).length
  console.log('=== dry run (nothing written; pass --apply to import) ===')
  console.log(`target medium : ${targetPath}`)
  console.log(`pdf root      : ${pdfRoot}`)
  console.log(`papers        : ${papers.length} to import`)
  console.log(`pdfs          : ${pdfCount} to copy`)
  console.log(`directions    : ${directions.length === 0 ? '(none)' : directions.join(', ')}`)
  if (duplicateTitles.length > 0) {
    console.log(`duplicates    : ${duplicateTitles.length} skipped (same normalized title already seen)`)
    for (const dup of duplicateTitles) console.log(`  - id ${dup.id}: ${dup.title}`)
  }
  if (missingPdfs.length > 0) {
    console.log(`missing pdfs  : ${missingPdfs.length} (paper imported without a PDF)`)
    for (const miss of missingPdfs) console.log(`  - id ${miss.id}: ${miss.pdf}`)
  }
  for (const warning of warnings) console.log(`warning       : ${warning}`)
}

async function main() {
  const { values } = parseArgs({
    options: {
      ilumr: { type: 'string' },
      target: { type: 'string' },
      'pdf-root': { type: 'string' },
      apply: { type: 'boolean', default: false },
    },
  })
  if (typeof values.ilumr !== 'string' || values.ilumr === '') {
    throw new Error('usage: node scripts/import-ilumr-papers.mjs --ilumr <iLumR backend dir> --target <plugin-data dir> [--pdf-root <dir>] [--apply]')
  }
  if (typeof values.target !== 'string' || values.target === '') {
    throw new Error('usage: node scripts/import-ilumr-papers.mjs --ilumr <iLumR backend dir> --target <plugin-data dir> [--pdf-root <dir>] [--apply]')
  }
  const ilumrDir = path.resolve(values.ilumr)
  const targetDir = path.resolve(values.target)
  const targetPath = path.join(targetDir, 'library.db')
  const pdfRoot = values['pdf-root'] !== undefined && values['pdf-root'] !== ''
    ? path.resolve(values['pdf-root'])
    : path.join(targetDir, 'pdfs')

  const collected = await collectPapers(ilumrDir)
  report(collected, pdfRoot, targetPath)
  if (values.apply !== true) return

  await mkdir(targetDir, { recursive: true })
  createMedium(targetPath)
  writeLibrary(targetPath, collected.papers, collected.directions)
  const copied = await copyPdfs(collected.papers, pdfRoot)
  console.log(`\nimported ${collected.papers.length} paper(s), ${collected.directions.length} direction(s), copied ${copied} pdf(s) into ${targetDir}`)
}

// The exported pieces double as the test surface; the CLI only runs when this
// module is the node entry point, not when it is imported by the test suite.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main()
}
