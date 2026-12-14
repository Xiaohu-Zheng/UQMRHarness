# Agent Note: The research paper watch is a built-in extension, not a user plugin

Status: implemented

English | [中文](2026-12-14-built-in-paper-watch-extension.zh.md)

## Problem

The paper watch (PMLR sweep, keyword search over the indexed corpus, archive-worthiness verdicts) lived as an external user plugin linked into one developer's profile (`@local/dsh-pmlr-watch` under `E:\ResearchReference`). That shape cannot ship: every UQMR Harness installation must open with the feature present, and the planned panel↔conversation bridges (prompt injection, tool-call-driven panel state) need the plugin inside the repository's own gates.

## Decision

The plugin enters the repository as `packages/extensions/paper-watch` (`@deepseek-ai/dsh-paper-watch`, private) and is mounted by the `dsh-web-app` bundle — the same layer that owns every other browser-surface row — so any web-profile installation gets it without profile edits:

- the bundle's `cordis.patch.yml` gains one dual-face row (`id: pmlr-watch`) carrying the plugin's default config (daily sweep over all PMLR volumes);
- the plugin keeps its own `cordis.patch.yml` (`dsh.bundle.patch`) so `dsh plugin` installation still works for out-of-tree use;
- the package name aligns with the storage directory the plugin has always used: state and index live under `DSH_HOME/plugin-data/dsh-paper-watch/`, addressed independently of the package name, so an existing corpus (40k+ papers) survives the rename with no migration;
- the client module id and panel id follow the new package name; tool names (`paper_updates`, `paper_search`, the archive tool) are unchanged.

Phase 1 lands the plugin verbatim (plain ESM JavaScript at the package root, the nine standalone `test/*.mjs` suites running under plain Node). Phase 2 (separate work) converts the sources to strict TypeScript under `src/`, ports the suites to `tests/*.spec.ts`, and closes the per-file 100% coverage gap — the sources stay out of `src/` until then precisely so the coverage gate does not silently pass an unported corpus.

## Alternatives considered

- **Keep it as a user-plugin link.** Rejected: the feature would exist only on machines that copied the external repository, and the bridges would have to reach across a profile boundary the repository does not own.
- **Fold it into `dsh-web-app`'s own runtime plugin.** Rejected: the watch is a self-contained domain (sweeper, store, tools, panel) with its own tests and config; a separate package keeps the bundle patch a one-row mount.

## Consequences

- The per-file 100% coverage gate does not yet cover this package; phase 2 must either close the gap or add named, justified exemptions per file before moving sources under `src/`.
- The plugin's README still describes the external-plugin install path; it needs a rewrite when phase 2 lands.
- The panel↔conversation bridges (prompt injection from a paper card, tool-call-driven panel state, long-task progress) build on this package as an in-repo dependency.
