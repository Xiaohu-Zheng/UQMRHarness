# Paper management

English | [中文](README.zh.md)

A personal paper library: every paper is one JSON record in the `paper_management` SQLite domain, categorized on two annotation tracks and two persistent category trees, with its PDF stored locally. The plugin ships the `paperLibrary` service, the `paper_library` model tool, and a right-Sidebar panel; the paper-watch panel saves interesting papers into the same service.

## The library record

One paper is one document under `paper:<id>` in the domain's `papers` table: `id` (`pm_<base36 time>_<hex>`, sorts by creation), `title`, `link`, `pdfPath` (relative to the PDF root), `pdfUrl`, `planFile`, `planApproval`, `codeLink`, `direction`, `taxonomyRef`, `categoryIds`, `abstract`, `keywords`, `authors`, `publicationDate`, `createdAt`/`updatedAt`, `source` (`manual`, `monitor`, `search`, or `pending` — where it entered), `sourceRef` (the stable origin reference, e.g. the monitor item key), `archiveStatus` (`none`, `pending`, `archived`), and `notes`. Zod schemas in `src/spec.js` validate every record at the durable boundary — on domain open and on every write.

The domain's second table, `dicts`, holds the A-track dictionary under `dict:<kind>:<name>`, with `kind` `direction`. Writing a paper with a `direction` adds the matching dictionary entry automatically. The third table, `categories`, holds the two category trees under `category:<id>`.

## Two-track categories

- **A track — free dictionary.** `direction` is a plain string backed by a dictionary that fills itself in as papers arrive, so the library can carry any category scheme a user already has (imported libraries arrive this way).
- **B track — the UQMRLab taxonomy.** `taxonomyRef` is a sub-category path from the shared `@deepseek-ai/dsh-paper-taxonomy` package (five directions, 29 sub-categories), served verbatim by the `/paper-management/taxonomy` route; the UQMR文献 tree's seeded nodes carry the same vocabulary.

The two tracks are independent: a record may carry either, both, or neither. A `taxonomyRef` is stored as given — the panel picks from the real taxonomy, but the store does not re-validate the path.

The add and edit forms use the same hierarchical dropdown for both fields. **My papers** accepts any category level, a saved direction, or free text. **UQMR papers** groups preset subcategories by direction and only allows selecting a subcategory. Choose “Uncategorized” or “Unaligned” to clear the corresponding field.

## Category trees

In **My papers** and **UQMR papers**, drag a card onto a category to move it. Starting a drag opens a hidden sidebar. Hover over a collapsed branch to reveal its children. The sidebar and results scroll independently. When collapsed, the sidebar reopens from the button beside the search field.

A drop sends `PUT /paper-management/paper-category` with `paperId` and `categoryId`. It replaces all memberships in the destination tree with that exact node and preserves the other tree. Personal categories set `direction` from the node name. UQMR categories set `taxonomyRef` from the preset path or clear it for custom nodes, which remain linked by ID.

Every paper can also attach to any number of nodes across two persistent trees — the `categoryIds` field (at most 200 per paper). **我的文献** is free-form; **UQMR文献** is seeded on first open with the taxonomy's five directions and 29 sub-categories, so its names are the B-track vocabulary. Trees grow to 8 levels; the tree routes create nodes, rename and move them (same tree, cycle- and depth-checked), and remove a node together with its subtree — the removal detaches exactly those attachments, so the papers fall into the tree's 未分类 row.

Saving a paper derives its attachments by exact name: a `taxonomyRef` matches the seeded UQMR node carrying that path, and a `direction` matches a same-named 我的文献 node. The form never sends `categoryIds` — an edit re-derives attachments only for the track whose field changed, while an explicit `categoryIds` list always wins. Nothing is created automatically — a paper matching nothing stays uncategorized, and `/paper-management/paper-category` then attaches or detaches one node at a time. The panel reads one tree as a snapshot (`GET /paper-management/tree?which=mine|uqmr`) with per-node direct-mount counts, and lists a subtree's or the uncategorized papers through the papers route's `category`/`uncategorized` filters.

## Duplicate handling

Adding a paper whose `sourceRef` matches an existing record, or whose title matches after normalization (case, whitespace, and punctuation folded away), returns `{ status: 'duplicated', field, existing }` instead of writing. The marker is a structured result, not an error — the caller decides the user experience. The panel shows the stored copy with an explicit **仍要添加** escape; the model tool reports the existing id and asks for `force: true`; a `force` add skips the check. Updating a paper runs the same check against other records and refuses a colliding title.

## PDF files

When you add a paper from Paper Watch, the library saves the record first. It then tries to download the PDF into the current root as `<paperId>.pdf`. A failed download leaves the record and links intact. Click **View local PDF** to open the saved file in a new tab. Paper details also show its local path. If the PDF has not been saved, click **Download PDF** to retry. The library checks the current and previous roots first. Older PMLR records with only a landing page can also download a copy. During manual downloads, automatic saves and Paper Watch previews, the library tries mirrors before retrying temporary failures. It makes up to three rounds of requests within two minutes. It can also retry individual byte ranges on supported GitHub raw files. After downloading, click **View local PDF**. If the download fails, the panel explains why and keeps the original link available without opening a failed URL. You can also upload a copy in paper details. In local sessions the `paper_library` tool’s `get` action reports the verified absolute path when available and includes fallback links.

- **Upload** — `POST /paper-management/pdf?paper=<id>` carries the raw bytes (content-type `application/pdf`, at most 64 MiB). The file is written to the PDF root in effect as `<paperId>.pdf` before the record changes, so a failed write leaves the library untouched.
- **Open** — `GET /paper-management/pdf/<id>` streams the stored file back as `application/pdf`; the panel opens it in a new tab. A paper without a PDF, and a recorded file missing from disk, answer a 404 with a reason — never a silent fallback. A stored `pdfPath` that escapes the root is refused.
- **Root** — the PDF root resolves in three steps: the user override the panel settings write to `<UQMR_HOME>/plugin-data/uqmr-paper-management/settings.json` (effective on the next read, no restart), then the plugin `Config.pdfRoot` row, then the default under plugin-data. **Reset** deletes the override.
- **Migration** — changing the root records the previous root; `POST /paper-management/settings/migrate-pdfs` copies every still-referenced file from there into the root now in effect. The copy is additive and repeatable: old files stay where they are, and a second run only fills what is still missing. The result reports `moved`, `skipped`, and `missing`.

### Sending PDFs to an SSH workspace

In an SSH session, ask the agent to copy library PDFs to a folder such as `UQMRHernessTest`. Workspace Write uses the usual approval prompt. In Full Access, review the scope, destination and download choice in the separate transfer card and choose **仅本次上传** to allow this batch only. Skipping, cancelling or typing a reply grants no permission. If the card is unavailable, the transfer stops. The SSH worker creates missing directories even when the server blocks `bwrap`. Cached files travel over the current SSH connection and require no internet access on the server.

In SSH sessions, `paper_library` returns transfer instructions for `get`. Use `export_pdf` with a workspace-relative `directory` and either one `id` or `all=true`. The Host checks the current and previous PDF roots. Set `downloadMissing=true` to also try fetching missing copies on the Host. Each file is verified with SHA-256 before publication. Existing files are never replaced. The result counts uploaded, identical, failed and unprocessed entries.

## Access and discovery

In Settings, enable Unpaywall by supplying a contact email. The Host stores it locally and sends it with DOI lookups to Unpaywall. Disable the integration to delete it. Direct downloads and open copies use the same PDF validation.

Desktop users can enable each publisher separately. Select the institution on the publisher page and sign in there. The isolated profile retains the session subject to the publisher’s expiry policy. Reopen the portal after restarting the app to enable retries. Clear the profile to sign out locally. After public downloads fail, the panel tries supported publisher URLs for enabled profiles. Some providers require a separate browser or manual PDF upload.

In a paper’s detail view, request OpenAlex citation counts, references, citing works and recommendations. The request sends the DOI or, if absent, the title. Only a unique exact match is used. The graph distinguishes citation direction from recommendations and shows a subset of results.

## Where to use it

Each paper card shows its archive status. Set **Archive status** when adding or editing a paper. New papers saved from the pending archive start as **Pending**. Once the archive is complete, mark the paper **Archived**. Approval and sending an execution request leave the status unchanged.

Use **Abstract** to read the summary and **Send to chat** to ask about the paper in the current conversation. **Assess** uses Paper Watch to evaluate the library title and abstract, including manual entries. It shows the recommendation, confidence, suggested category when available and reasons. This check does not queue or archive a paper.

Choose **View plan** in the library, either category tree or a paper's details to preview Markdown across the panel. Switch to **Source** to edit, then **Preview** to check unsaved changes. Going back keeps your category, filters, page and scroll position.

Save manual edits before asking the agent for changes. Optionally highlight a passage, then choose **Send to chat for edits**. Choose the whole plan, a section or the selection and enter instructions or use a suggestion. Choose **Preview message**, then **Send to current chat** to submit. After the agent finishes, choose **Reload file**.

**Draft plan** sends a task and library reference to the current conversation. Plans live under `ArchReproPlan/` in the current workspace. Papers added from the archive queue reuse the same file. Review the saved revision before approving it. **Approve** applies only to that revision in this workspace. Click **Send for execution** separately to start the task.

- **Papers** opens in the right sidebar. The plugin’s event stream refreshes the active tab when another client, including Paper watch or the `paper_library` tool, changes the library, categories, or settings.
  - **Library** lets you search titles, abstracts, authors, and keywords, filter by source, and switch between a grid and a compact list with 30 papers per page. Each grid card shows the title, authors when available, and archive status. For papers imported from the archive queue, check the source in the paper details. The grid switches to one column in a narrow sidebar.
  - **My papers** and **UQMR papers** each pair a collapsible category tree with a searchable, paged list of papers in the selected subtree. The tree shows counts and lets you add, rename, or delete categories.
  - **Settings** shows the PDF root, its source, and the migration report. You can reset the root here.
- **`paper_library` tool** — `list` (paged), `search` (every word must match), `get`, `add` (title required), `remove`, `note` (replace notes), and `taxonomy` (the five directions and 29 sub-categories). Adding an existing paper reports the stored copy instead of writing a duplicate; pass `force: true` to add it anyway.
- **Paper-watch bridge** — the paper-watch panel's 加入文献库 buttons post to `/paper-watch/library/save`, which forwards into this service via `ctx.get('paperLibrary')`. A missing paper-management plugin answers a semantic 503 there; this plugin never depends on paper-watch.

## Configuration

```yaml
- id: paper-management
  name: '@deepseek-ai/dsh-paper-management'
  config:
    pdfRoot: ''   # optional PDF storage root; unset means <UQMR_HOME>/plugin-data/uqmr-paper-management/pdfs
```

The bundle's composition inserts the plugin by default (`cordis.patch.yml`); the `paper_management` SQLite domain is routed by the bundle's storage-domain row.

## Migrating from iLumR

`scripts/import-ilumr-papers.mjs` is a one-shot migration from the iLumR desktop library. It reads `ilumr.db` (`paper_library` joined with `paper_categories`) and the uploaded PDFs, never writing to the iLumR side, and writes a fresh storage-sqlite medium plus flat `<id>.pdf` files. The default mode is a dry run reporting counts, duplicate titles, and missing PDFs; `--apply` performs the write. iLumR's `category_id` becomes the A-track `direction` and its dictionary entry; the B-track `taxonomyRef` stays empty — a wrong prefill is worse than an empty one. The script refuses a target that already holds a `paper_management` unit; it never overwrites an existing library.

```sh
node scripts/import-ilumr-papers.mjs --ilumr <iLumR backend dir> --target <plugin-data dir> [--pdf-root <dir>] [--apply]
```

## Development

Both halves have tests that run without a browser or a running Host:

```sh
node test/spec.test.mjs        # record schemas, key shapes, title normalization
node test/store.test.mjs       # PDF-root resolution and the user-override file
node test/service.test.mjs     # CRUD, dedup, dictionaries, category trees, PDFs, settings, routes, tool
node test/client.test.mjs      # client registration, copy, and every panel state
node test/import-script.test.mjs  # the iLumR migration against a fixture database
```

`test/service.test.mjs` mounts the service on a stand-in context with a storage backend and exercises every route and the tool end to end; `test/import-script.test.mjs` builds a fixture iLumR database and verifies the mapping, the dedup, and the written medium against the runtime schema.

## Model Experience

### Paper library tool request

#### What the model sees

One tool call, `paper_library`, whose description states the dedup semantics and the `force` escape. Replies are Chinese Markdown: a `list` or `search` reply is one line per paper, `- [id] title（direction / source / PDF）`; `get` renders every stored field; `taxonomy` renders the five directions with all 29 sub-category paths.

#### Token effect

The taxonomy block is a fixed cost per call — every direction and sub-category path, regardless of the library's size. A list page is capped at 200 lines; `get` embeds the abstract and notes verbatim, up to their 20,000-character caps each.

#### KV Cache effect

Tool calls and replies join the session transcript, so growth is append-only. A repeated `taxonomy` call re-sends the same fixed block and invalidates the incremental prefix; one call per session is enough, since the taxonomy is immutable at runtime.

## Known Limitations and Deferred Work

- **Single-process SQLite.** The storage backend uses the synchronous `DatabaseSync` driver with no multi-process write protection; one Host process owns the library.
- **Removing a paper keeps its PDF file.** `removePaper` deletes only the record; the file stays under the PDF root and the migration report never references it.
- **The panel needs an authenticated page.** Its routes pass the same browser-trust fence as `/api`, so only the Web GUI page (browser or Desktop window) can read them.
- **`taxonomyRef` is stored as given.** The store does not re-validate the sub-category path; only the panel and the `taxonomy` action know the real list.
