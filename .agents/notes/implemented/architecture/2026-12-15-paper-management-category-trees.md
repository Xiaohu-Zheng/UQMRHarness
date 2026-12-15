# Agent Note: The panel's category UI is two persistent trees seeded from the taxonomy

Status: implemented

English | [中文](2026-12-15-paper-management-category-trees.zh.md)

## Problem

The two-track fields (`direction`, `taxonomyRef`) store one category value per paper, but a real library organizes along hierarchies — a direction subdivided further, the official taxonomy subdivided into sub-categories. The panel managed the A track through an editable dictionary tab and browsed the B track through a read-only tab; neither could hold a user's own hierarchy or express that one paper belongs to several categories at once.

## Decision

Papers attach to nodes of two persistent trees through the new `categoryIds` field (`category:<id>` documents, at most 200 per paper, 8 levels deep):

- **我的文献** starts empty and is free-form; **UQMR文献** is seeded on first domain open with the taxonomy's five directions and 29 sub-categories, each seeded node recording its taxonomy path in `sourcePath` — the B-track vocabulary lives inside the tree instead of beside it.
- Attachment is many-to-many. Saving a paper derives attachments by exact name (`taxonomyRef` → the seeded node carrying that path; `direction` → a same-named mine node) and never creates a missing node: a paper matching nothing stays uncategorized. An update replaces the stored attachments only through an explicit `categoryIds` list; changing a track field without one re-derives them by name exactly as creation does, so a paper can be moved onto a freshly created same-named node without touching the picker. This extends the import rule that a wrong prefill is worse than an empty value.
- Tree CRUD answers with errors, not fallbacks: sibling name collisions, cross-tree parents, cycles, and depth overruns all reject loudly. Removing a node deletes its subtree and detaches exactly those attachments — `updatedAt` and every content field stay untouched — so the papers reappear under the tree's uncategorized row.
- The 我的文献 and UQMR文献 tabs replace the dictionary and taxonomy tabs. Each renders the always-expanded tree (per-node direct-mount counts, fixed 全部文献/未分类 rows, add/rename/remove on hover) beside the selected subtree's searchable, paged paper list; the paper form multi-selects across both trees.

## Alternatives considered

- **One tree with two roots.** Rejected: the seeded official vocabulary and a personal hierarchy in one namespace would make every CRUD guard conditional on which subtree a node sits in, and a browse view could no longer separate "how I organize" from "the official vocabulary".
- **Auto-create unmatched nodes from monitor saves.** Rejected: monitor `direction` values are free strings; one node per spelling grows a junk forest the user must prune, while staying uncategorized is visible and one click to fix.
- **Fuzzy or normalized name matching for auto-attachment.** Rejected: silent near-misses are worse than honest non-matches; exact-name matching keeps "why is this paper attached here?" answerable by the user.
- **Keep the dictionary tab and add a tree tab beside it.** Rejected: the dictionary's remaining job is feeding the direction filter and the import mapping; keeping a management tab for it while trees exist asks the user to learn two category UIs for one library.

## Consequences

- `matchTreeCategories` runs inside `addPaper` and, when an update changes a track field without an explicit list, inside `updatePaper`, so model-tool saves, monitor saves, and form edits land on the trees without any tool or bridge changes; papers stored before trees existed stay uncategorized until edited (no migration, no backfill sweep).
- Rename and move compose through one `PUT /paper-management/tree/<id>` (either `name` or `parentId`, or both); the current panel exposes add/rename/remove only, leaving move to API clients.
- `categoryIds` defaults to `[]` in the zod schema, so documents stored before the field keep reading as uncategorized.
- The tree snapshot (`tree()`), the exact-name derivation, and cascade removal are pinned in `service.test.mjs`; the client test now scripts fourteen state slots for the tree views and the category chips.
