/**
 * Paper watch — host half.
 *
 * Watches configured research sites for new papers and answers keyword queries
 * over everything it has indexed. Two surfaces read that state: the model tools
 * (`paper_updates`, `paper_search`) and the right-Sidebar panel served by
 * `client.js` over read-only JSON routes registered here.
 *
 * Supported source kinds:
 *  - `conference` — rolling CVPR, NeurIPS and OpenReview main conferences.
 *  - `pmlr` — the built-in PMLR proceedings layout. The site index lists volumes;
 *    each volume's machine-readable `assets/bib/citeproc.yaml` carries titles,
 *    authors, pages, abstracts, and links, so a volume is read from one document.
 *    Older volumes fall back to the volume HTML page.
 *  - `feed` — any RSS 2.0 or Atom document.
 *  - `listing` — an announcement page whose items are links; the source names
 *    which hrefs count.
 *
 * With no `sources` configured the plugin watches PMLR as before, so an existing
 * profile keeps working unchanged.
 */

import { normalizeConfig } from './lib/config.js'
import { findDblp } from './lib/dblp.js'
import { findJournals } from './lib/journals.js'
import { SOURCE_PRESETS } from './lib/source-presets.js'
import { cachedCatalog, getCatalog } from './lib/catalog.js'
import { searchMode, searchPapers } from './lib/search.js'
import { normalizeSource } from './lib/sources.js'
import { indexPath, loadIndex, loadState, paperKey, saveState, stateFile } from './lib/store.js'
import { analysePaper, normaliseVerdict } from './lib/archive-analysis.js'
import { DIRECTIONS, CATEGORIES, findCategory, directionOf } from './lib/archive-taxonomy.js'
import {
  addPending, loadPending, markExported, planFileNameFor, removePending, renderPendingMarkdown, setPlanApproved,
} from './lib/pending-archive.js'
import { PLAN_MAX_BYTES, PlanError, readPlanFile, resolvePlanFile, writePlanFile } from './lib/plan.js'

/** Leave a status page visible while the browser waits for the PDF navigation. */
function previewPage(req, res, status, reason, paper) {
  const zh = !/^en/i.test(req.headers['accept-language'] ?? '')
  const messages = {
    loading: ['正在加载论文 PDF…', 'Loading the paper PDF…'],
    missing: ['当前列表中未找到这篇论文的 PDF。', 'This paper has no PDF in the current list.'],
    unavailable: ['PDF 预览服务未启用。', 'The PDF preview service is unavailable.'],
    invalid: ['来源返回的文件不完整或不是 PDF。', 'The source returned an incomplete or invalid PDF.'],
    tooLarge: ['文件超过 64 MiB 的预览上限。', 'The file exceeds the 64 MiB preview limit.'],
    network: ['暂时无法从论文来源或镜像获取 PDF。', 'The PDF source and mirrors are currently unavailable.'],
  }
  const message = (messages[reason] ?? messages.network)[zh ? 0 : 1]
  let original = ''
  try {
    const url = new URL(paper?.url || paper?.pdf)
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
      const href = url.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
      original = '<a rel="noreferrer" href="' + href + '">' + (zh ? '前往原文' : 'Open original') + '</a>'
    }
  } catch { /* No usable publisher link. */ }
  const loading = reason === 'loading'
  if (loading) {
    const params = new URL(req.url, 'http://localhost').searchParams
    params.delete('loading')
    res.setHeader('refresh', '0; url=?' + params)
  }
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'",
  })
  res.end('<!doctype html><meta charset="utf-8"><title>UQMR · PDF</title>'
    + '<style>body{font:16px system-ui;max-width:36em;margin:18vh auto;padding:20px;color:#383447}'
    + 'a{color:#6546c4;margin-right:24px}progress{accent-color:#6546c4}</style><h2>' + message + '</h2>'
    + (loading ? '<progress></progress>' : '<a href="">' + (zh ? '重试' : 'Retry') + '</a>' + original))
}

/** The index file's path, for the tool's status report. */
const indexPathLabel = (file) => indexPath(file)
import {
  clearUserSources, loadUserSources, rawSources, saveUserSources, validateSources,
} from './lib/user-sources.js'
import { historyPaper, libraryStatuses, readHistory, recordEvents, updateHistory } from './lib/history.js'
import { sweep, backfillAbstracts } from './lib/watch.js'

/** Routes owned by this plugin. */
const ROUTE_PDF = '/paper-watch/pdf'
const ROUTE_STATE = '/paper-watch/state.json'
const ROUTE_REFRESH = '/paper-watch/refresh'
const ROUTE_SEARCH = '/paper-watch/search'
const ROUTE_SOURCES = '/paper-watch/sources'
const ROUTE_ARCHIVE = '/paper-watch/archive'
const ROUTE_ARCHIVE_ANALYSE = '/paper-watch/archive/analyse'
const ROUTE_ARCHIVE_PENDING = '/paper-watch/archive/pending'
const ROUTE_ARCHIVE_APPROVE = '/paper-watch/archive/pending/approve'
const ROUTE_ARCHIVE_PLAN = '/paper-watch/archive/plan'
const ROUTE_ARCHIVE_EXPORT = '/paper-watch/archive/export'
const ROUTE_ARCHIVE_TAXONOMY = '/paper-watch/archive/taxonomy'
const ROUTE_EVENTS = '/paper-watch/events'
/** The consumer bridge into the paper-management library. */
const ROUTE_LIBRARY_SAVE = '/paper-watch/library/save'

/** Legacy routes kept so a stale panel keeps working across the upgrade. */
const ROUTE_LEGACY_STATE = '/pmlr-watch/state.json'
const ROUTE_LEGACY_REFRESH = '/pmlr-watch/refresh'

/**
 * Render one update event as a Markdown line for the model.
 * @param event - stored event.
 * @returns one line.
 */
function eventLine(event) {
  const where = event.container === '' ? '' : `[${event.container}] `
  const authors = event.authors === '' ? '' : ` — ${event.authors}`
  const pages = event.pages === '' ? '' : ` (pp. ${event.pages})`
  const links = []
  if (event.url !== null && event.url !== undefined) links.push(`abs: ${event.url}`)
  if (event.pdf !== null && event.pdf !== undefined) links.push(`PDF: ${event.pdf}`)
  return `- ${where}${event.title}${authors}${pages}${links.length === 0 ? '' : `\n    ${links.join('\n    ')}`}`
}

/**
 * Render one indexed paper as a Markdown block for the model.
 * @param paper - indexed paper.
 * @param withAbstract - whether to append its abstract.
 * @returns the block lines.
 */
function paperBlock(paper, withAbstract) {
  const lines = [`- ${paper.container === '' ? '' : `[${paper.container}] `}${paper.title}`]
  const meta = []
  if (paper.expansions?.length) meta.push('扩展匹配 · ' + paper.expansions.join(' / '))
  if (paper.authors !== '') meta.push(paper.authors)
  if (paper.pages !== '') meta.push(`pp. ${paper.pages}`)
  if (paper.publishedAt !== null) meta.push(paper.publishedAt)
  if (paper.sourceId !== '') meta.push(paper.sourceId)
  if (meta.length > 0) lines.push(`    ${meta.join(' · ')}`)
  // Both links, labelled: a bare URL does not say which one downloads the paper.
  if (paper.url !== null) lines.push(`    abs: ${paper.url}`)
  if (paper.pdf !== null) lines.push(`    PDF: ${paper.pdf}`)
  if (withAbstract && paper.abstract !== '') lines.push(`    摘要：${paper.abstract.slice(0, 400)}${paper.abstract.length > 400 ? '…' : ''}`)
  return lines
}

/**
 * The state document the Sidebar panel and the tools read.
 * @param state - stored snapshot.
 * @param settings - normalized settings, for the source list.
 * @param options - `limit` for events, and `indexedPapers` for the index size.
 * @returns a JSON-safe summary.
 */
function publicState(state, settings, options = {}) {
  const limit = Number.isFinite(options.limit) ? Math.max(1, Math.min(400, Math.trunc(options.limit))) : 200
  const configured = settings.sources.map((source) => {
    const record = state.sources[source.id]
    return {
      id: source.id,
      kind: source.kind,
      title: source.title,
      url: source.url,
      keywords: source.keywords,
      baselineAt: record?.baselineAt ?? null,
      lastCheckAt: record?.lastCheckAt ?? null,
      ...(record?.statuses ? { statuses: record.statuses } : {}),
      lastError: record?.lastError ?? null,
      items: record?.itemCount ?? 0,
    }
  })
  return {
    lastCheckAt: state.lastCheckAt,
    nextCheckAt: state.nextCheckAt,
    lastCheckOk: state.lastCheckOk,
    lastError: state.lastError,
    lastSweep: state.lastSweep ?? null,
    // A full sweep runs for minutes; the panel shows where it is instead of
    // appearing frozen on the previous counts.
    scan: options.scan ?? null,
    sources: configured,
    indexedPapers: Number.isFinite(options.indexedPapers) ? options.indexedPapers : 0,
    historyAvailable: true,
    totalUpdates: state.events.length,
    newPapers: state.events.filter((event) => event.kind === 'paper').length,
    events: state.events.slice(0, limit),
  }
}

/**
 * Render one source as a compact line for the model.
 * @param source - normalized source.
 * @returns one line.
 */
function sourceLine(source) {
  const keywords = source.keywords.length === 0 ? '全部论文' : `关键词（任一命中即提醒）${source.keywords.join('、')}`
  const coverage = source.kind === 'pmlr'
    ? `，${source.recentVolumes < 0 ? '全站所有卷' : `最新 ${source.recentVolumes} 个卷`}`
    : ''
  return `- ${source.id}（${source.kind}）${source.title}：${source.url}，${keywords}${coverage}`
}

/**
 * Drop the stored record of every source whose content-defining fields changed
 * or whose id returns after having been managed before, so the next sweep
 * builds the index with a new 30-day publication window. Title and keyword edits keep the record: they never
 * reclassify stored papers.
 * @param file - absolute snapshot path.
 * @param before - effective sources prior to the change.
 * @param after - effective sources after the change.
 * @returns the ids whose baseline was reset.
 */
async function resetChangedBaselines(file, before, after) {
  const previous = new Map(before.map((source) => [source.id, source]))
  const { state } = await loadState(file)
  const reset = []
  for (const source of after) {
    if (state.sources[source.id] === undefined) continue
    const old = previous.get(source.id)
    const contentChanged = old === undefined
      || old.kind !== source.kind
      || old.url !== source.url
      || old.issn !== source.issn
      || (old.hrefPattern?.source ?? null) !== (source.hrefPattern?.source ?? null)
      || (old.recentVolumes ?? null) !== (source.recentVolumes ?? null)
      || (old.seriesKey ?? null) !== (source.seriesKey ?? null)
      || (old.venueTemplate ?? null) !== (source.venueTemplate ?? null)
      || (old.cvfSeries ?? null) !== (source.cvfSeries ?? null)
      || (old.allVolumes ?? false) !== (source.allVolumes ?? false)
    if (!contentChanged) continue
    delete state.sources[source.id]
    reset.push(source.id)
  }
  if (reset.length > 0) await saveState(file, state)
  return reset
}

/**
 * Plugin body.
 * @param ctx - Cordis plugin context.
 * @param config - the row's `config` mapping.
 */
export function apply(ctx, config) {
  const { settings: configured, errors } = normalizeConfig(config)
  const file = stateFile(configured.statePath)
  for (const problem of errors) ctx.logger?.warn?.(`paper-watch: configuration problem — ${problem}`)
  if (errors.length > 0) {
    ctx.logger?.warn?.('paper-watch: the invalid source entries above were skipped; the remaining sources still run')
  }

  // Server-Sent-Events fan-out for the panel: tool executions and mutations
  // push small notices, and every open panel tab refetches what a notice
  // names. The stream itself is registered with the routes below.
  const sseClients = new Set()
  const broadcast = (event) => {
    if (sseClients.size === 0) return
    const frame = `data: ${JSON.stringify(event)}\n\n`
    for (const res of sseClients) res.write(frame)
  }

  /**
   * Wrap one tool execute so the panel sees the agent working: a start notice
   * when the call begins and a done notice when it settles, whatever the
   * outcome.
   * @param tool - the tool name the panel displays.
   * @param execute - the unwrapped execute.
   * @returns the wrapped execute.
   */
  const withAgentNotice = (tool, execute) => async (args, exec) => {
    broadcast({ kind: 'agent', tool, phase: 'start' })
    try {
      return await execute(args, exec)
    } finally {
      broadcast({ kind: 'agent', tool, phase: 'done' })
    }
  }

  /**
   * The effective settings: the configured defaults, with the reader's own source
   * list substituted when one exists.
   *
   * The panel manages that list at runtime, so it is read on every sweep and every
   * panel request instead of being captured at activation. Keeping it out of the
   * profile patch means adding a site never rewrites a file the profile owns and
   * never restarts the plugin.
   */
  const effectiveSettings = async () => {
    const loaded = await loadUserSources(file, configured)
    if (loaded.error !== undefined) ctx.logger?.warn?.(`paper-watch: ${loaded.error}`)
    if (loaded.entries === null) return configured
    const validated = validateSources(loaded.entries, configured)
    if (validated.error !== undefined) {
      ctx.logger?.warn?.(`paper-watch: stored source list rejected — ${validated.error}`)
      return configured
    }
    return { ...configured, sources: validated.sources }
  }

  let running = null
  /** Progress of the sweep in flight, or null when none is running. */
  let progress = null
  /** Keep the backfill task so the next sweep can safely take over writes. */
  let backfill = null
  let scheduleNext

  /**
   * Start the abstract backfill if it is not already running.
   *
   * It runs after the sweep has been saved and never blocks the panel or a tool
   * call: a volume's metadata can take many minutes on a slow link.
   */
  const startBackfill = () => {
    const controller = new AbortController()
    const task = backfillAbstracts(ctx, configured, file, controller.signal)
      .then((result) => {
        if (result === undefined) return
        ctx.logger?.info?.(
          `paper-watch: abstract backfill filled ${result.filled} paper(s) in ${result.volumes.length} volume(s)`
          + `, ${result.remaining} volume(s) still pending`,
        )
      })
      .catch((error) => { ctx.logger?.warn?.(`paper-watch: abstract backfill failed: ${String(error)}`) })
      .finally(() => { backfill = null })
    backfill = { controller, task }
  }

  /**
   * Run one sweep, sharing a single in-flight operation between callers.
   * @param signal - optional cancellation.
   * @returns the sweep summary.
   */
  const runSweep = (signal) => {
    if (running !== null) return running
    progress = { phase: 'starting', done: 0, total: 0 }
    // Backfill also writes the snapshot. Stop it before reading a fresh one
    // so a late abstract cannot roll the completed scan back to an older state.
    backfill?.controller.abort()
    running = Promise.resolve(backfill?.task)
      .then(effectiveSettings)
      .then((settings) => sweep(ctx, settings, {
        signal,
        onProgress: (update) => { progress = { ...update, at: Date.now() } },
      }))
      .then((summary) => {
        // Abstracts for HTML-read volumes arrive after the sweep is saved.
        startBackfill()
        return summary
      })
      .finally(() => {
        running = null
        progress = null
        scheduleNext?.()
      })
    return running
  }

  /**
   * Validate and save a candidate source list, then sweep so callers report
   * real outcomes. A source whose content-defining fields changed, or whose id
   * returns after having been removed, loses its stored record and starts from
   * a fresh publication window.
   * @param entries - raw source entries, as the panel or a tool composed them.
   * @returns `{ sources, added, reset, sweep }`, or `{ error }` from the validator.
   */
  const mutateSources = async (entries) => {
    const previous = await effectiveSettings()
    const validated = validateSources(entries, configured)
    if (validated.error !== undefined) return { error: validated.error }
    await saveUserSources(file, entries)
    // A source absent from the stored state is new: report which are new
    // rather than leaving the caller to guess.
    const known = new Set(Object.keys((await loadState(file)).state.sources))
    const added = validated.sources.filter((source) => !known.has(source.id)).map((source) => source.id)
    const reset = await resetChangedBaselines(file, previous.sources, validated.sources)
    // Platform-wide catalogs can contain thousands of editions. Save immediately
    // and let the shared progress view report the background scan.
    if (validated.sources.some(source => (added.includes(source.id) || reset.includes(source.id))
      && (['dblp', 'journal', 'review-catalog'].includes(source.kind) || (source.kind === 'cvf' && !source.cvfSeries)))) {
      void Promise.resolve(running).catch(() => {}).then(() => runSweep())
        .catch(error => ctx.logger?.warn?.('paper-watch: background scan failed: ' + String(error)))
      return { sources: validated.sources, added, reset, sweep: { newPapers: 0, errors: [], pending: true } }
    }
    let swept = null
    try {
      swept = await runSweep()
    } catch (error) {
      swept = { newPapers: 0, errors: [String(error instanceof Error ? error.message : error)] }
    }
    return { sources: validated.sources, added, reset, sweep: swept }
  }

  // Background sweep. It never wakes an agent: the panel and the tools read
  // whatever the last sweep stored.
  ctx.effect(() => {
    let timer
    // Manual and scheduled runs share one clock, matching the displayed nextCheckAt.
    scheduleNext = () => {
      clearTimeout(first)
      clearTimeout(timer)
      const delay = Math.max(60_000, Math.trunc(configured.intervalMinutes * 60_000))
      timer = setTimeout(() => {
        void runSweep()
          .catch((error) => { ctx.logger?.warn?.(`paper-watch: scheduled sweep failed: ${String(error)}`) })
      }, delay)
      timer.unref?.()
    }
    const first = setTimeout(() => {
      void runSweep()
        .catch((error) => { ctx.logger?.warn?.(`paper-watch: first sweep failed: ${String(error)}`) })
    }, configured.initialDelaySeconds * 1000)
    first.unref?.()
    ctx.logger?.info?.(
      `paper-watch: watching ${configured.sources.length} configured source(s) every ${configured.intervalMinutes} minute(s), `
      + `snapshot at ${file}`,
    )
    return () => {
      scheduleNext = undefined
      clearTimeout(first)
      clearTimeout(timer)
      backfill?.controller.abort()
    }
  }, 'paper-watch: background sweep')

  /**
   * Services the archive analysis depends on, captured through `inject` so the
   * plugin works whether or not the deployment mounts them.
   *
   * `llm` streams a model call; `agentDefaultModel` answers which provider and model
   * the user has configured. Both are optional: archive analysis then falls back to
   * keyword scoring, and says so.
   */
  /**
   * Resolve a service lazily.
   *
   * `ctx.get` reads the store without an inject requirement, which matters here:
   * the model services are mounted by the composition, not by this bundle, and a
   * declared `inject` would keep the whole plugin inactive until they appeared.
   * A reader without them still gets keyword scoring.
   * @param name - the service name.
   * @returns the service, or null when unavailable.
   */
  const lookup = (name) => {
    try {
      const value = typeof ctx.get === 'function' ? ctx.get(name) : undefined
      return value === undefined || value === null ? null : value
    } catch {
      return null
    }
  }

  /**
   * The model route archive analysis calls.
   *
   * The default-model service carries the user's configured selection; a deployment
   * without it falls back to the configured override in the plugin's `archive.model`,
   * and then to the offline path.
   * @returns `{ provider, model, reasoningEffort }`, or null when no route is known.
   */
  const resolveModelRoute = () => {
    const service = lookup('agentDefaultModel')
    if (service !== null && typeof service.currentSelection === 'function') {
      try {
        const selection = service.currentSelection()
        if (selection !== null && typeof selection === 'object'
          && typeof selection.provider === 'string' && selection.provider.length > 0
          && typeof selection.model === 'string' && selection.model.length > 0) {
          return { provider: selection.provider, model: selection.model, reasoningEffort: selection.reasoningEffort }
        }
      } catch (error) {
        ctx.logger?.warn?.(`paper-watch: default model route unavailable — ${String(error)}`)
      }
    }
    const override = configured.archive?.model
    if (override !== undefined) {
      return override
    }
    return null
  }

  /**
   * Analyse one paper for archiving.
   *
   * This is the single implementation behind both the panel route and the tool, so
   * they cannot drift apart.
   * @param paper - the paper to judge.
   * @param options - `mode` ('auto' | 'offline'), `signal`.
   * @returns `{ verdict, note, route }`.
   */
  const analyseForArchive = async (paper, options = {}) => {
    const route = resolveModelRoute()
    const mode = options.mode === 'offline' ? 'offline' : (configured.archive?.mode ?? 'auto')
    const llm = lookup('llm')
    const hasModel = route !== null && llm !== null && typeof llm.stream === 'function'
    const result = await analysePaper(paper, {
      stream: hasModel ? llm.stream.bind(llm) : undefined,
      route: hasModel ? route : undefined,
      mode: mode === 'offline' ? 'offline' : 'auto',
      signal: options.signal,
    })
    return {
      verdict: result.verdict,
      note: result.note ?? null,
      route: hasModel ? { provider: route.provider, model: route.model } : null,
    }
  }

  /**
   * Project one index entry into the shape the analysis reads.
   *
   * The recorded event truncates its abstract to 280 characters for the update list;
   * analysis reads the index's fuller copy.
   * @param paper - an index entry.
   * @returns a paper shaped like a search hit.
   */
  const toAnalysisShape = (paper) => ({
    // The real index key, so a pending entry is stored under an unambiguous id even
    // when the caller named the paper by its event id.
    key: paper.key,
    title: paper.title,
    authors: paper.authors,
    abstract: paper.abstract,
    url: paper.url,
    pdf: paper.pdf,
    container: paper.container,
    volume: paper.volume,
    publishedAt: paper.publishedAt,
    sourceId: paper.sourceId,
  })

  /**
   * Resolve the index entry a caller names.
   *
   * A search hit carries the index key (`<sourceId>\0<itemId>`), but the update list
   * shows recorded events, whose id is `paper:<sourceId>:<itemId>`. Both name the
   * same paper, so both must resolve — otherwise the panel's archive button fails on
   * exactly the list a reader is most likely to press it in.
   * @param key - an index key, an event id, or a paper URL.
   * @returns the paper shaped like a search hit, or null.
   */
  const paperByKey = async (key) => {
    const index = await loadIndex(file)
    const direct = index.papers[key]
    if (direct !== undefined) return toAnalysisShape(direct)

    // `paper:<sourceId>:<itemId>` — the recorded-update form.
    const eventMatch = /^paper:([^:]+):(.+)$/.exec(key)
    if (eventMatch !== null) {
      const [, sourceId, itemId] = eventMatch
      const fromEvent = index.papers[paperKey(sourceId, itemId)]
      if (fromEvent !== undefined) return toAnalysisShape(fromEvent)
    }

    // A bare URL is unambiguous enough to accept as a last resort.
    if (/^https?:\/\//.test(key)) {
      const byUrl = Object.values(index.papers).find((paper) => paper.url === key)
      if (byUrl !== undefined) return toAnalysisShape(byUrl)
    }
    const archived = historyPaper(file, key) ?? (eventMatch && historyPaper(file, paperKey(eventMatch[1], eventMatch[2])))
    return archived ? toAnalysisShape(archived) : null
  }

  // Model tools: the update watch, and keyword search over the index.
  ctx.inject(['tools'], (scoped) => {
    scoped.effect(() => scoped.tools.register({
      name: 'paper_updates',
      description: 'List papers newly published on the sites a background watch is monitoring, or refresh that watch. '
        + 'The first sweep indexes all in-scope papers and shows 30 days of publications. Later sweeps report new publications across sources once. '
        + 'use paper_search to look something up across everything indexed.',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'check', 'status'],
            description: 'list: return recorded updates; check: sweep every source now and return what is new; status: report the watch state.',
          },
          limit: { type: 'integer', description: 'Maximum number of updates to return; default 20, maximum 100.' },
          source: { type: 'string', description: 'Only return updates of one configured source id.' },
        },
        required: ['action'],
      },
      output: {
        schema: { type: 'string' },
        render(_args, value) {
          return [{ type: 'text', text: String(value) }]
        },
      },
      execute: withAgentNotice('paper_updates', async (args, exec) => {
        const object = args !== null && typeof args === 'object' ? args : {}
        const action = String(object.action ?? 'list')
        const requested = Number(object.limit)
        const limit = Number.isFinite(requested) ? Math.min(100, Math.max(1, Math.trunc(requested))) : 20
        const sourceId = typeof object.source === 'string' ? object.source.trim() : ''

        if (action === 'check') {
          const result = await runSweep(exec.signal)
          broadcast({ kind: 'state' })
          const { state } = await loadState(file)
          const lines = []
          const fresh = result.sources.filter((entry) => entry.new > 0)
          if (fresh.length === 0) {
            lines.push(result.errors.length === 0
              ? '检查完成，没有发现新论文。'
              : `检查完成，没有发现新论文；但部分请求失败：${result.errors.join('; ')}`)
          } else {
            lines.push(`检查完成：新论文 ${result.newPapers} 篇（${fresh.map((entry) => `${entry.id} ${entry.new}`).join('，')}）。`)
            if (result.errors.length > 0) lines.push(`部分请求失败：${result.errors.join('; ')}`)
          }
          const baseline = result.sources.filter((entry) => entry.baseline === true)
          if (baseline.length > 0) {
            lines.push(`已为 ${baseline.map((entry) => entry.id).join('、')} 建立检索索引，首次显示近 30 天发表的论文，之后按发表日期去重提醒。`)
          }
          for (const notice of result.notices ?? []) lines.push(`提示：${notice}`)
          const shown = state.events.filter((event) => sourceId === '' || event.sourceId === sourceId).slice(0, limit)
          if (shown.length > 0) {
            lines.push('')
            lines.push('最近的更新：')
            lines.push(...shown.map(eventLine))
          }
          return lines.join('\n')
        }

        const { state } = await loadState(file)
        if (action === 'status') {
          const settings = await effectiveSettings()
          const index = await loadIndex(file)
          const indexed = Object.keys(index.papers).length
          const next = state.nextCheckAt === null ? '尚未安排' : new Date(state.nextCheckAt).toLocaleString()
          const sourceLines = settings.sources.map((source) => {
            const record = state.sources[source.id]
            const keywords = source.keywords.length === 0 ? '全部论文' : `关键词 ${source.keywords.join('、')}`
            const coverage = source.kind === 'pmlr'
              ? `${source.recentVolumes < 0 ? '全站所有卷' : `最新 ${source.recentVolumes} 个卷`}`
              : ''
            return `- ${source.id}（${source.kind}）${source.title}：${record?.itemCount ?? 0} 条，${keywords}${coverage === '' ? '' : `，${coverage}`}`
              + `${record?.lastError === null || record?.lastError === undefined ? '' : `，最近错误 ${record.lastError}`}`
          })
          return [
            `监测源：${settings.sources.length} 个`,
            ...sourceLines,
            `已索引论文：${indexed} 篇（可用于关键词检索）`,
            `最近检查：${state.lastCheckAt ?? '尚未检查'}（${state.lastCheckOk === true ? '成功' : state.lastCheckOk === false ? '部分失败' : '无记录'}）`,
            `下次检查：${next}`,
            `记录中的更新：${state.events.length} 条`,
            `快照文件：${file}`,
            `索引文件：${indexPathLabel(file)}`,
            ...(state.lastError === null || state.lastError === undefined ? [] : [`最近错误：${state.lastError}`]),
            ...(index.problem === null ? [] : [`索引提示：${index.problem}`]),
          ].join('\n')
        }

        const events = state.events.filter((event) => sourceId === '' || event.sourceId === sourceId)
        if (events.length === 0) {
          const which = sourceId === '' ? '任何监测源' : `监测源 ${sourceId}`
          return `自基线以来，${which}没有记录到新论文。`
        }
        const shown = events.slice(0, limit)
        return [
          `记录到的更新（显示 ${shown.length} 条，共 ${events.length} 条）：`,
          '',
          ...shown.map(eventLine),
        ].join('\n')
      }),
    }), 'paper-watch: paper_updates tool')

    scoped.effect(() => scoped.tools.register({
      name: 'paper_sources',
      description: 'Manage the monitored sources of the background paper watch: list them, add one, update one, remove one, or reset to the configured defaults. '
        + 'A changed url, kind, link pattern, or volume window re-establishes that source\'s baseline, so already-published papers are never reported as new. '
        + 'Keywords are a reminder filter: a new paper mentioning any keyword is reported as an update, and every paper stays indexed and searchable regardless. '
        + 'Use paper_updates to read recorded updates and paper_search to query the index.',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'add', 'update', 'remove', 'reset'],
            description: 'list: show every source; add: register a new source; update: change one source\'s fields; remove: drop one source; reset: discard the panel-managed list and return to the configured sources.',
          },
          id: { type: 'string', description: 'Source id. Required by update and remove; give one on add so later updates stay stable.' },
          kind: { type: 'string', enum: ['feed', 'listing', 'pmlr', 'conference'], description: 'conference: rolling catalog at https://openaccess.thecvf.com/ (CVPR), https://proceedings.neurips.cc/ or https://openreview.net/group?id={ICLR|ICML|NeurIPS}.cc. feed: an RSS/Atom document; listing: an announcement page whose paper links match hrefPattern; pmlr: the PMLR proceedings platform.' },
          url: { type: 'string', description: 'The feed or page address; required by add.' },
          title: { type: 'string', description: 'Optional display name.' },
          keywords: { type: 'string', description: 'Comma-separated keywords for the update filter; a new paper mentioning any of them is reported. Empty string clears the filter.' },
          hrefPattern: { type: 'string', description: 'Listing kind only: a regular expression over link addresses deciding which links are papers, e.g. /papers/[^/]+\\.html$.' },
          recentVolumes: { type: 'integer', description: 'PMLR kind only: window of the newest volumes per series; -1 watches every volume.' },
        },
        required: ['action'],
      },
      output: {
        schema: { type: 'string' },
        render(_args, value) {
          return [{ type: 'text', text: String(value) }]
        },
      },
      execute: withAgentNotice('paper_sources', async (args, exec) => {
        const object = args !== null && typeof args === 'object' ? args : {}
        const action = String(object.action ?? 'list')

        if (action === 'list') {
          const settings = await effectiveSettings()
          return [
            `监测源：${settings.sources.length} 个`,
            ...settings.sources.map((source) => sourceLine(source)),
          ].join('\n')
        }

        if (action === 'reset') {
          await clearUserSources(file)
          const settings = await effectiveSettings()
          return ['已清除面板管理的来源列表，回到插件配置的默认来源：',
            ...settings.sources.map((source) => sourceLine(source))].join('\n')
        }

        // add / update / remove share one path: read the raw entries, apply the
        // change, and commit through the same validate-save-rebase-sweep path
        // the panel POST uses.
        const loaded = await loadUserSources(file, configured)
        if (loaded.error !== undefined) return `来源列表不可读：${loaded.error}`
        const base = loaded.entries !== null
          ? loaded.entries
          : rawSources((await effectiveSettings()).sources)
        const patch = {}
        if (typeof object.kind === 'string' && object.kind.length > 0) patch.kind = object.kind
        if (typeof object.url === 'string' && object.url.trim().length > 0) patch.url = object.url.trim()
        if (typeof object.title === 'string') patch.title = object.title
        if (typeof object.keywords === 'string') patch.keywords = object.keywords
        if (Array.isArray(object.keywords)) patch.keywords = object.keywords
        if (typeof object.hrefPattern === 'string') patch.hrefPattern = object.hrefPattern
        if (object.recentVolumes !== undefined && object.recentVolumes !== null && object.recentVolumes !== ''
          && Number.isFinite(Number(object.recentVolumes))) {
          patch.recentVolumes = Math.trunc(Number(object.recentVolumes))
        }
        const id = typeof object.id === 'string' ? object.id.trim() : ''

        if (action === 'add') {
          if (patch.url === undefined) return '缺少 url：请给出要监测的 feed 或列表页地址。'
          // The id is add-only: an update must keep matching by the existing id.
          const entry = { ...patch, ...(id.length > 0 ? { id } : {}) }
          const result = await mutateSources([...base, entry])
          if (result.error !== undefined) return `来源未保存：${result.error}`
          return [
            `已添加来源 ${result.added.join('、')}。`,
            result.reset.length === 0 ? '' : `已重新建立基线：${result.reset.join('、')}（其存量论文不作为新增报告）。`,
            `已重扫：新论文 ${result.sweep.newPapers} 篇${result.sweep.errors.length === 0 ? '' : `；部分请求失败：${result.sweep.errors.join('; ')}`}`,
          ].filter((line) => line.length > 0).join('\n')
        }

        if (action === 'update') {
          if (id.length === 0) return '缺少 id：请给出要更新的来源 id。'
          if (Object.keys(patch).length === 0) return '没有给出任何要修改的字段。'
          const position = base.findIndex((entry, at) => {
            const normalized = normalizeSource(entry, configured, at)
            return normalized.error === undefined && normalized.source.id === id
          })
          if (position === -1) {
            const settings = await effectiveSettings()
            return `没有 id 为 ${id} 的来源。现有来源：\n${settings.sources.map((source) => sourceLine(source)).join('\n')}`
          }
          const merged = { ...base[position], ...patch }
          // A new non-listing kind drops the stale pattern; a new listing kind
          // keeps the provided one, and its absence fails the validator loudly.
          if (patch.kind !== undefined && patch.kind !== base[position].kind && patch.kind !== 'listing') delete merged.hrefPattern
          const entries = base.slice()
          entries[position] = merged
          const result = await mutateSources(entries)
          if (result.error !== undefined) return `来源未保存：${result.error}`
          return [
            `已更新来源 ${id}。`,
            result.reset.length === 0 ? '' : `已重新建立基线：${result.reset.join('、')}（其存量论文不作为新增报告）。`,
            `已重扫：新论文 ${result.sweep.newPapers} 篇${result.sweep.errors.length === 0 ? '' : `；部分请求失败：${result.sweep.errors.join('; ')}`}`,
          ].filter((line) => line.length > 0).join('\n')
        }

        if (action === 'remove') {
          if (id.length === 0) return '缺少 id：请给出要移除的来源 id。'
          const entries = base.filter((entry, at) => {
            const normalized = normalizeSource(entry, configured, at)
            return !(normalized.error === undefined && normalized.source.id === id)
          })
          if (entries.length === base.length) {
            const settings = await effectiveSettings()
            return `没有 id 为 ${id} 的来源。现有来源：\n${settings.sources.map((source) => sourceLine(source)).join('\n')}`
          }
          const result = await mutateSources(entries)
          if (result.error !== undefined) return `来源未移除：${result.error}`
          return `已移除来源 ${id}。已重扫：新论文 ${result.sweep.newPapers} 篇`
            + `${result.sweep.errors.length === 0 ? '' : `；部分请求失败：${result.sweep.errors.join('; ')}`}`
        }

        return `未知 action "${action}"：可用 list、add、update、remove、reset。`
      }),
    }), 'paper-watch: paper_sources tool')

    scoped.effect(() => scoped.tools.register({
      name: 'paper_search',
      description: 'Search the papers a background watch has indexed from the monitored sites, by keyword. '
        + 'Matches titles, authors and indexed abstract excerpts. Smart mode expands common word forms and selected bilingual terms. '
        + 'Use it to find papers on a topic, or to check whether a specific paper was already published.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Keywords. An empty query lists the newest indexed papers.' },
          mode: { type: 'string', enum: ['smart', 'all', 'any', 'phrase'],
            description: 'Smart (default) requires all concepts. Use all for every literal keyword, any for alternatives, phrase for a contiguous phrase.' },
          source: { type: 'string', description: 'Restrict to one configured source id.' },
          volume: { type: 'string', description: 'Restrict to one container id, such as a PMLR volume "v306".' },
          container: { type: 'string', description: 'Restrict to papers whose venue label contains this text.' },
          since: { type: 'string', description: 'Only papers published on or after this date, as YYYY-MM-DD.' },
          limit: { type: 'integer', description: 'Maximum results; default 20, maximum 100.' },
          abstracts: { type: 'boolean', description: 'Include a short abstract excerpt for each result. Default false.' },
        },
        required: ['query'],
      },
      output: {
        schema: { type: 'string' },
        render(_args, value) {
          return [{ type: 'text', text: String(value) }]
        },
      },
      execute: withAgentNotice('paper_search', async (args) => {
        const object = args !== null && typeof args === 'object' ? args : {}
        const query = String(object.query ?? '')
        const limit = Number.isFinite(Number(object.limit)) ? Math.trunc(Number(object.limit)) : 20
        const index = await loadIndex(file)
        const indexed = Object.keys(index.papers).length
        if (indexed === 0) {
          return '索引还是空的：还没有完成第一次扫描。用 paper_updates 的 action="check" 先扫描一次。'
        }
        const filters = {
          mode: searchMode(object.mode),
          sourceId: typeof object.source === 'string' ? object.source.trim() : '',
          volume: typeof object.volume === 'string' ? object.volume.trim() : '',
          container: typeof object.container === 'string' ? object.container.trim() : '',
          since: typeof object.since === 'string' ? object.since.trim() : '',
        }
        const result = searchPapers(index.papers, query, { limit, ...filters })
        // The panel follows the agent: the notice carries the results so the
        // search tab can show them without a refetch.
        broadcast({ kind: 'search', query, indexed, filters, ...result })
        if (result.total === 0) {
          return `在已索引的 ${indexed} 篇论文里没有匹配「${query}」的结果。`
            + (query.trim() === '' ? '' : '\n提示：可减少关键词、放宽筛选条件，或使用 mode="any" 匹配任一词。')
        }
        const withAbstract = object.abstracts === true
        return [
          `匹配「${query}」：共 ${result.total} 篇，显示 ${result.items.length} 篇（索引 ${indexed} 篇）`,
          '',
          ...result.items.flatMap((paper) => paperBlock(paper, withAbstract)),
        ].join('\n')
      }),
    }), 'paper-watch: paper_search tool')
  })

  // The archive tool: judge a paper against the UQMRLab taxonomy, and manage the
  // local pending archive. Both callers (panel and agent) share these operations.
  ctx.inject(['tools'], (scoped) => {
    scoped.effect(() => scoped.tools.register({
      name: 'paper_archive',
      description: 'Judge whether a paper belongs in the UQMRLab algorithm library, and manage the local pending archive. '
        + 'Analysis reports a verdict with reasons and the library sub-category it would be filed under; '
        + 'it never writes to the library repository. Use action="list" to see what is pending, '
        + '"add" to queue a paper after a positive verdict, "export" to render the queue as Markdown.',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['analyse', 'list', 'add', 'remove', 'export', 'taxonomy'],
            description: 'analyse: judge one paper; list: return the pending queue; add: queue a paper; '
              + 'remove: drop one entry; export: render the queue as Markdown; taxonomy: list the library categories.',
          },
          key: {
            type: 'string',
            description: 'Indexed paper key, such as "pmlr\\u0000v306/lin26b". Required for analyse, add, and remove.',
          },
          query: {
            type: 'string',
            description: 'For action="analyse" without a key: pick the single best search hit for this query.',
          },
          category: {
            type: 'string',
            description: 'For action="add": override the category path, e.g. "uncertainty_analysis/polynomial_chaos".',
          },
          mode: {
            type: 'string',
            enum: ['auto', 'offline'],
            description: 'auto: use the model when a route is configured, else keyword scoring; offline: keyword scoring only.',
          },
          limit: { type: 'integer', description: 'For action="list": maximum entries to return; default 20, maximum 100.' },
        },
        required: ['action'],
      },
      output: {
        schema: { type: 'string' },
        render(_args, value) {
          return [{ type: 'text', text: String(value) }]
        },
      },
      execute: withAgentNotice('paper_archive', async (args) => {
        const object = args !== null && typeof args === 'object' ? args : {}
        const action = String(object.action ?? '')
        const mode = object.mode === 'offline' ? 'offline' : 'auto'

        if (action === 'taxonomy') {
          const route = resolveModelRoute()
          const lines = ['算法库分类（uqmrlib）：']
          for (const direction of DIRECTIONS) {
            lines.push(`\n- ${direction.id}（${direction.zh}）：${direction.summary}`)
            for (const category of CATEGORIES.filter((entry) => entry.path.startsWith(`${direction.id}/`))) {
              lines.push(`  - ${category.path}（${category.zh}）：${category.covers}`)
            }
          }
          lines.push('')
          lines.push(`分析方式：${route === null ? '主题词打分（未配置模型路由）' : `模型分析（${route.provider}/${route.model}）`}`)
          lines.push(`诊断：llm=${lookup('llm') === null ? 'absent' : 'present'}`
            + `, route=${lookup('agentDefaultModel') === null ? 'absent' : 'present'}`
            + `, mode=${configured.archive?.mode ?? 'auto'}`)
          return lines.join('\n')
        }

        if (action === 'list') {
          const limit = Number.isFinite(Number(object.limit)) ? Math.max(1, Math.min(100, Math.trunc(Number(object.limit)))) : 20
          const { entries, problem } = await loadPending(file)
          if (problem !== null) return problem
          if (entries.length === 0) return '待归档区是空的。'
          const shown = entries.slice(0, limit)
          const lines = [`待归档论文（显示 ${shown.length} 条，共 ${entries.length} 条）：`]
          for (const entry of shown) {
            const direction = entry.category === null ? null : directionOf(entry.category)
            lines.push('')
            lines.push(`- ${entry.title}`)
            if (entry.category !== null) lines.push(`  归档子类：${entry.category}${direction === null ? '' : `（${direction.zh}）`}`)
            lines.push(`  判定：${entry.verdict.method === 'model' ? '模型分析' : '主题词打分'}，置信度 ${entry.verdict.confidence.toFixed(2)}`)
            if (entry.verdict.reasons.length > 0) lines.push(`  理由：${entry.verdict.reasons.join(' ')}`)
            if (entry.url !== null) lines.push(`  ${entry.url}`)
          }
          return lines.join('\n')
        }

        if (action === 'export') {
          const { entries, problem } = await loadPending(file)
          if (problem !== null) return problem
          if (entries.length === 0) return '待归档区是空的，没有可导出的内容。'
          return renderPendingMarkdown(entries)
        }

        if (action === 'remove') {
          const key = String(object.key ?? '')
          if (key.length === 0) return '需要提供 key。'
          const { removed, entries } = await removePending(file, key)
          if (removed) broadcast({ kind: 'pending' })
          return removed ? `已从待归档区移除；剩余 ${entries.length} 条。` : `待归档区没有 key 为 ${key} 的条目。`
        }

        // analyse and add both need a paper.
        let paper = null
        const key = typeof object.key === 'string' ? object.key.trim() : ''
        if (key.length > 0) {
          paper = await paperByKey(key)
          if (paper === null) return `索引中没有 key 为 ${key} 的论文。可先用 paper_search 找到它。`
        } else if (typeof object.query === 'string' && object.query.trim().length > 0) {
          const index = await loadIndex(file)
          const found = searchPapers(index.papers, object.query, { limit: 1 })
          if (found.total === 0) return `没有匹配「${object.query}」的论文。`
          paper = found.items[0]
        } else {
          return '需要提供 key（索引中的论文标识）或 query。'
        }

        const analysis = await analyseForArchive(paper, { mode })
        if (action === 'analyse') {
          const lines = [
            `《${paper.title}》`,
            `结论：${analysis.verdict.worthArchiving ? '值得归档' : '不建议归档'}`
              + `（${analysis.verdict.method === 'model' ? '模型分析' : '主题词打分'}，置信度 ${analysis.verdict.confidence.toFixed(2)}）`,
          ]
          if (analysis.verdict.primary !== null) {
            const category = findCategory(analysis.verdict.primary)
            lines.push(`建议子类：${analysis.verdict.primary}${category === null ? '' : `（${category.zh}）`}`)
          }
          if (analysis.verdict.secondary.length > 0) lines.push(`其他相关：${analysis.verdict.secondary.join('、')}`)
          if (analysis.verdict.reasons.length > 0) {
            lines.push('理由：')
            for (const reason of analysis.verdict.reasons) lines.push(`  - ${reason}`)
          }
          if (analysis.note !== null) lines.push(`说明：${analysis.note}`)
          return lines.join('\n')
        }

        // action === 'add'
        if (!analysis.verdict.worthArchiving) {
          const reason = analysis.verdict.reasons[0] ?? '分析未给出理由。'
          return `未加入待归档区：分析判定不值得归档（${reason}）\n如仍要加入，请显式提供 category 参数。`
        }
        const category = typeof object.category === 'string' && findCategory(object.category) !== null
          ? object.category
          : analysis.verdict.primary
        if (category === null) return '分析未给出可用的子类路径，未加入待归档区。'
        const { added, kept, entries, entry } = await addPending(file, paper, analysis.verdict, {
          category,
          note: analysis.note,
          // An explicit category is the caller overriding the record, which is the one
          // case where rewriting an existing entry is what was asked for.
          keepExisting: typeof object.category !== 'string',
        })
        broadcast({ kind: 'pending' })
        if (kept === true) {
          return `该论文已在待归档区（${entry.category}），未改动原有判定。\n当前共 ${entries.length} 条待归档。`
        }
        return `${added ? '已加入' : '已更新'}待归档区：${category}\n当前共 ${entries.length} 条待归档。`
      }),
    }), 'paper-watch: paper_archive tool')
  })

  // Web routes for the Sidebar panel. They are served on the same loopback
  // listener as the Web GUI; the /api gateway keeps its own host fence, so
  // these JSON routes answer requests directly.
  ctx.inject(['webServer'], (scoped) => {
    // Library cards can edit the same ArchReproPlan file as this queue.
    scoped.on?.('paper-library/plan-saved', async fileName => {
      const { entries } = await loadPending(file)
      const entry = entries.find(item => item.planApprovedAt && planFileNameFor(item) === fileName)
      if (!entry) return
      await setPlanApproved(file, entry.key, false)
      broadcast({ kind: 'pending' })
    })
    const sendJson = (res, status, value) => {
      const body = JSON.stringify(value)
      res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'content-length': Buffer.byteLength(body),
      })
      res.end(body)
    }

    const registerRoute = (kind, routePath, handler, label) => {
      scoped.effect(() => scoped.webServer.register({ kind, path: routePath, handler }), label)
    }

    /**
     * Read a bounded JSON request body.
     * @param req - the request.
     * @returns `{ value }`, or `{ error }` when the body is too large or malformed.
     */
    const readJsonBody = (req) => new Promise((resolve) => {
      const chunks = []
      let size = 0
      let settled = false
      const finish = (value) => {
        if (settled) return
        settled = true
        resolve(value)
      }
      req.on('data', (chunk) => {
        size += chunk.length
        // A source list is tiny; anything larger is not a request this route serves.
        if (size > 256 * 1024) {
          finish({ error: 'request body exceeds 256 KiB' })
          req.destroy()
          return
        }
        chunks.push(chunk)
      })
      req.on('error', () => finish({ error: 'request body could not be read' }))
      req.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        if (text.trim().length === 0) {
          finish({ value: null })
          return
        }
        try {
          finish({ value: JSON.parse(text) })
        } catch {
          finish({ error: 'request body is not valid JSON' })
        }
      })
    })

    const stateHandler = async (req, res) => {
      try {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          sendJson(res, 405, { error: 'method-not-allowed' })
          return
        }
        // A sweep can finish between these reads. Never send a stale snapshot
        // as the final idle response to a polling panel.
        const scan = progress
        const { state } = await loadState(file)
        const index = await loadIndex(file)
        const settings = await effectiveSettings()
        sendJson(res, 200, publicState(state, settings, {
          indexedPapers: Object.keys(index.papers).length,
          scan: scan === null ? null : { ...scan, running: true },
        }))
      } catch (error) {
        sendJson(res, 500, { error: String(error instanceof Error ? error.message : error) })
      }
    }

    const refreshHandler = async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method-not-allowed' })
        return
      }
      try {
        const result = await runSweep()
        const { state } = await loadState(file)
        const index = await loadIndex(file)
        const settings = await effectiveSettings()
        sendJson(res, 200, {
          ...publicState(state, settings, { indexedPapers: Object.keys(index.papers).length }),
          sweep: {
            newPapers: result.newPapers,
            errors: result.errors,
            notices: result.notices ?? [],
            sources: result.sources,
          },
        })
      } catch (error) {
        sendJson(res, 502, { error: String(error instanceof Error ? error.message : error) })
      }
    }

    registerRoute('exact', '/paper-watch/history', async (req, res) => {
      try {
        const library = lookup('paperLibrary')
        if (req.method === 'GET') {
          const { state } = await loadState(file)
          recordEvents(file, state.events, true)
          const params = new URL(req.url, 'http://localhost').searchParams
          return sendJson(res, 200, await readHistory(file, params, library))
        }
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'method-not-allowed' })
        const { value, error } = await readJsonBody(req)
        if (error) return sendJson(res, 400, { error })
        if (Array.isArray(value?.lookup) && value.lookup.every(item => typeof item?.key === 'string')) {
          return sendJson(res, 200, { statuses: await libraryStatuses(value.lookup, library) })
        }
        if (!updateHistory(file, value)) return sendJson(res, 400, { error: 'invalid-history-change' })
        broadcast({ kind: 'history' })
        sendJson(res, 200, { ok: true })
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    }, 'paper-watch: monitor history')

    // Resolve stored records only. No caller-supplied URL is fetched. The
    // pending snapshot can outlive its index entry or its original source.
    registerRoute('exact', ROUTE_PDF, async (req, res) => {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'method-not-allowed' })
      const params = new URL(req.url, 'http://localhost').searchParams
      const key = params.get('key')
      if (!key) return sendJson(res, 400, { error: 'paper-key-required' })
      if (params.get('loading') === '1') return previewPage(req, res, 200, 'loading')
      const controller = new AbortController()
      res.once('close', () => controller.abort())
      let paper
      try {
        if (params.get('pending') === '1') {
          paper = (await loadPending(file)).entries.find(entry => entry.key === key)
        } else {
          const { state } = await loadState(file)
          paper = state.events.find(event => event?.key === key || event?.id === key)
        }
        paper ??= await paperByKey(key)
        if (!paper?.pdf) return previewPage(req, res, 404, 'missing', paper)
        const library = lookup('paperLibrary')
        if (!library?.previewPdf) return previewPage(req, res, 503, 'unavailable', paper)
        const { bytes, pdfError } = await library.previewPdf({ ...paper, key }, controller.signal)
        if (controller.signal.aborted) return
        if (!bytes) return previewPage(req, res, 502, pdfError, paper)
        res.writeHead(200, {
          'content-type': 'application/pdf',
          'content-disposition': 'inline; filename="paper.pdf"',
          'content-length': bytes.length,
          'x-content-type-options': 'nosniff',
          'cache-control': 'private, no-store',
        })
        res.end(bytes)
      } catch {
        if (!controller.signal.aborted && !res.headersSent) previewPage(req, res, 502, 'network', paper)
      }
    }, 'paper-watch: PDF preview')

    registerRoute('exact', ROUTE_STATE, stateHandler, 'paper-watch: state route')
    registerRoute('exact', ROUTE_REFRESH, refreshHandler, 'paper-watch: refresh route')
    // One long-lived stream per open panel tab. The Host pushes notices (agent
    // tool runs, panel-visible mutations); the panel refetches what a notice
    // names. Heartbeats keep idle intermediaries from dropping the stream.
    registerRoute('exact', ROUTE_EVENTS, (req, res) => {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      })
      res.write('retry: 3000\n\n')
      sseClients.add(res)
      const heartbeat = setInterval(() => { res.write(': heartbeat\n\n') }, 15_000)
      req.on('close', () => {
        clearInterval(heartbeat)
        sseClients.delete(res)
      })
    }, 'paper-watch: events stream')
    registerRoute('exact', '/paper-watch/catalog', async (req, res) => {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'method-not-allowed' })
      try {
        const refresh = new URL(req.url, 'http://localhost').searchParams.get('refresh')
        if (refresh) return sendJson(res, 200, await getCatalog(refresh === 'force'))
        const catalog = cachedCatalog()
        void getCatalog().catch(error => ctx.logger?.warn?.('paper-watch: catalog refresh failed: ' + String(error)))
        sendJson(res, 200, catalog)
      } catch (error) {
        sendJson(res, 502, { error: String(error.message ?? error) })
      }
    })
    registerRoute('exact', '/paper-watch/journals', async (req, res) => {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'method-not-allowed' })
      const params = new URL(req.url, 'http://localhost').searchParams
      const lookup = params.get('db') === 'dblp' ? findDblp : findJournals
      sendJson(res, 200, await lookup(params.get('q')))
    }, 'paper-watch: public journal lookup')
    registerRoute('exact', ROUTE_SOURCES, async (req, res) => {
      try {
        // GET lists the effective sources plus the raw entries the panel edits;
        // POST replaces the whole list, which keeps add, edit, and remove one
        // operation with one validator.
        if (req.method === 'GET' || req.method === 'HEAD') {
          const settings = await effectiveSettings()
          const loaded = await loadUserSources(file, configured)
          sendJson(res, 200, {
            managed: loaded.entries !== null,
            sources: settings.sources.map((source) => ({
              id: source.id,
              kind: source.kind,
              title: source.title,
              url: source.url,
              keywords: source.keywords,
              ...(source.stream ? { stream: source.stream } : {}),
              ...(source.issn ? { issn: source.issn, issns: source.issns } : {}),
              ...source.kind !== 'pmlr' ? { maxItems: source.maxItems } : {},
              ...source.kind === 'pmlr' ? { recentVolumes: source.recentVolumes, volumes: source.volumes, ...source.seriesKey ? { seriesKey: source.seriesKey } : {} } : {},
              ...source.venueTemplate ? { venueTemplate: source.venueTemplate } : {},
              ...source.kind === 'listing' ? { hrefPattern: source.hrefPattern.source, titlePattern: source.titlePattern?.source ?? null } : {},
            })),
            raw: rawSources(settings.sources),
            presets: SOURCE_PRESETS,
          })
          return
        }
        if (req.method === 'DELETE') {
          await clearUserSources(file)
          const settings = await effectiveSettings()
          sendJson(res, 200, { ok: true, managed: false, sources: settings.sources.map((source) => source.id) })
          return
        }
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'method-not-allowed' })
          return
        }
        const raw = await readJsonBody(req)
        if (raw.error !== undefined) {
          sendJson(res, 400, { error: raw.error })
          return
        }
        const entries = Array.isArray(raw.value) ? raw.value
          : Array.isArray(raw.value?.sources) ? raw.value.sources : null
        if (entries === null) {
          sendJson(res, 400, { error: 'body must carry a sources array' })
          return
        }
        const result = await mutateSources(entries)
        if (result.error !== undefined) {
          sendJson(res, 400, { error: result.error })
          return
        }
        sendJson(res, 200, {
          ok: true,
          managed: true,
          added: result.added,
          sources: result.sources.map((source) => ({ id: source.id, kind: source.kind, title: source.title, url: source.url })),
          sweep: { newPapers: result.sweep.newPapers, errors: result.sweep.errors, pending: result.sweep.pending === true },
        })
      } catch (error) {
        sendJson(res, 500, { error: String(error instanceof Error ? error.message : error) })
      }
    }, 'paper-watch: sources route')
    registerRoute('prefix', ROUTE_SEARCH, async (req, res) => {
      try {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          sendJson(res, 405, { error: 'method-not-allowed' })
          return
        }
        const url = new URL(req.url ?? '/', 'http://localhost')
        const query = url.searchParams.get('q') ?? ''
        const limit = Number(url.searchParams.get('limit') ?? '30')
        const sourceId = url.searchParams.get('source') ?? ''
        const volume = url.searchParams.get('volume') ?? ''
        const container = url.searchParams.get('container') ?? ''
        const since = url.searchParams.get('since') ?? ''
        const index = await loadIndex(file)
        const page = Number(url.searchParams.get('page') ?? '1')
        const mode = searchMode(url.searchParams.get('mode'))
        const result = searchPapers(index.papers, query, { page, limit, mode, sourceId, volume, container, since })
        sendJson(res, 200, {
          query,
          total: result.total,
          page: result.page,
          pages: result.pages,
          limit: result.limit,
          indexed: Object.keys(index.papers).length,
          items: result.items.map((paper) => ({
            key: paper.key,
            title: paper.title,
            authors: paper.authors,
            pages: paper.pages,
            url: paper.url,
            pdf: paper.pdf,
            sourceId: paper.sourceId,
            container: paper.container,
            publishedAt: paper.publishedAt,
            abstract: paper.abstract.slice(0, 400),
            expansions: paper.expansions,
          })),
        })
      } catch (error) {
        sendJson(res, 500, { error: String(error instanceof Error ? error.message : error) })
      }
    }, 'paper-watch: search route')

    // The archive taxonomy: static, so the panel can show the real sub-categories
    // without a second copy of the list.
    registerRoute('exact', ROUTE_ARCHIVE_TAXONOMY, async (req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'method-not-allowed' })
        return
      }
      const route = resolveModelRoute()
      sendJson(res, 200, {
        directions: DIRECTIONS,
        categories: CATEGORIES.map((category) => ({
          path: category.path,
          zh: category.zh,
          en: category.en,
          covers: category.covers,
        })),
        // Whether analysis will ask a model, so the panel can say which path it used.
        model: route === null ? null : { provider: route.provider, model: route.model },
        mode: configured.archive?.mode ?? 'auto',
        // Why the model path is or is not in use, for diagnosing a fallback.
        diagnostics: {
          llmService: lookup('llm') === null ? 'absent' : 'present',
          routeService: lookup('agentDefaultModel') === null ? 'absent' : 'present',
        },
      })
    }, 'paper-watch: archive taxonomy route')

    // Analyse one paper for archiving. This is the panel's copy of the tool action,
    // and calls the same implementation.
    registerRoute('exact', ROUTE_ARCHIVE_ANALYSE, async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method-not-allowed' })
        return
      }
      try {
        const body = await readJsonBody(req)
        if (body.error !== undefined) {
          sendJson(res, 400, { error: body.error })
          return
        }
        const value = body.value !== null && typeof body.value === 'object' ? body.value : {}
        const key = typeof value.key === 'string' ? value.key.trim() : ''
        let paper
        if (typeof value.libraryId === 'string' && value.libraryId) {
          // Manual imports may never have appeared in the monitor. Only pass
          // bibliographic fields to the same analyser used by the watch feed.
          const library = lookup('paperLibrary')
          if (!library?.getPaper) return sendJson(res, 503, { error: 'library-unavailable' })
          const doc = library.getPaper(value.libraryId)
          if (!doc) return sendJson(res, 404, { error: 'paper-not-found' })
          paper = { key: doc.id, title: doc.title, authors: doc.authors.join(', '), abstract: doc.abstract }
        } else {
          if (!key) return sendJson(res, 400, { error: 'key is required' })
          paper = await paperByKey(key)
          if (!paper) return sendJson(res, 404, { error: 'paper-not-indexed' })
        }
        const analysis = await analyseForArchive(paper, { mode: value.mode === 'offline' ? 'offline' : undefined })
        sendJson(res, 200, {
          // The canonical index key, which may differ from what the caller sent: the
          // update list names a paper by its event id. The panel posts this back when
          // queueing, so the pending entry lands on the same paper.
          key: paper.key,
          title: paper.title,
          verdict: analysis.verdict,
          note: analysis.note,
          route: analysis.route,
        })
      } catch (error) {
        sendJson(res, 500, { error: String(error instanceof Error ? error.message : error) })
      }
    }, 'paper-watch: archive analyse route')

    // The pending archive: read it, add to it, remove from it, or export it.
    registerRoute('exact', ROUTE_ARCHIVE_PENDING, async (req, res) => {
      try {
        if (req.method === 'GET' || req.method === 'HEAD') {
          const { entries, problem } = await loadPending(file)
          sendJson(res, 200, { entries, problem, count: entries.length })
          return
        }
        if (req.method === 'DELETE') {
          const body = await readJsonBody(req)
          if (body.error !== undefined) {
            sendJson(res, 400, { error: body.error })
            return
          }
          const key = body.value !== null && typeof body.value === 'object' && typeof body.value.key === 'string'
            ? body.value.key
            : ''
          if (key.length === 0) {
            sendJson(res, 400, { error: 'key is required' })
            return
          }
          const { removed, entries } = await removePending(file, key)
          // The panel's own tab refetches after its POST, but a second open panel
          // only learns of the change through this notice.
          if (removed) broadcast({ kind: 'pending' })
          sendJson(res, 200, { ok: removed, count: entries.length })
          return
        }
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'method-not-allowed' })
          return
        }
        const body = await readJsonBody(req)
        if (body.error !== undefined) {
          sendJson(res, 400, { error: body.error })
          return
        }
        const value = body.value !== null && typeof body.value === 'object' ? body.value : {}
        const key = typeof value.key === 'string' ? value.key.trim() : ''
        if (key.length === 0) {
          sendJson(res, 400, { error: 'key is required' })
          return
        }
        const paper = await paperByKey(key)
        if (paper === null) {
          sendJson(res, 404, { error: 'paper-not-indexed' })
          return
        }
        // The panel posts the verdict it just displayed. Reusing it keeps the stored
        // reason identical to what the reader approved, and avoids a second model call
        // that would take seconds and could reach a different conclusion. The verdict
        // is still untrusted input: its category must exist in the taxonomy and its
        // shape is rebuilt here rather than stored as received.
        const requested = typeof value.category === 'string' && findCategory(value.category) !== null
          ? value.category
          : null
        const posted = value.verdict !== null && typeof value.verdict === 'object' && !Array.isArray(value.verdict)
          ? normaliseVerdict(value.verdict)
          : null

        let verdict = posted
        let note = typeof value.note === 'string' ? value.note : null
        if (verdict === null) {
          // No usable verdict travelled with the request, so judge the paper here.
          const analysis = await analyseForArchive(paper, { mode: value.mode === 'offline' ? 'offline' : undefined })
          verdict = analysis.verdict
          note = analysis.note
        }

        const category = requested ?? verdict.primary
        if (category === null) {
          sendJson(res, 422, { error: 'no-category', verdict, note })
          return
        }
        const { entries, added, kept, entry } = await addPending(file, paper, verdict, {
          category,
          note,
          // The panel posting the verdict it displayed is recording a decision; a
          // repeat press must not rewrite it.
          keepExisting: true,
        })
        broadcast({ kind: 'pending' })
        sendJson(res, 200, { ok: true, added, kept: kept === true, entry, count: entries.length })
      } catch (error) {
        sendJson(res, 500, { error: String(error instanceof Error ? error.message : error) })
      }
    }, 'paper-watch: archive pending route')

    // The ArchReproPlan file of one pending entry. GET returns the plan text
    // (or `exists: false` before the agent wrote one); POST saves the user's
    // edited text and clears a stale approval. The file name is derived from
    // the stored entry, and the workspace comes from the client's session
    // snapshot, so the route only ever touches that entry's plan inside the
    // workspace it names.
    registerRoute('exact', ROUTE_ARCHIVE_PLAN, async (req, res) => {
      try {
        const url = new URL(req.url ?? '/', 'http://localhost')
        let cwd = url.searchParams.get('cwd') ?? ''
        let key = url.searchParams.get('key') ?? ''
        let content = null
        if (req.method === 'POST') {
          const body = await readJsonBody(req)
          if (body.error !== undefined) {
            sendJson(res, 400, { error: body.error })
            return
          }
          const value = body.value !== null && typeof body.value === 'object' ? body.value : {}
          cwd = typeof value.cwd === 'string' ? value.cwd : cwd
          key = typeof value.key === 'string' ? value.key : key
          content = typeof value.content === 'string' ? value.content : null
          if (content === null) {
            sendJson(res, 400, { error: 'content is required' })
            return
          }
          if (Buffer.byteLength(content, 'utf8') > PLAN_MAX_BYTES) {
            sendJson(res, 413, { error: 'plan-too-large' })
            return
          }
        } else if (req.method !== 'GET' && req.method !== 'HEAD') {
          sendJson(res, 405, { error: 'method-not-allowed' })
          return
        }
        if (key.length === 0) {
          sendJson(res, 400, { error: 'key is required' })
          return
        }
        const { entries } = await loadPending(file)
        const entry = entries.find((candidate) => candidate.key === key)
        if (entry === undefined) {
          sendJson(res, 404, { error: 'entry-not-pending' })
          return
        }
        const fileName = planFileNameFor(entry)
        const planPath = await resolvePlanFile(cwd, fileName)
        if (req.method === 'POST') {
          await writePlanFile(planPath, content)
          // The approval covered the reviewed text; an edited plan must be
          // approved again before the five-step task may run.
          await setPlanApproved(file, key, false)
          broadcast({ kind: 'pending' })
          sendJson(res, 200, { ok: true, fileName, approved: false })
          return
        }
        const { exists, content: planContent } = await readPlanFile(planPath)
        sendJson(res, 200, { exists, fileName, content: planContent, approvedAt: entry.planApprovedAt })
      } catch (error) {
        if (error instanceof PlanError) {
          sendJson(res, 400, { error: error.code })
          return
        }
        sendJson(res, 500, { error: String(error instanceof Error ? error.message : error) })
      }
    }, 'paper-watch: archive plan route')

    // Stamp or clear one entry's plan approval; the execute task button in the
    // panel is only offered while the stamp is present.
    registerRoute('exact', ROUTE_ARCHIVE_APPROVE, async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method-not-allowed' })
        return
      }
      try {
        const body = await readJsonBody(req)
        if (body.error !== undefined) {
          sendJson(res, 400, { error: body.error })
          return
        }
        const value = body.value !== null && typeof body.value === 'object' ? body.value : {}
        const key = typeof value.key === 'string' ? value.key : ''
        if (key.length === 0) {
          sendJson(res, 400, { error: 'key is required' })
          return
        }
        const { entries, changed } = await setPlanApproved(file, key, value.approved === true)
        if (changed === false) {
          sendJson(res, 404, { error: 'entry-not-pending' })
          return
        }
        broadcast({ kind: 'pending' })
        const entry = entries.find((candidate) => candidate.key === key)
        sendJson(res, 200, { ok: true, planApprovedAt: entry?.planApprovedAt ?? null })
      } catch (error) {
        sendJson(res, 500, { error: String(error instanceof Error ? error.message : error) })
      }
    }, 'paper-watch: archive plan approval route')

    // Render the queue as the Markdown the library's docs use.
    registerRoute('exact', ROUTE_ARCHIVE_EXPORT, async (req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'method-not-allowed' })
        return
      }
      try {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const onlyNew = url.searchParams.get('onlyNew') === '1'
        const { entries, problem } = await loadPending(file)
        const markdown = renderPendingMarkdown(entries, { onlyNew })
        if (url.searchParams.get('format') === 'json') {
          sendJson(res, 200, { markdown, problem, count: entries.length })
          return
        }
        res.writeHead(200, {
          'content-type': 'text/markdown; charset=utf-8',
          'cache-control': 'no-store',
          'content-length': Buffer.byteLength(markdown),
        })
        res.end(markdown)
      } catch (error) {
        sendJson(res, 500, { error: String(error instanceof Error ? error.message : error) })
      }
    }, 'paper-watch: archive export route')

    // Mark entries as transferred, so an export can be limited to what is new.
    registerRoute('exact', ROUTE_ARCHIVE, async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method-not-allowed' })
        return
      }
      try {
        const body = await readJsonBody(req)
        if (body.error !== undefined) {
          sendJson(res, 400, { error: body.error })
          return
        }
        const value = body.value !== null && typeof body.value === 'object' ? body.value : {}
        const keys = Array.isArray(value.exported) ? value.exported.filter((key) => typeof key === 'string') : []
        if (keys.length === 0) {
          sendJson(res, 400, { error: 'exported must be a non-empty array of keys' })
          return
        }
        const { marked } = await markExported(file, keys)
        sendJson(res, 200, { ok: true, marked })
      } catch (error) {
        sendJson(res, 500, { error: String(error instanceof Error ? error.message : error) })
      }
    }, 'paper-watch: archive mark-exported route')

    // Legacy paths: an already-open page keeps working until it is reloaded.
    registerRoute('exact', ROUTE_LEGACY_STATE, stateHandler, 'paper-watch: legacy state route')
    registerRoute('exact', ROUTE_LEGACY_REFRESH, refreshHandler, 'paper-watch: legacy refresh route')

    // The consumer side of the paperLibrary seam: save one paper into the
    // paper-management library. The service resolves lazily here (never a
    // declarative inject), so this plugin keeps working when paper-management
    // is not assembled at all — that case is a 503 with a reason, never a
    // bare 404 and never a silent no-op. A duplicate is the service's own
    // structured marker, passed through for the panel to render with an
    // explicit still-add escape.
    registerRoute('exact', ROUTE_LIBRARY_SAVE, async (req, res) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method-not-allowed' })
        return
      }
      try {
        const body = await readJsonBody(req)
        if (body.error !== undefined) {
          sendJson(res, 400, { error: body.error })
          return
        }
        const value = body.value !== null && typeof body.value === 'object' ? body.value : {}
        const library = lookup('paperLibrary')
        if (library === null || typeof library.addPaper !== 'function') {
          sendJson(res, 503, { error: 'library-unavailable' })
          return
        }
        const paperInput = value.paper !== null && typeof value.paper === 'object' ? value.paper : {}
        const key = typeof paperInput.sourceRef === 'string' && paperInput.sourceRef.startsWith('watch:')
          ? paperInput.sourceRef.slice(6) : ''
        const pending = key && (await loadPending(file)).entries.find(entry => entry.key === key)
        const result = await library.addPaper(paperInput, {
          force: value.force === true, cachePdf: true,
          pdfUrl: value.pdfUrl || pending?.pdf,
          planFile: pending ? planFileNameFor(pending) : '',
        })
        if (result.error !== undefined) {
          sendJson(res, 400, { error: result.error })
          return
        }
        sendJson(res, 200, result)
      } catch (error) {
        sendJson(res, 500, { error: String(error instanceof Error ? error.message : error) })
      }
    }, 'paper-watch: library save route')
  })
}

/** Exported for tests and diagnostics: the snapshot path a configuration implies. */
export { stateFile }
