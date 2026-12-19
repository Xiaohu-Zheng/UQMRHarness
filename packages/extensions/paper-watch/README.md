# Paper watch and search

English | [中文](README.zh.md)

Watches configured research sites for newly published papers, and answers keyword searches over everything it has indexed. PMLR is built in; additional sites are configured per source.

## What it does

A background sweep runs once a day (configurable). For each source it reads the current item list, compares it with a local snapshot, records what is new, and adds every item to a **search index**. An unchanged document costs one `304`, so a daily sweep of an unchanged site is cheap.

The first sweep builds the full in-scope index. Watch starts with the last 30 publication days (today and the previous 29 local calendar days), including on upgrade when a source returns HTTP 304. Later scans include the last successful day again to catch same-day publications. A failed or partial read does not advance that source's date. The progress strip identifies the current source, shows volume or paper counts within that source and then shows the save phase.

The feed deduplicates across sources using DOI, arXiv identity without revision, canonical link, or normalized title and first author. Search retains the individual records. Undated papers remain searchable. Future dates become eligible on the publication day. Atom uses the original publication date, never the revision timestamp.

## Reviewing updates

The **Watch** tab shows the last 30 calendar days by publication date. Change the window in the toolbar. Older updates remain searchable in **History** by date, title, author, and source. Open a weekly group to review older items. Ignoring an update is reversible and does not remove its library entry or pending plan.

Saved papers stay in the feed. Open the library record from the card or retry a missing PDF. The panel reads current library status when it loads a page. The local SQLite file `monitor-history.db` beside `state.json` stores update metadata, the window setting, and ignored flags. The first visit imports retained updates. On upgrade, previous alerts are grouped by publication date and undated legacy alerts remain in History. A shorter legacy display window is reset to 30 days once.

## Coverage

The default source covers **every volume PMLR publishes** — about 349 volumes and 40,000 papers, including the unnumbered reissue series (`r0`…`r16`) — not only the newest ones. `recentVolumes: -1` is the shipped default; a narrower number windows each series independently.

A volume is read from its machine-readable `assets/bib/citeproc.yaml`, which carries titles, authors, pages, abstracts, and both links. The largest proceedings metadata files exceed ten megabytes, so on a slow link one may outlast the per-request deadline; that volume then falls back to its HTML page, which lists every paper but no abstracts. Such a volume is recorded as `abstractsMissing` and a **background backfill** retries it with a long deadline after each sweep, persisting per volume, until every paper has its abstract. Papers are always indexed and searchable by title and authors; the backfill only widens them to abstract keywords.

A volume whose read failed is retried on the next sweep, and its papers are indexed **quietly** when it succeeds — a repaired volume is not reported as a burst of new papers.

## Archiving papers into the algorithm library

The library this targets is the private `Xiaohu-Zheng/UQMRLab` repository: a Python package (`uqmrlib/`) with five research directions and **29 sub-categories** beneath them. A paper is archivable when its methodological contribution fits one of those sub-categories.

The panel's **Archive** tab, and the `paper_archive` tool, answer the same question through one shared implementation:

| Action | What it does |
|---|---|
| `analyse` | Judges one paper and returns a verdict: worth archiving or not, a confidence, the sub-category path, related categories, and the reasons. |
| `add` | Queues a paper in the local pending archive. Refused unless the verdict is positive or a `category` is given explicitly. |
| `list` | Returns the queue. |
| `remove` | Drops one entry. |
| `export` | Renders the queue as Markdown grouped by sub-category. |
| `taxonomy` | Lists the library's real categories, and reports which analysis path is in use. |

Analysis runs in one of two modes, and always says which:

- **Model analysis** asks the configured model, passing the paper's title and abstract plus the library's real taxonomy, and expects a JSON verdict. The answer is untrusted input: a path outside the taxonomy, a confidence outside 0..1, or a positive verdict naming no real category is discarded rather than stored.
- **Keyword scoring** matches the taxonomy's own terms, weighing a title hit above an abstract hit and counting distinct keywords rather than occurrences. It runs when no model route is configured, when `archive.mode` is `offline`, or when a model call fails — and the fallback is reported, never silently substituted.

**Nothing here writes to the library repository.** The pending archive is a local file beside the snapshot (`pending-archive.json`), holding each paper as judged plus the verdict, so a decision survives the index pruning it. Moving an entry into `uqmrlib` stays a deliberate, manual step: export the Markdown and place it.

**Archiving runs in two phases.** The **Plan** button in the pending area sends the phase-one task into the current session: the agent must first read and analyze the paper's PDF in full (this step is never skipped), then write a detailed Markdown reproduction-and-archive plan into `ArchReproPlan/` at the root of the workspace the sidebar has open (creating the folder when missing). The file name joins the paper key, title, and venue abbreviation, sanitized and derived server-side from the stored entry. **View plan** opens a full-page Markdown preview in the Archive tab. Switch to **Source** to edit and save. **Preview** shows unsaved edits as well.

Save manual edits before asking the agent for changes. Optionally highlight a passage, then choose **Send to chat for edits**. Choose the whole plan, a section or the selection. Describe the changes or use a suggestion. Choose **Preview message** to check the file, scope and instructions, then **Send to current chat** to submit. After the agent finishes, choose **Reload file** to read the updated plan.

**Approve** records the approval and swaps the button for **Send execution** — only then does the five-step archive flow run against the plan (reproduction test → algorithm development → copyright-header docs → code review → code archiving). Any plan edit clears the approval; approve again before executing again.

The two model services (`llm`, `agentDefaultModel`) are mounted by the composition, not by this bundle, so they are resolved lazily with `ctx.get`. A declared `inject` would keep the whole plugin inactive until both appeared, which would silently disable the watch as well.

## Where to use it

- **Paper watch** opens in the right sidebar. The **Watch** tab groups the source count, indexed paper count, last and next scan times, and **Scan now** in one overview card above the updates.
  - **Search** looks up keywords across the index when you press Enter. The panel shows 50 matches per page for a manual search. Use the controls above or below the results to move between pages or enter a page number. Clear the query to reset the search or select **Watch** to return to updates.
  - **Add to library** saves a paper from an update, a search result, or the archive queue to [Papers](../paper-management/README.md). If the library finds a duplicate, the card shows the existing record before you decide whether to add another copy.
  - After saving the record, the library downloads the PDF to the folder selected in **Papers** → **Settings**. If the download fails, the paper stays in the library. Click **Download PDF** there to retry or upload a copy from paper details. Chat and plan tasks use the local copy first and keep the source links as a fallback.
  - Click **PDF** in an update, search result or archive entry to preview the paper in a new tab. The preview uses a local library copy when available. Otherwise it fetches and validates the PDF from the source or a mirror. Previewing a paper does not add it to the library. If the preview fails, retry or follow the original link.
  - **Sources** (the sliders button): list the monitored sites and add, edit, or remove one. The form takes a kind (`feed`, `listing`, or `pmlr`), a URL, and — for `listing` — the link pattern that decides which anchors are papers. **Add with the assistant** takes a natural-language description (site address, keywords, …), sends it to the chat on the left, and the assistant configures the source from there. Saving stores the list beside the plugin's snapshot and re-scans immediately; **Reset** drops the stored list and returns to the configured sources.
- **Common source presets** group arXiv, ACL Anthology, CVPR, PMLR and selected engineering journals by research area. Select multiple entries and add them together. Existing sources are marked and kept. Presets supply feed URLs, listing patterns or conference catalogs.
- **Conference catalogs** load public PMLR, OpenReview and CVF Open Access directories. Main conferences appear before other tracks and workshops. Select individual series to read their public editions across years. CVF discovers editions and workshop menus from its official index. Refresh catalogs to retry, and cached entries remain available when a directory is unreachable.
- The catalog excludes standalone tutorials, keynotes and similar events. Ambiguous tracks such as demos and competitions require a public paper record or paper link before they appear. Unverified entries remain hidden when verification is unavailable.
- **Conference proceedings** offers a full-platform source for each provider. The first full-platform scan runs in the background with progress shown on the watch page. Inaccessible APIs and older pages that cannot be parsed are reported as scan errors.
- The existing full PMLR source stays enabled until removed in Configured. Selecting individual series alongside it retains the full scan. Remove the full source if only selected series are wanted.
- **Existing CVPR and NeurIPS Proceedings sources** use official catalogs to follow new editions. Legacy conference sources without the all-editions setting begin with the latest published edition. The original CVPR 2026 preset upgrades in place and keeps its source ID.
- **OpenReview** also retains the existing ICLR, ICML and NeurIPS main conference source IDs. Only public accepted papers are monitored. If the notes API fails, the reader uses OpenReview links in the official conference program, which may be incomplete or delayed. When available, the OpenReview publication timestamp (`pdate`) is the acceptance date. Programs and proceedings without a precise publication day contribute only to search.
  - Under **Manage sources → Journals & DBLP**, search by journal title or ISSN, check the publisher and select a journal. Crossref and OpenAlex supply public records. Built-in journal presets also use publisher feeds. The active list shows each provider’s latest result. No institutional sign-in is required.
  - Choose **DBLP** in the same tab to find a computer science conference, workshop or journal by name. The scanner reads each year covered by the publication window, follows new editions, and looks up missing publication days by DOI via OpenAlex. Year-only entries remain searchable without triggering alerts.
  - Journal scans revisit the last 30 days and cover longer gaps after downtime. DOI matches share one index entry within the journal. Records without an exact publication day remain searchable. Coverage and notification timing depend on the services indexing the article.
- **`paper_updates` tool.** `list` returns recorded updates, `check` sweeps now, `status` reports every configured source.
- **`paper_sources` tool.** Manages sources from the chat: `list` shows the current sources, `add`/`update`/`remove` change sites, `reset` returns to the configured defaults. A change to a content-defining field (address, kind, link pattern) starts a new 30-day publication window.
- **`paper_search` tool.** `query` (keywords), optional `source`, `since`, `limit`, and `abstracts`. Results carry labelled `abs:` and `PDF:` links.

Search covers the indexed title, authors and abstract excerpt (up to 480 characters). The panel and `paper_search` share four modes. All ignore case. The search mode leaves monitoring alerts and venue filters unchanged.

- **Smart** (`smart`, default) matches every concept, allowing hyphen and space variants, common English word forms, bilingual UQMR category names and selected related terms. For example, `anomaly detection` can also find `detecting anomalies`, `异常检测` and `outlier detection`. Direct matches rank first. Expanded matches show the terms that qualified them.
- **All words** (`all`) requires every content word as a substring. **Any word** (`any`) accepts one or more and prioritizes results matching more words. These modes and Smart drop common English function words when other terms remain.
- **Exact phrase** (`phrase`) keeps function words and requires the complete phrase in one field, in order. An empty query from the tool lists recent papers.

## Configuring sources

The paper index retains all discovered paper identities and metadata for search and deduplication without a fixed paper-count limit. It grows with the monitored corpus. The separate `maxEvents` setting limits updates in the state snapshot.

The plugin watches PMLR with no configuration. Sites can be managed two ways:

- **From the panel** — the sliders button opens **Monitored sources**, where adding, editing, and removing sites take effect immediately. That list is stored as `<UQMR_HOME>/plugin-data/uqmr-paper-watch/sources.json`, so it needs no profile edit and never restarts the plugin. **Reset** deletes it.
- **From configuration** — a `sources` list in the plugin's row, which serves as the default whenever no panel-managed list exists. It replaces the built-in PMLR source entirely, so include a `pmlr` entry if you still want PMLR.

```yaml
- id: pmlr-watch
  name: '@deepseek-ai/dsh-paper-watch'
  config:
    intervalMinutes: 1440      # sweep interval, at least 60
    maxEvents: 400             # updates kept in the JSON snapshot
    initialDelaySeconds: 20    # first sweep after the Host starts
    sources:
      # Built-in proceedings layout: index page lists volumes, each volume's
      # citeproc.yaml supplies titles, authors, abstracts, and links.
      - id: pmlr
        kind: pmlr
        url: https://proceedings.mlr.press
        recentVolumes: -1      # -1 = every volume (default); a number windows each series
        volumes: ['v267']      # extra volumes watched outside the window
        keywords: []           # [] = report every new paper

      # Any RSS 2.0 or Atom feed.
      - id: my-feed
        kind: feed
        url: https://example.org/feed.xml
        keywords: [fairness, robustness]   # report updates matching any keyword
        maxItems: 100

      # Any page whose items are links; hrefPattern decides which anchors count.
      - id: my-conf
        kind: listing
        url: https://example.org/accepted-papers/
        hrefPattern: '/papers/[^/]+\.html$'
        titlePattern: '^(?!Sponsor)'       # optional filter on anchor text
        maxItems: 200
```

Every source accepts `title`, `keywords`, and the shared sweep settings. `keywords` only filters which new items become **updates**: matching is case-insensitive, and a new item is reported when **any** keyword appears in its title, authors, or abstract (an empty list reports everything). The search index always covers everything a source published, so a keyword list never hides a paper from search.

Configuration errors are logged and the offending entry is skipped; the remaining sources still run.

An item's identity is `source + container + id`. PMLR paper ids are unique only inside their volume — `v350` and `v340` both publish a `banerjee26a` — so the index qualifies each one with its volume. A snapshot written before that qualification is discarded on upgrade and the next sweep re-establishes the baseline.

## Development

Both halves have a test that runs without a browser or a running Host:

```sh
node test/parse.test.mjs      # document parsers (HTML, citeproc YAML, RSS/Atom, listings)
node test/search.test.mjs     # keyword parsing, ranking, and filters
node test/publications.test.mjs # publication windows, migration and deduplication
node test/catalog.test.mjs # conference catalogs and per-venue selection
node test/conferences.test.mjs # conference rollover, migration and OpenReview fallback
node test/selection.test.mjs  # PMLR volume selection across both series
node test/abstracts.test.mjs  # abstract backfill merge
node test/archive-analysis.test.mjs  # archive taxonomy, verdicts, model-answer parsing
node test/pending-archive.test.mjs   # the pending queue and its Markdown export
node test/sweep.test.mjs      # live PMLR + local fixture feed/listing, tools, routes
node test/client.test.mjs     # client registration, copy, and every panel state
```

`test/sweep.test.mjs` serves a fixture RSS feed and link listing from a throwaway local HTTP server, adds a real PMLR source, runs a baseline sweep, searches the index, simulates one new paper on each kind of source, and exercises both tools, the three panel routes, and the legacy `/pmlr-watch/*` aliases.

## Model Experience

### Paper archive verdict request

#### What the model sees

Each judged paper gets one standalone request through `ctx.llm.stream`: a fixed Chinese system prompt that casts the model as the library's archive reviewer, embeds the real 29-sub-category taxonomy table, and demands a bare JSON verdict (`worthArchiving`, `confidence`, `primary`, `secondary`, `reasons`, `keywords`); the single user message carries the paper's title, authors, venue, and abstract, one labelled line each.

#### Token effect

The taxonomy table is a fixed cost per request; the verbatim abstract dominates input size. The reply is capped at `maxTokens: 1600` because Chinese reasons plus reasoning can exceed a tighter ceiling, and a truncated answer has no closing brace to recover from.

#### KV Cache effect

Every verdict is an independent temperature-0 request sharing only the fixed system prompt; verdict requests never join a session transcript, so there is no incremental prefix to invalidate.

## Known Limitations and Deferred Work

- **PMLR coverage is complete; other sources are not.** A `pmlr` source indexes every volume the site lists. A `conference` source starts with the latest publication and does not backfill older editions. A `feed` or `listing` scan reads what the document currently publishes.
- **Abstracts may lag behind papers.** A volume whose metadata download exceeds the request deadline is read from its HTML page, which has no abstracts. Its papers are indexed and searchable by title and authors immediately, and the background backfill adds abstracts over the following sweeps.
- **Detects additions, not edits.** A changed title or abstract on an already indexed paper is not reported as an update.
- **Large volumes are slow to read.** A PMLR volume's metadata runs from a few kilobytes to over ten megabytes; a sweep reads four at a time with a 120 s per-request deadline, and a timeout is reported as a partial failure and retried next sweep.
- **The panel needs an authenticated page.** Its routes pass the same browser-trust fence as `/api`, so only the Web GUI page (browser or Desktop window) can read them.
- **A PDF opens in a new tab, with a mirror fallback.** PMLR's 2026-generation volumes serve PDFs from raw.githubusercontent.com, which some networks cannot reach. The `PDF` button probes the official address first; when it does not answer, the button opens the same file through the jsDelivr CDN mirror and says so in the panel. When neither route answers, the panel reports it and stays put.
- **Snapshot location.** `<UQMR_HOME>/plugin-data/uqmr-paper-watch/state.json`, or `statePath` when set. Deleting it makes the next sweep re-establish every baseline.
