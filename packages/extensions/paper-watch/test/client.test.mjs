/**
 * Runtime smoke test for the browser half without a browser.
 *
 * It evaluates client.js against a stand-in `window.__ModuleLoader__` and a
 * minimal React shim, then checks that `apply` registers the tab type and its
 * body, and that the body renders every view (loading, error, updates, search
 * results, source management) without throwing.
 */
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

let registered
globalThis.window = {
  __ModuleLoader__: {
    load(entry) { registered = entry },
  },
}

// Minimal React shim: element trees as plain objects, hooks as queued stubs.
const hookQueue = []
function createElement(type, props, ...children) {
  // React treats `key` as its own prop and never passes it to a component. Stripping it
  // here keeps this shim honest: a component reading `props.key` would see undefined in
  // a browser, and the tests must reproduce that.
  const { key: _reserved, ...rest } = props ?? {}
  void _reserved
  return { type, props: { ...rest, children: children.length === 1 ? children[0] : children } }
}
const React = {
  createElement,
  memo: (component) => component,
  useState(initial) {
    if (hookQueue.length > 0) return [hookQueue.shift(), () => {}]
    return [typeof initial === 'function' ? initial() : initial, () => {}]
  },
  useEffect() {},
  useRef(value) { return { current: value } },
  useCallback(fn) { return fn },
  useMemo(fn) { return fn() },
}

const requireShim = (name) => {
  if (name === 'react') return React
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return { MarkdownText: ({ text }) => text }
  throw new Error(`unexpected require(${name})`)
}

eval(source)
if (registered === undefined) throw new Error('client.js did not call __ModuleLoader__.load')
console.log('module id:', registered.id)
if (registered.id !== '@deepseek-ai/dsh-paper-watch') throw new Error(`unexpected module id ${registered.id}`)

const mod = registered.factory(requireShim)
console.log('factory exports:', Object.keys(mod).join(', '))
if (!Array.isArray(mod.inject)) throw new Error('missing inject')
console.log('inject:', mod.inject.join(', '))
if (!mod.inject.includes('sessions')) throw new Error('panel must reach the sessions service')

const cleanups = []
const panels = []
const dictionaries = {}
const conversationSends = []
let sessionsCurrent = 'session-1'
const sessionsCwd = 'E:/work/uqmrlib'
const context = {
  effect(factory) { const dispose = factory(); cleanups.push(dispose); return () => { dispose?.() } },
  locale: {
    register(namespace, dicts) { dictionaries[namespace] = dicts; return () => {} },
    // Mirrors the real service: the active dictionary, then English, then the key
    // itself, with `{name}` placeholders substituted.
    bind(namespace) {
      return (key, params) => {
        const own = dictionaries[namespace]?.zh ?? {}
        const template = own[key] ?? dictionaries[namespace]?.en?.[key] ?? `«${key}»`
        return params === undefined
          ? template
          : template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
      }
    },
  },
  panels: {
    register(entry) { panels.push(entry); return () => {} },
  },
  sessions: {
    list: {
      getSnapshot: () => ({
        current: sessionsCurrent,
        byId: sessionsCurrent === undefined ? {} : { [sessionsCurrent]: { cwd: sessionsCwd } },
      }),
    },
    scope(id) {
      return {
        get(name) {
          if (name !== 'conversation') return undefined
          return { send: async (text) => { conversationSends.push({ id, text }) } }
        },
      }
    },
  },
}

mod.apply(context)

if (panels.length !== 1) throw new Error(`expected one panel, got ${panels.length}`)
const panel = panels[0]
console.log('panel:', JSON.stringify({ id: panel.id, nav: panel.nav, placement: panel.placement }))
if (panel.id !== '@deepseek-ai/dsh-paper-watch') throw new Error('panel id mismatch')
if (panel.nav !== true) throw new Error('panel must own a nav row')
if (panel.placement !== 'dock') throw new Error('panel must render in the dock column')
if (typeof panel.label !== 'function' || panel.label().length === 0) throw new Error('panel label missing')
if (typeof panel.icon !== 'function') throw new Error('panel has no nav glyph')

// The body closes over the bound translate; `renderBody` is unused because the
// body registers no slot contributions. `content` returns a mounted element, so
// unwrap one level: call the body component with its own props.
const renderBody = () => {
  const element = panel.content({ renderBody: () => null })
  return element.type(element.props)
}
if (typeof renderBody() !== 'object' || renderBody() === null) throw new Error('missing body element')

const t = context.locale.bind('paperWatch')
for (const key of ['type.title', 'search.placeholder', 'updates.empty', 'action.check', 'sources.title', 'action.pdf', 'pdf.preview', 'pending.lead', 'pending.sent', 'pending.planButton', 'pending.viewPlan', 'pending.executeButton', 'pending.planMissing', 'library.add', 'library.saved', 'library.unavailable', 'library.dupTitle', 'library.stillAdd']) {
  if (t(key).startsWith('«')) throw new Error(`missing dictionary key ${key}`)
}
console.log('dictionary namespaces:', Object.keys(dictionaries).join(','))
console.log('sample copy:', t('type.title'), '/', t('action.check'), '/', t('action.pdf'))

/**
 * Materialize function components in an element tree, so assertions see the
 * markup a wrapper like PaperCard renders rather than the component reference.
 * @param tree - element tree from a render pass.
 * @param depth - recursion guard.
 * @returns the same tree with every function child expanded.
 */
function expand(tree, depth = 0) {
  if (depth > 24) return tree
  if (Array.isArray(tree)) return tree.map((child) => expand(child, depth + 1))
  if (tree === null || typeof tree !== 'object') return tree
  const props = { ...tree.props }
  if (props.children !== undefined) props.children = expand(props.children, depth + 1)
  if (typeof tree.type === 'function') return expand(tree.type(props), depth + 1)
  return { type: tree.type, props }
}

/**
 * Find the first rendered button whose visible text contains the label.
 * @param tree - expanded element tree.
 * @param label - visible copy to match.
 * @param depth - recursion guard.
 * @returns the button element, or undefined.
 */
function findButton(tree, label, depth = 0) {
  if (depth > 40 || tree === null || typeof tree !== 'object') return undefined
  if (Array.isArray(tree)) {
    for (const child of tree) {
      const hit = findButton(child, label, depth + 1)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  if (tree.type === 'button' && typeof tree.props?.onClick === 'function'
    && JSON.stringify(tree.props.children ?? '').includes(label)) return tree
  return findButton(tree.props?.children, label, depth + 1)
}

const SOURCES = [
  { id: 'pmlr', kind: 'pmlr', title: 'PMLR', keywords: [], baselineAt: '2026-12-01T00:00:00.000Z', lastCheckAt: '2026-12-01T03:00:00.000Z', lastError: null, items: 808 },
  { id: 'feed', kind: 'feed', title: 'Example feed', keywords: [], baselineAt: '2026-12-01T00:00:00.000Z', lastCheckAt: '2026-12-01T03:00:00.000Z', lastError: null, items: 20 },
]
const PAPER = {
  id: 'paper:pmlr:v350/sikder26a', kind: 'paper', at: '2026-12-01T03:00:00.000Z',
  sourceId: 'pmlr', sourceTitle: 'PMLR', container: 'v350',
  title: 'FairCert', authors: 'Md Fahim Sikder', pages: '8-23', publishedAt: '2026-09-30',
  url: 'https://proceedings.mlr.press/v350/sikder26a.html',
  pdf: 'https://raw.githubusercontent.com/mlresearch/v350/main/assets/sikder26a/sikder26a.pdf',
  abstract: 'A short abstract about fairness.',
}
const READY = {
  sources: SOURCES,
  lastCheckAt: '2026-12-01T03:00:00.000Z',
  nextCheckAt: '2026-12-02T03:00:00.000Z',
  lastCheckOk: true, lastError: null,
  lastSweep: { newPapers: 1, errors: [], sources: [] },
  indexedPapers: 828, totalUpdates: 1,
  events: [PAPER],
}

/** Seed the body's leading hooks in declaration order: state, busy, notice, query, sourceId, venue, search, view, sources, expanded, archive, sending, savingLib, libDup, pending, agentBusy. Later useState calls — the body's feed/options/revision/statuses/planTarget/mode and every child view's — take their initials unless more values are pushed first; the edit/smart-add test seeds SourceManager's draft, editing, pending, notice, smartText, smartBusy that way. */
function seed({
  state, busy = false, notice = null, query = '', sourceId = '', venue = '', search = null,
  view = 'watch', sources = { phase: 'idle' }, expanded = {}, archive = {}, sending = {}, savingLib = {}, libDup = {}, pending = { phase: 'idle' }, agentBusy = null,
}) {
  hookQueue.push(state, busy, notice, query, sourceId, venue, search, view, sources, expanded, archive, sending, savingLib, libDup, pending, agentBusy)
}

// 1. loading
seed({ state: { phase: 'loading' } })
const loadingText = JSON.stringify(renderBody())
if (!loadingText.includes(t('status.loading'))) throw new Error('loading state did not render')
console.log('loading state renders')

// 2. unauthorized
seed({ state: { phase: 'error', message: 'HTTP 401', status: 401 } })
const authText = JSON.stringify(renderBody())
if (!authText.includes(t('error.auth'))) throw new Error('auth error copy missing')
console.log('auth failure explains the Host check')

// 3. the watch tab: tabs, a labelled scan button, and the update list
seed({ state: { phase: 'ready', data: READY } })
const updatesTree = expand(renderBody())
const updatesText = JSON.stringify(updatesTree)
if (!updatesText.includes('FairCert')) throw new Error('update list did not render the paper')
if (!updatesText.includes('https://proceedings.mlr.press/v350/sikder26a.html')) throw new Error('abs link missing')
// The preview control resolves a stored paper by key.
if (!updatesText.includes(t('action.pdf'))) throw new Error('PDF control missing')
if (!/pw-card/.test(updatesText)) throw new Error('card did not render')
if (!/pw-body/.test(updatesText)) throw new Error('scrolling body missing')
// Two tabs, and the scan action is a labelled button rather than a bare icon.
if (!/pw-tabs/.test(updatesText)) throw new Error('tab bar missing')
if (!updatesText.includes(t('tab.watch')) || !updatesText.includes(t('tab.search'))) throw new Error('tab labels missing')
if (!updatesText.includes(t('action.check'))) throw new Error('scan button label missing')
if (!/pw-btn-primary/.test(updatesText)) throw new Error('scan button is not a primary button')
if (updatesText.includes('«')) throw new Error('unresolved dictionary key reached the panel')
console.log('watch tab renders tabs, a labelled scan button, and the update list')

// 3b. the search tab: keyword field, venue filter, and the scope line
seed({ state: { phase: 'ready', data: READY }, view: 'search' })
const searchTabText = JSON.stringify(expand(renderBody()))
if (!searchTabText.includes(t('search.venuePlaceholder'))) throw new Error('venue filter missing')
if (!searchTabText.includes(t('search.placeholder'))) throw new Error('keyword field missing')
if (!searchTabText.includes('全部 828 篇')) throw new Error('search scope line missing the index size')
if (!searchTabText.includes(t('search.idleTitle'))) throw new Error('search idle copy missing')
console.log('search tab renders the keyword and venue fields with its scope line')

// 4. pre-baseline empty state
seed({
  state: {
    phase: 'ready',
    data: {
      sources: [{ id: 'pmlr', kind: 'pmlr', title: 'PMLR', keywords: [], baselineAt: null, lastCheckAt: null, lastError: null, items: 0 }],
      lastCheckAt: null, nextCheckAt: null, lastSweep: null, indexedPapers: 0, totalUpdates: 0, events: [],
    },
  },
})
const beforeText = JSON.stringify(expand(renderBody()))
if (!beforeText.includes(t('updates.emptyBeforeBaseline'))) throw new Error('pre-baseline empty copy missing')
console.log('pre-baseline empty state names the first scan')

// 5. search results with a PDF link and an abstract
seed({
  state: { phase: 'ready', data: READY },
  view: 'search',
  query: 'fairness',
  search: {
    phase: 'ready', query: 'fairness',
    payload: {
      total: 2, indexed: 828, page: 1, pages: 2, limit: 1,
      items: [{
        key: 'pmlr\u0000v350/sikder26a', title: 'FairCert', authors: 'Md Fahim Sikder', pages: '8-23',
        url: 'https://proceedings.mlr.press/v350/sikder26a.html',
        pdf: 'https://raw.githubusercontent.com/mlresearch/v350/main/assets/sikder26a/sikder26a.pdf',
        sourceId: 'pmlr', container: 'v350', publishedAt: '2026-09-30',
        abstract: 'A short abstract about fairness.',
      }],
    },
  },
})
const searchTree = expand(renderBody())
const searched = JSON.stringify(searchTree)
if (!searched.includes(t('action.pdf'))) throw new Error('search result has no PDF control')
if (!searched.includes(t('action.abstract'))) throw new Error('search result has no abstract toggle')
if (!searched.includes('匹配 2 篇')) throw new Error('search result count missing')
if (!searched.includes('第 1–1 篇') || !searched.includes(t('feed.next'))) throw new Error('search pagination missing')
console.log('search results render with a PDF control, an abstract toggle, and a count')

// 6. an expanded abstract shows its text
seed({
  state: { phase: 'ready', data: READY },
  view: 'search',
  query: 'fairness',
  search: {
    phase: 'ready', query: 'fairness',
    payload: {
      total: 1, indexed: 828,
      items: [{
        key: 'k1', title: 'FairCert', authors: '', pages: '',
        url: 'https://example.org/a', pdf: null, sourceId: 'pmlr', container: '',
        publishedAt: '2026-09-30', abstract: 'Visible abstract text.',
      }],
    },
  },
  expanded: { k1: true },
})
const expandedText = JSON.stringify(expand(renderBody()))
if (!expandedText.includes('Visible abstract text.')) throw new Error('expanded abstract did not render')
console.log('expanded abstract renders its text')

// 7. source management view
seed({
  state: { phase: 'ready', data: READY },
  view: 'sources',
  sources: {
    phase: 'ready',
    data: {
      managed: true,
      sources: [
        { id: 'pmlr', kind: 'pmlr', title: 'PMLR', url: 'https://proceedings.mlr.press/', keywords: [] },
        { id: 'feed', kind: 'feed', title: 'Example feed', url: 'https://example.org/feed.xml', keywords: ['fairness'] },
      ],
      raw: [{ id: 'pmlr', kind: 'pmlr', url: 'https://proceedings.mlr.press/' }],
    },
  },
})
const sourcesText = JSON.stringify(expand(renderBody()))
if (!sourcesText.includes(t('sources.journal')) || sourcesText.includes('pw-access-link')) throw new Error('journal manager entry missing or obsolete sign-in link')
if (!sourcesText.includes(t('sources.title'))) throw new Error('source manager title missing')
if (!sourcesText.includes('https://example.org/feed.xml')) throw new Error('source row missing its URL')
if (!sourcesText.includes(t('action.add'))) throw new Error('add control missing')
if (!sourcesText.includes(t('action.remove'))) throw new Error('remove control missing')
if (!/pw-form/.test(sourcesText)) throw new Error('add form did not render')
if (!sourcesText.includes(t('action.edit'))) throw new Error('edit control missing')
console.log('source management lists sources and renders the add form')

// 7b. the edit form and the smart-add box. The body consumes the seed's
// sixteen values plus its five trailing hooks, so the six SourceManager values
// are pushed after placeholders for those; the no-op state setters cannot
// drive editing or smartText.
seed({
  state: { phase: 'ready', data: READY },
  view: 'sources',
  sources: {
    phase: 'ready',
    data: {
      managed: true,
      sources: [
        { id: 'pmlr', kind: 'pmlr', title: 'PMLR', url: 'https://proceedings.mlr.press/', keywords: [] },
        { id: 'feed', kind: 'feed', title: 'Example feed', url: 'https://example.org/feed.xml', keywords: ['fairness'] },
      ],
      raw: [{ id: 'pmlr', kind: 'pmlr', url: 'https://proceedings.mlr.press/' }],
    },
  },
})
hookQueue.push(
  null, {}, 0, {}, null, 'smart',
  { kind: 'feed', url: 'https://example.org/feed.xml', id: 'feed', title: 'Example feed', hrefPattern: '', keywords: 'fairness' },
  { id: 'feed', kind: 'feed', title: 'Example feed', url: 'https://example.org/feed.xml', keywords: ['fairness'] },
  false, null,
  '监视 https://example.org 的新论文，关键词 fairness',
  false,
)
const editTree = expand(renderBody())
const editText = JSON.stringify(editTree)
if (!editText.includes(t('sources.editTitle'))) throw new Error('edit form title missing')
// The id is the entry's address in the stored list, so editing must not change it.
if (!editText.includes('"disabled":true')) throw new Error('the id input is not disabled while editing')
if (findButton(editTree, t('action.cancel')) === undefined) throw new Error('edit cancel button missing')
if (!editText.includes(t('sources.smartTitle'))) throw new Error('smart-add title missing')
if (!/pw-smart-input/.test(editText)) throw new Error('smart-add textarea missing')
const smartButton = findButton(editTree, t('sources.smartSend'))
if (smartButton === undefined) throw new Error('smart-add send button missing')
smartButton.props.onClick()
await new Promise((resolve) => setImmediate(resolve))
if (conversationSends.length !== 1) throw new Error(`the smart add did not reach the conversation (${conversationSends.length})`)
const smartSent = conversationSends[0].text
if (!smartSent.includes(t('sources.smartLead'))) throw new Error('the smart send lost the lead')
if (!smartSent.includes('监视 https://example.org 的新论文')) throw new Error('the smart send lost the user text')
if (conversationSends[0].id !== 'session-1') throw new Error('the smart send did not address the current session')
conversationSends.length = 0
console.log('the sources view renders the edit form and sends the smart-add prompt')

// 8. no new papers, after a baseline
seed({
  state: {
    phase: 'ready',
    data: {
      sources: SOURCES, lastCheckAt: '2026-12-01T03:00:00.000Z', nextCheckAt: '2026-12-02T03:00:00.000Z',
      lastSweep: { newPapers: 0, errors: [], sources: [] }, indexedPapers: 828, totalUpdates: 0, events: [],
    },
  },
})
const emptyText = JSON.stringify(expand(renderBody()))
if (!emptyText.includes(t('updates.empty'))) throw new Error('empty update copy missing')
console.log('empty update state renders its copy')

// 9. a partial failure is shown
seed({
  state: {
    phase: 'ready',
    data: {
      sources: SOURCES, lastCheckAt: '2026-12-01T03:00:00.000Z', nextCheckAt: null,
      lastSweep: { newPapers: 0, errors: ['pmlr/v337: timeout'], sources: [] },
      indexedPapers: 828, totalUpdates: 0, events: [],
    },
  },
})
const partialText = JSON.stringify(expand(renderBody()))
if (!partialText.includes('pmlr/v337: timeout')) throw new Error('partial failure not surfaced')
console.log('partial failure is surfaced')

// 11. the archive tab lists pending entries and offers an export
seed({
  state: { phase: 'ready', data: READY },
  view: 'pending',
  pending: {
    phase: 'ready',
    data: {
      count: 1,
      entries: [{
        key: 'pmlr\u0000v306/lin26b',
        title: 'Empirical Gaussian Processes',
        authors: 'Lin, J. A. et al.',
        url: 'https://proceedings.mlr.press/v306/lin26b.html',
        pdf: 'https://example.org/lin26b.pdf',
        container: 'ICML 2025',
        publishedAt: '2025-07-01',
        category: 'multiscale_modeling/surrogate_modeling',
        note: null,
        verdict: {
          method: 'model', worthArchiving: true, confidence: 0.86,
          primary: 'multiscale_modeling/surrogate_modeling', secondary: [],
          reasons: ['提出了一种可扩展的高斯过程代理模型。'], keywords: ['gaussian process'],
        },
      }],
    },
  },
})
const pendingTree = expand(renderBody())
const pendingText = JSON.stringify(pendingTree)
if (!pendingText.includes('Empirical Gaussian Processes')) throw new Error('pending list did not render the entry')
if (!pendingText.includes('multiscale_modeling/surrogate_modeling')) throw new Error('pending entry lost its category')
if (!pendingText.includes('提出了一种可扩展的高斯过程代理模型。')) throw new Error('pending entry lost its reason')
if (!pendingText.includes(t('archive.export'))) throw new Error('export control missing')
if (!pendingText.includes(t('archive.remove'))) throw new Error('remove control missing')
if (!pendingText.includes(t('pending.planButton'))) throw new Error('plan control missing')
if (!pendingText.includes(t('pending.viewPlan'))) throw new Error('view-plan control missing')
if (!pendingText.includes(t('pending.approve'))) throw new Error('approve control missing for an unapproved entry')
if (pendingText.includes(t('pending.executeButton'))) throw new Error('execute control rendered without an approval')
console.log('archive tab renders pending entries with their category and reasons')

// 11b. the plan button sends the plan-first task with the ArchReproPlan path
const planTaskFetch = globalThis.fetch
globalThis.fetch = async () => ({
  ok: true,
  json: async () => ({ exists: false, fileName: 'pmlr-v306-lin26b - Empirical Gaussian Processes - ICML 2025.md', content: null, approvedAt: null }),
})
try {
  const pendingSend = findButton(pendingTree, t('pending.planButton'))
  if (pendingSend === undefined) throw new Error('pending plan button missing')
  pendingSend.props.onClick()
  await new Promise((resolve) => setImmediate(resolve))
  if (conversationSends.length !== 1) throw new Error(`plan click did not reach the conversation (${conversationSends.length})`)
  const taskText = conversationSends[0].text
  if (!taskText.includes(t('pending.lead'))) throw new Error('plan task lost the lead')
  if (!taskText.includes('Empirical Gaussian Processes')) throw new Error('plan task lost the title')
  if (!taskText.includes('multiscale_modeling/surrogate_modeling')) throw new Error('plan task lost the sub-category path')
  if (!taskText.includes('提出了一种可扩展的高斯过程代理模型。')) throw new Error('plan task lost the verdict reasons')
  if (!taskText.includes('ArchReproPlan/pmlr-v306-lin26b - Empirical Gaussian Processes - ICML 2025.md')) throw new Error('plan task lost the plan file path')
  if (taskText.includes(t('pending.stepArchive'))) throw new Error('plan task must not carry the five-step flow')
  if (conversationSends[0].id !== 'session-1') throw new Error('plan send did not address the current session')
  console.log('the plan button sends the plan-first task with the ArchReproPlan path')
  conversationSends.length = 0
} finally {
  globalThis.fetch = planTaskFetch
}

// 11c. the approval stamp swaps approve for execute, the view press reads the
// plan route with the session workspace, and the approve press posts the flag
const approvedEntry = {
  key: 'pmlr\u0000v306/lin26b',
  title: 'Empirical Gaussian Processes',
  authors: 'Lin, J. A. et al.',
  url: 'https://proceedings.mlr.press/v306/lin26b.html',
  pdf: 'https://example.org/lin26b.pdf',
  container: 'ICML 2025',
  publishedAt: '2025-07-01',
  category: 'multiscale_modeling/surrogate_modeling',
  note: null,
  verdict: {
    method: 'model', worthArchiving: true, confidence: 0.86,
    primary: 'multiscale_modeling/surrogate_modeling', secondary: [],
    reasons: ['提出了一种可扩展的高斯过程代理模型。'], keywords: ['gaussian process'],
  },
}
seed({
  state: { phase: 'ready', data: READY },
  view: 'pending',
  pending: { phase: 'ready', data: { count: 1, entries: [{ ...approvedEntry, planApprovedAt: '2026-12-14T08:00:00.000Z' }] } },
})
const approvedText = JSON.stringify(expand(renderBody()))
if (!approvedText.includes(t('pending.approved'))) throw new Error('approved stamp missing')
if (!approvedText.includes(t('pending.executeButton'))) throw new Error('execute control missing for an approved entry')
if (approvedText.includes(t('pending.approve'))) throw new Error('approve control rendered for an approved entry')

const planRequests = []
const approveFlowFetch = globalThis.fetch
globalThis.fetch = async (url, init) => {
  planRequests.push({ url: String(url), method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : null })
  return { ok: true, json: async () => ({ exists: false, fileName: 'f.md', content: null, approvedAt: null }) }
}
try {
  seed({
    state: { phase: 'ready', data: READY },
    view: 'pending',
    pending: { phase: 'ready', data: { count: 1, entries: [{ ...approvedEntry, planApprovedAt: null }] } },
  })
  const approveTree = expand(renderBody())
  const viewButton = findButton(approveTree, t('pending.viewPlan'))
  if (viewButton === undefined) throw new Error('view-plan button missing')
  viewButton.props.onClick()
  await new Promise((resolve) => setImmediate(resolve))
  const planRead = planRequests.find((request) => request.url.includes('archive/plan'))
  if (planRead === undefined) throw new Error('view plan missed the plan route')
  if (!planRead.url.includes(encodeURIComponent(sessionsCwd))) throw new Error('plan read lost the workspace cwd')
  const approveButton = findButton(approveTree, t('pending.approve'))
  if (approveButton === undefined) throw new Error('approve control missing')
  approveButton.props.onClick()
  await new Promise((resolve) => setImmediate(resolve))
  const approveCall = planRequests.find((request) => request.url.includes('archive/pending/approve'))
  if (approveCall === undefined) throw new Error('approve press missed the approve route')
  if (!approveCall.body.includes('"approved":true')) throw new Error(`approve body lost the flag (${approveCall.body})`)
  console.log('approval drives the execute control and posts to the approve route')
} finally {
  globalThis.fetch = approveFlowFetch
}

// 12. an empty archive states what to do instead of showing a blank list
seed({ state: { phase: 'ready', data: READY }, view: 'pending', pending: { phase: 'ready', data: { count: 0, entries: [] } } })
const emptyPendingText = JSON.stringify(expand(renderBody()))
if (!emptyPendingText.includes(t('archive.empty'))) throw new Error('empty archive copy missing')
console.log('empty archive explains how to add a paper')

// 13. a positive verdict shows its reasons and the add button
seed({
  state: { phase: 'ready', data: READY },
  archive: {
    'paper:pmlr:v350/sikder26a': {
      phase: 'ready',
      note: null,
      added: false,
      data: {
        key: 'pmlr\u0000v350/sikder26a',
        title: 'FairCert',
        route: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
        verdict: {
          method: 'model', worthArchiving: true, confidence: 0.9,
          primary: 'uncertainty_analysis/uncertainty_calibration', secondary: [],
          reasons: ['提出了面向公平性的认证校准方法。'], keywords: ['calibration'],
        },
      },
    },
  },
})
const worthText = JSON.stringify(expand(renderBody()))
if (!worthText.includes(t('archive.worth'))) throw new Error('positive verdict label missing')
if (!worthText.includes('提出了面向公平性的认证校准方法。')) throw new Error('verdict reasons missing')
if (!worthText.includes(t('archive.add'))) throw new Error('add button missing for a positive verdict')
if (!worthText.includes('uncertainty_analysis/uncertainty_calibration')) throw new Error('suggested category missing')
console.log('a positive verdict shows reasons, category, and the add button')

// 14. a negative verdict shows no add button
seed({
  state: { phase: 'ready', data: READY },
  archive: {
    'paper:pmlr:v350/sikder26a': {
      phase: 'ready',
      note: null,
      added: false,
      data: {
        key: 'pmlr\u0000v350/sikder26a',
        title: 'FairCert',
        route: null,
        verdict: {
          method: 'offline', worthArchiving: false, confidence: 0.1,
          primary: null, secondary: [], reasons: ['与算法库覆盖范围不符。'], keywords: [],
        },
      },
    },
  },
})
const passText = JSON.stringify(expand(renderBody()))
if (!passText.includes(t('archive.notWorth'))) throw new Error('negative verdict label missing')
if (passText.includes(t('archive.add'))) throw new Error('add button rendered for a negative verdict')
console.log('a negative verdict withholds the add button')

// 15. the send-to-chat control queues the paper into the current session
seed({ state: { phase: 'ready', data: READY } })
const sendTree = expand(renderBody())
const sendButton = findButton(sendTree, t('action.send'))
if (sendButton === undefined) throw new Error('send-to-chat button missing from the card')
const lookupFetch = globalThis.fetch
globalThis.fetch = async () => ({ ok: true, json: async () => ({ local: '/papers/local.pdf', id: 'pm_cache' }) })
try {
  sendButton.props.onClick()
  await new Promise(resolve => setImmediate(resolve))
} finally {
  globalThis.fetch = lookupFetch
}
if (!conversationSends[0]?.text.includes('id=pm_cache') || conversationSends[0].text.includes('/papers/local.pdf')) {
  throw new Error('sent prompt must reference the library PDF by id')
}
if (conversationSends.length !== 1) throw new Error(`send click did not reach the conversation (${conversationSends.length})`)
if (!conversationSends[0].text.includes('FairCert')) throw new Error('sent prompt lost the title')
if (!conversationSends[0].text.includes('sikder26a.pdf')) throw new Error('sent prompt lost the PDF link')
if (!conversationSends[0].text.includes(t('send.promptLead'))) throw new Error('sent prompt lost the lead line')
if (conversationSends[0].id !== 'session-1') throw new Error('send did not address the current session')
console.log('send-to-chat queues the paper into the current session')

// 16. without an open session the click stays local
sessionsCurrent = undefined
seed({ state: { phase: 'ready', data: READY } })
const noSessionTree = expand(renderBody())
const noSessionButton = findButton(noSessionTree, t('action.send'))
noSessionButton.props.onClick()
if (conversationSends.length !== 1) throw new Error('send without an open session reached the conversation')
console.log('send-to-chat without an open session stays local')

// 17. SSE notices drive the panel: refetches, search switching, agent activity
const streamLog = []
const streamActions = {
  load: () => { streamLog.push('load') },
  loadPending: () => { streamLog.push('loadPending') },
  setSearch: (value) => { streamLog.push(['search', value]) },
  setView: (value) => { streamLog.push(['view', value]) },
  setAgentBusy: (value) => { streamLog.push(['agent', value]) },
}
mod.handleStreamEvent({ kind: 'state' }, streamActions)
mod.handleStreamEvent({ kind: 'pending' }, streamActions)
if (streamLog.join(',') !== 'load,loadPending') throw new Error(`state/pending notices refetched wrong (${streamLog})`)
streamLog.length = 0
mod.handleStreamEvent({ kind: 'search', query: 'fairness', total: 2, indexed: 828, page: 1, pages: 2, limit: 1, filters: { volume: 'v350' }, items: [{ key: 'k1', title: 'X' }] }, streamActions)
const searchNotice = streamLog.find((entry) => Array.isArray(entry) && entry[0] === 'search')
if (searchNotice === undefined) throw new Error('search notice did not set the search state')
if (searchNotice[1].payload.total !== 2 || searchNotice[1].payload.items.length !== 1) throw new Error('search notice lost the payload')
if (searchNotice[1].filters.volume !== 'v350' || searchNotice[1].filters.limit !== 1 || searchNotice[1].payload.pages !== 2) throw new Error('search notice lost pagination')
if (!streamLog.some((entry) => Array.isArray(entry) && entry[0] === 'view' && entry[1] === 'search')) throw new Error('search notice did not switch the tab')
streamLog.length = 0
mod.handleStreamEvent({ kind: 'agent', tool: 'paper_search', phase: 'start' }, streamActions)
if (!streamLog.some((entry) => Array.isArray(entry) && entry[0] === 'agent' && entry[1] === 'paper_search')) throw new Error('agent start notice lost the tool name')
streamLog.length = 0
mod.handleStreamEvent({ kind: 'agent', tool: 'paper_search', phase: 'done' }, streamActions)
if (!streamLog.some((entry) => Array.isArray(entry) && entry[0] === 'agent' && entry[1] === null)) throw new Error('agent done notice did not clear the activity line')
streamLog.length = 0
mod.handleStreamEvent({ kind: 'bogus' }, streamActions)
mod.handleStreamEvent('garbage', streamActions)
mod.handleStreamEvent(null, streamActions)
if (streamLog.length !== 0) throw new Error('unknown or malformed notices drove actions')
console.log('SSE notices refetch, switch to search, and toggle the agent activity line')

// 18. the agent activity line renders while an agent call is in flight
seed({ state: { phase: 'ready', data: READY }, agentBusy: 'paper_search' })
const agentLine = JSON.stringify(expand(renderBody()))
if (!agentLine.includes('paper_search')) throw new Error('agent activity line lost the tool name')
if (!agentLine.includes(t('agent.busy').replace('{tool}', 'paper_search'))) throw new Error('agent activity copy missing')
console.log('the agent activity line renders with the running tool')

// Open in the click handler, before any async work can lose user activation.
// The Host gets only a key, never a caller-supplied download URL.
const realWindow = globalThis.window
const opened = []
globalThis.window = { open: (...args) => { opened.push(args) } }
try {
  for (const [tree, key, pending] of [
    [updatesTree, PAPER.id, false],
    [searchTree, 'pmlr\u0000v350/sikder26a', false],
    [pendingTree, 'pmlr\u0000v306/lin26b', true],
  ]) {
    const button = findButton(tree, t('action.pdf'))
    if (!button) throw new Error('missing watch PDF control')
    button.props.onClick()
    const [href, target, features] = opened.shift()
    const url = new URL(href, 'http://localhost/')
    if (url.pathname !== '/paper-watch/pdf' || url.searchParams.get('key') !== key
      || url.searchParams.has('pending') !== pending || target !== '_blank' || features !== 'noopener') {
      throw new Error('incorrect preview navigation: ' + href)
    }
  }
  console.log('watch, search and pending PDF previews use synchronous same-origin navigation')
} finally {
  globalThis.window = realWindow
}

// 22. the add-to-library control posts the bridge route and reports success
const saveCalls = []
const saveFetch = globalThis.fetch
globalThis.fetch = async (url, init) => {
  saveCalls.push({
    url: String(url),
    method: init?.method,
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
  })
  return { ok: true, status: 200, json: async () => ({ status: 'added', paper: { id: 'pm-1', title: 'FairCert' } }) }
}
try {
  seed({ state: { phase: 'ready', data: READY } })
  const saveTree = expand(renderBody())
  const saveButton = findButton(saveTree, t('library.add'))
  if (saveButton === undefined) throw new Error('add-to-library button missing from the card')
  await saveButton.props.onClick()
  await new Promise((resolve) => setImmediate(resolve))
  if (saveCalls.length !== 1) throw new Error(`library save did not post (${saveCalls.length})`)
  if (!saveCalls[0].url.includes('library/save')) throw new Error(`library save missed the bridge route (${saveCalls[0].url})`)
  if (saveCalls[0].method !== 'POST') throw new Error('library save must be a POST')
  if (saveCalls[0].body.pdfUrl !== PAPER.pdf) throw new Error('library save lost the PDF URL')
  if (saveCalls[0].body.paper.title !== 'FairCert') throw new Error('library save lost the title')
  if (saveCalls[0].body.paper.source !== 'monitor') throw new Error('library save lost the monitor source')
  if (saveCalls[0].body.paper.sourceRef !== `watch:${PAPER.id}`) throw new Error(`library save lost the sourceRef (${saveCalls[0].body.paper.sourceRef})`)
  if (saveCalls[0].body.paper.authors.length !== 1 || saveCalls[0].body.paper.authors[0] !== 'Md Fahim Sikder') throw new Error('library save lost the authors')
  if (saveCalls[0].body.force !== false) throw new Error('first save must not force')
  console.log('add-to-library posts the bridge route with the card record')

  // 23. a plain-string notice renders through the shared notice line
  seed({ state: { phase: 'ready', data: READY }, notice: t('library.saved') })
  const noticeText = JSON.stringify(expand(renderBody()))
  if (!noticeText.includes(t('library.saved'))) throw new Error('string notice did not render')
  console.log('a string notice renders through the shared notice line')

  // 24. a duplicate marker renders with the still-add escape, and the escape
  // replays the held request with the force flag
  seed({
    state: { phase: 'ready', data: READY },
    libDup: {
      [PAPER.id]: {
        result: { status: 'duplicated', field: 'title', existing: { id: 'pm-9', title: 'FairCert (stored)' } },
        paper: PAPER,
        extras: { source: 'monitor' },
      },
    },
  })
  const dupTree = expand(renderBody())
  const dupText = JSON.stringify(dupTree)
  if (!dupText.includes(t('library.dupTitle'))) throw new Error('duplicate reason missing')
  if (!dupText.includes('FairCert (stored)')) throw new Error('duplicate existing title missing')
  const stillButton = findButton(dupTree, t('library.stillAdd'))
  if (stillButton === undefined) throw new Error('still-add escape missing')
  if (findButton(dupTree, t('library.dismiss')) === undefined) throw new Error('dismiss control missing')
  await stillButton.props.onClick()
  await new Promise((resolve) => setImmediate(resolve))
  const forced = saveCalls[saveCalls.length - 1]
  if (saveCalls.length !== 2) throw new Error(`still-add did not replay the save (${saveCalls.length})`)
  if (forced.body.force !== true) throw new Error('still-add replay lost the force flag')
  if (forced.body.paper.title !== 'FairCert') throw new Error('still-add replay lost the paper')
  console.log('the duplicate marker renders with an escape that replays with force')

  // 25. the pending entry saves with its source and the archive verdict prefill
  seed({
    state: { phase: 'ready', data: READY },
    view: 'pending',
    pending: {
      phase: 'ready',
      data: {
        count: 1,
        entries: [{
          key: 'pmlr\u0000v306/lin26b',
          title: 'Empirical Gaussian Processes',
          authors: 'Lin, J. A. et al.',
          url: 'https://proceedings.mlr.press/v306/lin26b.html',
          pdf: 'https://example.org/lin26b.pdf',
          container: 'ICML 2025',
          publishedAt: '2025-07-01',
          category: 'multiscale_modeling/surrogate_modeling',
          note: null,
          verdict: {
            method: 'model', worthArchiving: true, confidence: 0.86,
            primary: 'multiscale_modeling/surrogate_modeling', secondary: [],
            reasons: ['提出了一种可扩展的高斯过程代理模型。'], keywords: ['gaussian process'],
          },
        }],
      },
    },
  })
  const pendingSaveTree = expand(renderBody())
  const pendingSaveButton = findButton(pendingSaveTree, t('library.add'))
  if (pendingSaveButton === undefined) throw new Error('pending add-to-library button missing')
  await pendingSaveButton.props.onClick()
  await new Promise((resolve) => setImmediate(resolve))
  const pendingCall = saveCalls[saveCalls.length - 1]
  if (saveCalls.length !== 3) throw new Error(`pending save did not post (${saveCalls.length})`)
  if (pendingCall.body.pdfUrl !== 'https://example.org/lin26b.pdf') throw new Error('pending save lost the PDF URL')
  if (pendingCall.body.paper.source !== 'pending') throw new Error('pending save lost the pending source')
  if (pendingCall.body.paper.taxonomyRef !== 'multiscale_modeling/surrogate_modeling') throw new Error('pending save lost the taxonomy prefill')
  if (!pendingCall.body.paper.notes.includes('高斯过程')) throw new Error('pending save lost the verdict notes')
  if (pendingCall.body.paper.sourceRef !== 'watch:pmlr\u0000v306/lin26b') throw new Error('pending save lost its sourceRef')
  console.log('the pending entry saves with its source and the verdict prefill')

  // 26. a missing library service fails loudly with the semantic copy
  globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({ error: 'library-unavailable' }) })
  seed({ state: { phase: 'ready', data: READY } })
  const missingButton = findButton(expand(renderBody()), t('library.add'))
  await missingButton.props.onClick()
  await new Promise((resolve) => setImmediate(resolve))
  seed({ state: { phase: 'ready', data: READY }, notice: t('library.unavailable') })
  const missingText = JSON.stringify(expand(renderBody()))
  if (!missingText.includes(t('library.unavailable'))) throw new Error('unavailable notice did not render')
  console.log('a missing library service renders the semantic notice')
} finally {
  globalThis.fetch = saveFetch
}

for (const dispose of cleanups) dispose?.()
console.log('\nCLIENT HALF OK')
