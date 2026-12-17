# Agent Note: Paper watch sources are managed in conversation and from the panel

Status: implemented

English | [中文](2026-12-17-paper-source-management.zh.md)

## Problem

Sources were configurable only through the panel's add form: a configured source could never be edited, and the conversation could not touch the source list at all — the tool family answered `paper_updates`, `paper_search`, and `paper_archive`. The keyword filter required every keyword to appear in a new item, so `keywords: [fairness, robustness]` silenced every paper about only one of them. Adding a site also demanded knowing its kind up front and, for a listing, its link pattern.

## Decision

Source management has one write path with three entries. The tool, the panel form, and the smart-add prompt all end in the same `mutateSources` step — validate, save the managed list, diff baselines, sweep — so there is one validator and one error surface.

- **The `paper_sources` tool** (model-facing) answers `list`, `add`, `update`, `remove`, and `reset`. `add` takes an optional `id` plus the content fields; `update` and `remove` address a source by its existing id; `reset` drops the managed list. An unknown id returns the current list instead of an error, so the model can recover in the next turn.
- **The panel form** gains an edit mode: an existing source re-opens the form with its values and saving replaces that entry in place; the id input stays disabled because the id is the entry's address in the stored list. The **smart add** box takes a natural-language description (site, address, keywords), prepends a fixed lead that tells the assistant to use `paper_sources` — resolve the RSS link for a homepage, confirm a missing address with the user, ask for the link pattern when a listing page has none — and sends the composed prompt through the conversation.
- **Keywords match disjunctively**: a new item is reported when any keyword appears (case-insensitive) in its title, authors, or abstract; an empty list still reports everything.

A change to a content-defining field — kind, url, the link pattern's source, the PMLR volume window — deletes that source's stored record, and the next sweep re-establishes its baseline silently: the new address's existing catalogue is never reported as one burst of updates. Title and keyword edits keep the record.

## Testing

`sources.test.mjs` pins the OR semantics and keyword parsing. `sweep.test.mjs` drives `paper_sources` over the fixture server: add, a keyword-only edit that keeps the baseline, a content edit that rebases with a later baseline and reports zero new papers, the unknown-id answer, remove, and reset. `client.test.mjs` renders the edit form with the id input disabled and asserts the smart-add box sends the composed lead to the current conversation.

## Alternatives considered

- **A separate write path for the tool.** Rejected: two validators drift, and the panel would miss tool-driven changes.
- **The model rewrites the whole list on every call.** Rejected: addressing one source by id through `update` keeps the model's change small and keeps the panel's list the single source of truth.
- **The smart-add box writes `sources.json` directly.** Rejected: it would bypass the conversation — no model-visible trace, no chance to resolve an RSS link, and a second write path beside `mutateSources`.
- **Keep AND semantics and add query syntax.** Rejected: the filter has no query language today, and listing keywords means any-of to a user.

## Consequences

Keyword-only edits never re-baseline, so tuning the filter cannot replay history as updates; content edits intentionally do. Switching from AND to OR reports strictly more updates than before — intended. The tool's answers are Chinese-language strings in the plugin rather than locale keys: they address the conversation, not the panel.

## Related

The plugin's in-repo shape and its planned panel↔conversation bridges are owned by [the built-in paper watch note](../architecture/2026-12-14-built-in-paper-watch-extension.md).
