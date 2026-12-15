/**
 * Unit tests for the durable declaration: the domain spec, the key helpers,
 * title normalization, id generation, and both record schemas.
 */
import assert from 'node:assert/strict'
import {
  CATEGORY_TREES, categoryDocSchema, categoryKey, dictDocSchema, dictKey, newCategoryId, newPaperId,
  normalizeTitle, paperDocSchema, paperKey, paperLibraryDomainSpec,
} from '../src/spec.js'

// The domain declaration: name is unit-safe and all three tables are
// declared, with the version held at 0 (the SQLite backend creates new
// tables in place, so an existing library opens without a migration).
assert.equal(paperLibraryDomainSpec.name, 'paper_management')
assert.equal(paperLibraryDomainSpec.version, 0)
assert.deepEqual(Object.keys(paperLibraryDomainSpec.tables).sort(), ['categories', 'dicts', 'papers'])
assert.deepEqual(CATEGORY_TREES, ['mine', 'uqmr'])

// Table keys.
assert.equal(paperKey('pm_ab_01'), 'paper:pm_ab_01')
assert.equal(dictKey('direction', '不确定性量化'), 'dict:direction:不确定性量化')
assert.equal(dictKey('algorithm', 'Active Subspaces'), 'dict:algorithm:Active Subspaces')

// Title normalization strips case, whitespace, and punctuation.
assert.equal(normalizeTitle('  Robust  Estimation! '), 'robustestimation')
assert.equal(normalizeTitle('Robust-Estimation (2024)'), 'robustestimation2024')
assert.equal(normalizeTitle('不确定性量化（UQ）方法'), '不确定性量化uq方法')

// Ids: base36 stamp plus hex tail, matching the schema pattern.
const id = newPaperId(1_700_000_000_000)
assert.match(id, /^pm_[0-9a-z]+_[0-9a-f]+$/)
assert.notEqual(newPaperId(1_700_000_000_000), newPaperId(1_700_000_000_000))

// The paper schema accepts a minimal document and fills the defaults.
const now = Date.now()
const base = {
  id: newPaperId(now),
  title: 'A Paper',
  createdAt: now,
  updatedAt: now,
  source: 'manual',
  archiveStatus: 'none',
}
const parsed = paperDocSchema.parse(base)
assert.equal(parsed.title, 'A Paper')
assert.equal(parsed.link, '')
assert.equal(parsed.pdfPath, '')
assert.deepEqual(parsed.keywords, [])
assert.deepEqual(parsed.authors, [])

// Titles are trimmed; everything else passes through.
assert.equal(paperDocSchema.parse({ ...base, title: '  P2  ' }).title, 'P2')
assert.equal(paperDocSchema.parse({ ...base, taxonomyRef: 'uq/method' }).taxonomyRef, 'uq/method')

// Malformed documents are rejected at the durable boundary.
assert.throws(() => paperDocSchema.parse({ ...base, title: '' }), /title/)
assert.throws(() => paperDocSchema.parse({ ...base, id: 'not-an-id' }))
assert.throws(() => paperDocSchema.parse({ ...base, updatedAt: now - 1 }))
assert.throws(() => paperDocSchema.parse({ ...base, source: 'elsewhere' }))
assert.throws(() => paperDocSchema.parse({ ...base, archiveStatus: 'maybe' }))
assert.throws(() => paperDocSchema.parse({ ...base, keywords: [123] }))

// Papers default to no category attachments; a non-string id is rejected.
assert.deepEqual(paperDocSchema.parse(base).categoryIds, [])
assert.throws(() => paperDocSchema.parse({ ...base, categoryIds: [123] }))

// The category schema fills the defaults and validates the tree vocabulary.
const category = categoryDocSchema.parse({
  id: newCategoryId(now), tree: 'mine', parentId: '', name: ' 我的方向 ',
  sourcePath: '', position: 0, createdAt: now, updatedAt: now,
})
assert.equal(category.parentId, '')
assert.equal(category.sourcePath, '')
assert.equal(category.name, '我的方向')
assert.throws(() => categoryDocSchema.parse({ ...category, tree: 'other' }))
assert.throws(() => categoryDocSchema.parse({ ...category, name: '' }))
assert.throws(() => categoryDocSchema.parse({ ...category, updatedAt: now - 1 }))
assert.throws(() => categoryDocSchema.parse({ ...category, id: 'not-an-id' }))

// Category keys and ids match their stored forms.
assert.equal(categoryKey('cat_ab_01'), 'category:cat_ab_01')
assert.match(newCategoryId(now), /^cat_[0-9a-z]+_[0-9a-f]+$/)
assert.notEqual(newCategoryId(now), newCategoryId(now))

// The dictionary schema validates the kind vocabulary and timestamps.
const entry = dictDocSchema.parse({ kind: 'direction', name: '不确定性量化', createdAt: now, updatedAt: now })
assert.equal(entry.name, '不确定性量化')
assert.throws(() => dictDocSchema.parse({ kind: 'other', name: 'x', createdAt: now, updatedAt: now }))
assert.throws(() => dictDocSchema.parse({ kind: 'direction', name: '  ', createdAt: now, updatedAt: now }))
assert.throws(() => dictDocSchema.parse({ kind: 'direction', name: 'x', createdAt: now, updatedAt: now - 1 }))

console.log('spec.test: ok')
