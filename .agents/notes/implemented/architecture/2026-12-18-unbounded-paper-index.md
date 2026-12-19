# Agent Note: Paper watch retains indexed identities without a count limit

Status: implemented

English | [中文](2026-12-18-unbounded-paper-index.zh.md)

## Problem

The watch uses the indexed source and item identifiers to distinguish new papers from known ones. Removing old entries at a fixed count can make the next sweep report the same papers as new again.

## Decision

The sweep retains every indexed paper without a count limit. The JSON index remains the source for search and identity comparison. The independent `maxEvents` setting bounds update events in the state snapshot.

The Host ranks all matches before returning a page. The panel requests 50 papers at a time for manual searches and retains the submitted filters and page size when paging through an agent search. This keeps the response bounded while making the full result set accessible.

The panel and tool use the same local search modes. Smart search expands selected concepts using the bilingual taxonomy and a small vocabulary. Requiring each concept prevents a generic word such as “detection” from admitting unrelated papers. The result carries the evidence for expansions, and paging retains the chosen mode.

## Alternatives considered

**Raise the limit.** Any finite limit can eventually discard identities and cause repeated updates.

**Move the index to SQLite.** A database could reduce the cost of loading a large index, but requires a storage migration. Retaining the existing format avoids that migration for the count-limit change.

## Consequences

Index size and the memory and write costs of loading and saving it grow with the corpus. Installations with very large corpora may need a database-backed index in the future. Entries already removed cannot be recovered from the index alone.

## Testing

`unlimited-index.test.mjs` sweeps a local feed with a legacy count setting and verifies that old identities remain searchable and do not generate repeat updates.
