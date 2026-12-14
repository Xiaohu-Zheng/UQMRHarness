# Paper taxonomy

English | [中文](README.zh.md)

The UQMRLab algorithm taxonomy as one shared source: the five research directions of the private `Xiaohu-Zheng/UQMRLab` repository and the twenty-nine archiveable sub-packages beneath them, plus the lookups and prompt rendering over them. The list lives nowhere else — every consumer imports this module, so the analysis must answer in this vocabulary rather than in free text.

## Exports

- `DIRECTIONS` — the five top-level directions (`id`, `zh`, `en`, `summary`), in the order the library documents them.
- `CATEGORIES` — every archiveable sub-category as a real library path (`path` such as `uncertainty_analysis/uncertainty_propagation`, `zh`, `en`, the model-facing `covers` description, and the `keywords` that power the offline scoring path).
- `findCategory(path)` — one category by its exact library path, or `null`.
- `directionOf(path)` — the owning direction for a path, or `null`.
- `taxonomyForPrompt()` — the whole table rendered as one line per category (`path (zh): covers`), for embedding in a model prompt.

## Consumers

The paper-watch archive analysis judges papers and names archive paths through this table; the paper-management library serves it verbatim over `/paper-management/taxonomy` and browses it in the panel's 分类 tab. The keyword lists are not the whole judgement — a model reads the paper's title and abstract; they exist so the same taxonomy can also answer offline and so a prompt can show what each path covers.

## Model Experience

None, as the package is a static data table and registers no prompt, tool, or schema; consumers own every model request built from it.

#### KV Cache effect

Any cost the table incurs is paid inside a consumer's own request — for example the archive verdict prompt embeds `taxonomyForPrompt()` verbatim — so the caching behavior is the consumer's, not this package's.

## Known Limitations and Deferred Work

- **The table is fixed in this package.** Adding a UQMRLab sub-category, or supporting a second library's taxonomy, means editing `CATEGORIES` here and re-verifying the consumers' tests that pin the 5/29 counts.
