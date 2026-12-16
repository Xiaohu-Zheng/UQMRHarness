/**
 * Durable storage-domain declaration for the paper library.
 *
 * One SQLite-backed domain (routed by the bundle's storage-domain row) holds
 * three tables: `papers` — one JSON document per paper under `paper:<id>` —
 * `dicts` — the free-form A-track dictionary entries under
 * `dict:<kind>:<name>` — and `categories` — the nodes of the two hierarchical
 * category trees (mine / UQMR) papers attach to. Record schemas are zod,
 * validated at the durable boundary when the domain opens and on every write.
 */

import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'

/** Where a record entered the library. */
export const PAPER_SOURCES = ['manual', 'monitor', 'search', 'pending']
/** Per-paper archive bookkeeping against the UQMRLab taxonomy. */
export const ARCHIVE_STATUSES = ['none', 'pending', 'archived']
/**
 * Dictionary kinds the storage schema accepts. `algorithm` is retired with
 * the algorithmName field: writes reject it, and stale entries left by older
 * media are dropped when the service opens the domain.
 */
export const DICT_KINDS = ['direction', 'algorithm']
/** The dictionary kind still written. */
export const DICT_KIND_ACTIVE = 'direction'
/** The two hierarchical category trees a paper can attach to. */
export const CATEGORY_TREES = ['mine', 'uqmr']

/** Longest accepted title, matching the migration's guard. */
export const TITLE_MAX = 500
/** Longest accepted category-node name. */
export const CATEGORY_NAME_MAX = 200
/** Deepest category chain accepted: root-level nodes are depth 1. */
export const CATEGORY_MAX_DEPTH = 8

const timestampSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const stringListSchema = z.array(z.string().trim().min(1).max(200)).max(100)
const optionalText = (max) => z.string().max(max).default('')

/** One paper record exactly as stored under `paper:<id>`. */
export const paperDocSchema = z.object({
  id: z.string().regex(/^pm_[0-9a-z]+_[0-9a-f]+$/, {
    message: 'paper id must be pm_<base36 time>_<hex random>',
  }),
  title: z.string().trim().min(1).max(TITLE_MAX),
  link: optionalText(2000),
  pdfPath: optionalText(300),
  pdfUrl: optionalText(4096),
  planFile: optionalText(300),
  planApproval: optionalText(64),
  codeLink: optionalText(2000),
  direction: optionalText(100),
  taxonomyRef: optionalText(300),
  abstract: optionalText(20000),
  keywords: stringListSchema.default([]),
  authors: stringListSchema.default([]),
  publicationDate: optionalText(40),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  source: z.enum(PAPER_SOURCES),
  sourceRef: optionalText(300),
  archiveStatus: z.enum(ARCHIVE_STATUSES),
  notes: optionalText(20000),
  /** Ids of the category nodes (across both trees) the paper attaches to. */
  categoryIds: z.array(z.string().min(1).max(100)).max(200).default([]),
}).refine((paper) => paper.updatedAt >= paper.createdAt, {
  message: 'paper updatedAt must not precede createdAt',
})

/** One A-track dictionary entry exactly as stored under `dict:<kind>:<name>`. */
export const dictDocSchema = z.object({
  kind: z.enum(DICT_KINDS),
  name: z.string().trim().min(1).max(200),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).refine((entry) => entry.updatedAt >= entry.createdAt, {
  message: 'dictionary updatedAt must not precede createdAt',
})

/**
 * One node of a category tree exactly as stored under `category:<id>`. A
 * `parentId` of `''` means a root-level node; `sourcePath` is set only on
 * the seeded UQMR nodes and mirrors the taxonomy path a paper's
 * `taxonomyRef` names, so saves can auto-attach by name.
 */
export const categoryDocSchema = z.object({
  id: z.string().regex(/^cat_[0-9a-z]+_[0-9a-f]+$/, {
    message: 'category id must be cat_<base36 time>_<hex random>',
  }),
  tree: z.enum(CATEGORY_TREES),
  parentId: z.string().max(100).default(''),
  name: z.string().trim().min(1).max(CATEGORY_NAME_MAX),
  sourcePath: z.string().max(300).default(''),
  position: z.number().int().nonnegative(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
}).refine((category) => category.updatedAt >= category.createdAt, {
  message: 'category updatedAt must not precede createdAt',
})

/** The table key holding one paper record. */
export const paperKey = (id) => `paper:${id}`
/** The table key holding one dictionary entry. */
export const dictKey = (kind, name) => `dict:${kind}:${name}`
/** The table key holding one category node. */
export const categoryKey = (id) => `category:${id}`

/**
 * The case-, whitespace-, and punctuation-insensitive title form used for
 * fuzzy deduplication: two titles equal here count as the same paper.
 * @param title - raw title.
 * @returns the normalized form.
 */
export function normalizeTitle(title) {
  return String(title).toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
}

/**
 * New paper id: a base36 millisecond stamp plus a random hex tail, so ids
 * sort by creation and never collide in practice.
 * @param now - creation time.
 * @returns the id.
 */
export function newPaperId(now = Date.now()) {
  return newRecordId('pm', now)
}

/**
 * New category-node id: the same stamp-plus-tail shape under `cat_`.
 * @param now - creation time.
 * @returns the id.
 */
export function newCategoryId(now = Date.now()) {
  return newRecordId('cat', now)
}

/**
 * One record id: a base36 millisecond stamp plus a random hex tail, so ids
 * sort by creation and never collide in practice.
 * @param prefix - the id prefix (`pm` / `cat`).
 * @param now - creation time.
 * @returns the id.
 */
function newRecordId(prefix, now = Date.now()) {
  const stamp = now.toString(36)
  const tail = Array.from({ length: 8 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  return `${prefix}_${stamp}_${tail}`
}

/**
 * The whole domain declaration: identity, version, and the three tables. The
 * name must stay a valid unit name (`UNIT_NAME_RE`) because it doubles as
 * the backend unit name. The version stays at 0 across the categories-table
 * addition: the SQLite backend lazily creates declared tables, so existing
 * media gain the empty table on the next open without a version bump.
 */
export const paperLibraryDomainSpec = defineDomain({
  name: 'paper_management',
  version: 0,
  tables: {
    papers: domainTable(paperDocSchema),
    dicts: domainTable(dictDocSchema),
    categories: domainTable(categoryDocSchema),
  },
})
