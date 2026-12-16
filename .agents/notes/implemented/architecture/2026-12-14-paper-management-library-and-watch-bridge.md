# Agent Note: The paper library is a standalone provider reached through a runtime bridge

Status: implemented

English | [中文](2026-12-14-paper-management-library-and-watch-bridge.zh.md)

## Problem

The iLumR desktop app owns a personal paper library — records, per-direction dictionaries, PDF files — that UQMR Harness must absorb. The structural question is how that library relates to the existing paper-watch extension: they share domain data (papers, directions) but do different jobs, the watch sweeping and judging archive-worthiness, the library storing and serving. Coupling them wrongly would either trap the library inside the watch package or leave the watch unable to load whenever the library is absent.

## Decision

The library enters as `packages/extensions/paper-management` (`@deepseek-ai/dsh-paper-management`, private, plain-JS like [the built-in watch](2026-12-14-built-in-paper-watch-extension.md)) and the two extensions meet at exactly one seam:

- the `paperLibrary` service (storage-domain SQLite documents: `papers` and `dicts`) is the only surface other packages consume; the `dsh-web-app` bundle mounts the plugin together with its storage rows (`storages/paper-management.db`, domain route `paper_management → sqlite`), so a web-profile install carries both;
- paper-watch consumes the service through its `POST /paper-watch/library/save` bridge route, which resolves `paperLibrary` lazily via `ctx.get` inside the handler — never a declarative `inject` — so a missing library leaves the watch fully loadable, and the bridge answers a save attempt with a semantic `503 library-unavailable` instead of a bare 404;
- duplicate detection (exact `sourceRef` plus normalized-title match) returns a structured `duplicated` marker; nothing is silently deduplicated, and the caller decides the UX — the watch panel offers an explicit "still add" pass that resends with `force`;
- categories are two-track: track A is a free per-library dictionary (directions, algorithms), track B is the uqmrlib taxonomy served by the `packages/extensions/paper-taxonomy` package as the single source of truth that the watch's archive analysis already re-exports; `taxonomyRef` is stored as given, unvalidated beyond shape;
- the PDF root is two-track configuration too: the `pdfRoot` config default, overridden by the panel's user settings file (`DSH_HOME/plugin-data/dsh-paper-management/settings.json`, applied immediately); every root change records the previous root, so referenced PDFs stay migratable additively and never get deleted from the old root;
- iLumR data enters once through `scripts/import-ilumr-papers.mjs`, a read-only one-way importer that maps iLumR categories into track-A dictionary entries, leaves `taxonomyRef` empty, and refuses to write into a library that already carries a `paper_management` unit.

The two clients also render independently. Each owns its card layout and uses the [dock](../feature/2026-12-13-sidebar-panel-dock-placement.md) for the panel title. They use the same UQMR theme colors, visible keyboard focus, and reduced motion preference. The dock can shrink while the window stays wide, so the library grid chooses its column count from the available panel width.

## Alternatives considered

- **A declarative `inject` of `paperLibrary` into paper-watch.** Rejected: it turns an optional neighbor into a startup dependency; with the library not assembled, the watch plugin would sit in PENDING and the whole monitoring feature would vanish behind an unrelated package.
- **Fold the library into paper-watch.** Rejected: the two own different lifecycles and data shapes (sweep corpus versus curated records, dictionaries, PDF files), and the bridges planned by [the built-in watch note](2026-12-14-built-in-paper-watch-extension.md) assume an independently addressable library package.
- **Share the taxonomy in place from paper-watch's `lib/archive-taxonomy.js`.** Rejected: that forces either a reverse dependency (library → watch) or a copy that drifts; extracting the pure-data `paper-taxonomy` package keeps every consumption one-way.
- **Backfill track-B `taxonomyRef` during the iLumR import by fuzzy category match.** Rejected: iLumR category names carry no guarantee of mapping onto the uqmrlib taxonomy; a wrong prefill would poison later archive analysis, while an empty value stays honest and editable.

## Consequences

- The bridge is a runtime contract, not an assembly guarantee: a missing library surfaces only when a save is attempted, and `packages/extensions/paper-watch/test/library-link.test.mjs` pins both assemblies (with and without paper-management) — the 503, the passthrough of `added`/`duplicated`, and the `force` resend.
- `taxonomyRef` leniency moves track-B consistency to callers: the import leaves it empty and the panel picks values from the shared taxonomy, so the store enforces nothing beyond shape.
- Records passed through "still add" can coexist under normalized-equal titles; title dedup is advisory, and `sourceRef` remains the precise key.
- The single-process SQLite stance (pre-release, one user, one process) is what makes the KV-document store and the plain importer safe; the package README records it as a known limitation.
