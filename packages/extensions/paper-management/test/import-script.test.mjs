/**
 * Module-level tests for the iLumR migration script: mapping, dedup, missing
 * PDFs, and the written medium, all against a hand-built fixture database —
 * no live iLumR installation required.
 *
 * Run: node test/import-script.test.mjs
 */
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { paperDocSchema, dictDocSchema } from '../src/spec.js'
import { collectPapers, createMedium, writeLibrary, copyPdfs } from '../../../../scripts/import-ilumr-papers.mjs'

const root = path.join(os.tmpdir(), `paper-management-import-${process.pid}`)
rmSync(root, { recursive: true, force: true })

// ---- a fixture iLumR database ------------------------------------------------
// The script selects explicit columns, so the fixture declares exactly those.
const ilumrDir = path.join(root, 'ilumr-backend')
mkdirSync(path.join(ilumrDir, 'uploads', 'pdfs'), { recursive: true })
const db = new DatabaseSync(path.join(ilumrDir, 'ilumr.db'))
const longAbstract = 'x'.repeat(25000)
db.exec(`
  CREATE TABLE paper_library (
    id INTEGER PRIMARY KEY, title TEXT, url TEXT, pdf_path TEXT, github_url TEXT,
    abstract TEXT, keywords TEXT, authors TEXT, year INTEGER, publication_date TEXT,
    category_id INTEGER, created_at TEXT, updated_at TEXT, updated_at_ms INTEGER,
    is_deleted INTEGER
  );
  CREATE TABLE paper_categories (
    id INTEGER PRIMARY KEY, name TEXT
  );
  INSERT INTO paper_categories (id, name) VALUES (1, '不确定性量化'), (2, '可靠性');
  INSERT INTO paper_library VALUES (
    1, 'A Fixture Paper on Robust Estimation', 'https://example.org/a', '/uploads/pdfs/1_abc.pdf',
    'https://github.com/x/y', 'An abstract about robust estimation.', 'cs.LG, stat.ML',
    'Alice A., Bob B.', 2022, NULL, 1, '2026-06-14 04:55:35.000000', NULL, 1781488347845, 0);
  INSERT INTO paper_library VALUES (
    2, 'Second Fixture Paper', NULL, '/uploads/pdfs/2_gone.pdf', NULL,
    'An abstract.', NULL, 'Carol C.', NULL, '2013-04-01', 2,
    '2026-06-14 05:00:00.000000', '2026-06-15 05:00:00.000000', NULL, 0);
  INSERT INTO paper_library VALUES (
    3, 'A Fixture Paper on Robust Estimation!', NULL, NULL, NULL,
    NULL, NULL, NULL, NULL, NULL, NULL,
    '2026-06-14 06:00:00.000000', NULL, NULL, 0);
  INSERT INTO paper_library VALUES (
    4, 'Deleted Fixture Paper', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
    '2026-06-14 07:00:00.000000', NULL, NULL, 1);
  INSERT INTO paper_library VALUES (
    5, 'Fifth Fixture Paper', NULL, '/uploads/pdfs/5_fifth.pdf', NULL,
    '${longAbstract}', NULL, NULL, NULL, NULL, NULL,
    '2026-06-14 08:00:00.000000', NULL, NULL, 0);
`)
writeFileSync(path.join(ilumrDir, 'uploads', 'pdfs', '1_abc.pdf'), Buffer.from('%PDF-1.4 first'))
writeFileSync(path.join(ilumrDir, 'uploads', 'pdfs', '5_fifth.pdf'), Buffer.from('%PDF-1.4 fifth'))
// `2_gone.pdf` deliberately does not exist on disk.

// ---- collectPapers: mapping, dedup, missing PDFs -----------------------------
const collected = await collectPapers(ilumrDir)
if (collected.papers.length !== 3) {
  throw new Error(`expected 3 live papers (deleted and duplicate skipped), got ${collected.papers.length}`)
}
const [first, second, fifth] = collected.papers.map((paper) => paper.doc)

if (!/^pm_[0-9a-z]+_[0-9a-f]+$/.test(first.id)) throw new Error(`paper id shape wrong: ${first.id}`)
if (first.title !== 'A Fixture Paper on Robust Estimation') throw new Error('title lost')
if (first.link !== 'https://example.org/a') throw new Error('link lost')
if (first.codeLink !== 'https://github.com/x/y') throw new Error('codeLink lost')
if (first.direction !== '不确定性量化') throw new Error('category did not become the direction')
if (first.taxonomyRef !== '') throw new Error('taxonomyRef must stay empty (no approximate backfill)')
if (first.algorithmName !== '') throw new Error('iLumR has no algorithm names')
if (JSON.stringify(first.keywords) !== JSON.stringify(['cs.LG', 'stat.ML'])) {
  throw new Error(`keywords not split: ${JSON.stringify(first.keywords)}`)
}
if (JSON.stringify(first.authors) !== JSON.stringify(['Alice A.', 'Bob B.'])) {
  throw new Error(`authors not split: ${JSON.stringify(first.authors)}`)
}
if (first.publicationDate !== '2022') throw new Error(`year did not fall back into publicationDate: ${first.publicationDate}`)
if (first.source !== 'manual' || first.sourceRef !== 'ilumr:1') throw new Error(`source pair wrong: ${first.source}/${first.sourceRef}`)
if (first.archiveStatus !== 'none') throw new Error('archiveStatus must start at none')
if (first.pdfPath !== `${first.id}.pdf`) throw new Error(`pdfPath must be the flat relative name: ${first.pdfPath}`)
if (first.updatedAt < first.createdAt) throw new Error('updatedAt must not precede createdAt')
if (first.updatedAt !== 1781488347845) throw new Error(`updated_at_ms must win over the string column: ${first.updatedAt}`)

if (second.direction !== '可靠性') throw new Error('second paper lost its direction')
if (second.pdfPath !== '') throw new Error('a missing source PDF must leave no dangling path')
if (second.publicationDate !== '2013-04-01') throw new Error(`publication_date must win over year: ${second.publicationDate}`)

if (fifth.abstract.length !== 20000) throw new Error(`abstract must truncate to the schema limit: ${fifth.abstract.length}`)
if (!collected.warnings.some((warning) => warning.includes('truncated'))) {
  throw new Error('the truncation must be reported as a warning')
}

if (collected.directions.length !== 2 || !collected.directions.includes('可靠性')) {
  throw new Error(`direction set wrong: ${JSON.stringify(collected.directions)}`)
}
if (collected.duplicateTitles.length !== 1 || collected.duplicateTitles[0].id !== 3) {
  throw new Error(`duplicate detection wrong: ${JSON.stringify(collected.duplicateTitles)}`)
}
if (collected.missingPdfs.length !== 1 || collected.missingPdfs[0].id !== 2) {
  throw new Error(`missing-PDF detection wrong: ${JSON.stringify(collected.missingPdfs)}`)
}
for (const paper of collected.papers) {
  const parsed = paperDocSchema.safeParse(paper.doc)
  if (!parsed.success) throw new Error(`mapped paper fails the runtime schema: ${parsed.error.message}`)
}
console.log('collectPapers maps, dedups, and reports the fixture library')

// ---- the written medium ------------------------------------------------------
const targetDir = path.join(root, 'target')
mkdirSync(targetDir, { recursive: true })
const targetPath = path.join(targetDir, 'library.db')
createMedium(targetPath)
writeLibrary(targetPath, collected.papers, collected.directions)
const copied = await copyPdfs(collected.papers, path.join(targetDir, 'pdfs'))
if (copied !== 2) throw new Error(`expected 2 copied pdfs, got ${copied}`)

const medium = new DatabaseSync(targetPath, { readOnly: true })
const { user_version: version } = medium.prepare('PRAGMA user_version').get()
if (version !== 1) throw new Error(`user_version must be 1, got ${version}`)
const unit = medium.prepare('SELECT name, version FROM units').get()
if (unit.name !== 'paper_management' || unit.version !== 0) throw new Error(`units stamp wrong: ${JSON.stringify(unit)}`)
const rows = medium.prepare('SELECT key, value FROM u_paper_management_papers').all()
if (rows.length !== 3) throw new Error(`expected 3 paper rows, got ${rows.length}`)
for (const row of rows) {
  const doc = JSON.parse(row.value)
  if (row.key !== `paper:${doc.id}`) throw new Error(`key mismatch: ${row.key}`)
  if (!paperDocSchema.safeParse(doc).success) throw new Error(`stored paper fails the runtime schema: ${row.key}`)
}
const dictRows = medium.prepare('SELECT key, value FROM u_paper_management_dicts').all()
if (dictRows.length !== 2) throw new Error(`expected 2 dict rows, got ${dictRows.length}`)
for (const row of dictRows) {
  const entry = JSON.parse(row.value)
  if (!dictDocSchema.safeParse(entry).success) throw new Error(`stored dict fails the runtime schema: ${row.key}`)
}
medium.close()
const pdfDir = path.join(targetDir, 'pdfs')
const pdfFiles = readdirSync(pdfDir)
if (pdfFiles.length !== 2) throw new Error(`expected 2 pdf files on disk, got ${pdfFiles.length}`)
const firstPdf = path.join(pdfDir, first.pdfPath)
if (!existsSync(firstPdf)) throw new Error('the copied pdf is missing')
if (!readFileSync(firstPdf).includes('%PDF-1.4 first')) throw new Error('the copied pdf holds the wrong bytes')
console.log('the written medium matches the runtime storage-sqlite layout')

// ---- the overwrite guard -----------------------------------------------------
let refused = false
try {
  createMedium(targetPath)
} catch (error) {
  refused = error.message.includes('already holds a')
}
if (!refused) throw new Error('createMedium must refuse an existing library')
console.log('the overwrite guard refuses an existing library')

db.close()
rmSync(root, { recursive: true, force: true })
console.log('\nIMPORT SCRIPT OK')
