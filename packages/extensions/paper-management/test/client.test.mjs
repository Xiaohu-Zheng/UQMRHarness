/**
 * Runtime smoke test for the browser half without a browser.
 *
 * It evaluates client.js against a stand-in `window.__ModuleLoader__` and a
 * minimal React shim, then checks that `apply` registers the panel type, that
 * the locale dictionaries shipped, and that the body renders every view
 * (loading, empty library, the two category trees, settings) without throwing.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

let registered
globalThis.window = {
  __ModuleLoader__: {
    load(entry) { registered = entry },
  },
}

// Minimal React shim: element trees as plain objects, hooks as stubs that
// ignore updates (no re-render semantics). useState draws from `scriptedState`
// first — one slot per Body hook in declaration order — so tests can render
// the body in any view; without a script it returns the initial value.
const scriptedState = []
let hookIndex = 0
function createElement(type, props, ...children) {
  const { key: _reserved, ...rest } = props ?? {}
  void _reserved
  return { type, props: { ...rest, children: children.length === 1 ? children[0] : children } }
}
const React = {
  createElement,
  memo: (component) => component,
  useState(initial) {
    const scripted = scriptedState[hookIndex]
    hookIndex += 1
    const value = scripted !== undefined ? scripted : initial
    return [typeof value === 'function' ? value() : value, () => {}]
  },
  useEffect() {},
  useId() { return `test-${hookIndex}` },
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
if (registered.id !== '@deepseek-ai/dsh-paper-management') throw new Error(`unexpected module id ${registered.id}`)

const mod = registered.factory(requireShim)
if (!Array.isArray(mod.inject)) throw new Error('missing inject')
if (!mod.inject.includes('locale') || !mod.inject.includes('panels')) {
  throw new Error('panel must reach locale and panels')
}

const cleanups = []
const panels = []
const dictionaries = {}
const context = {
  effect(factory) {
    const dispose = factory()
    cleanups.push(dispose)
    return () => { dispose?.() }
  },
  locale: {
    register(namespace, dicts) { dictionaries[namespace] = dicts; return () => {} },
    // Mirrors the real service: the active dictionary, then English, then the key.
    bind(namespace) {
      return (key) => dictionaries[namespace]?.zh?.[key]
        ?? dictionaries[namespace]?.en?.[key]
        ?? `«${key}»`
    },
  },
  panels: {
    register(entry) { panels.push(entry); return () => {} },
  },
}

mod.apply(context)

// Both dictionaries registered, with the panel-facing keys present.
const ns = dictionaries.paperManagement
if (ns === undefined) throw new Error('locale dictionaries not registered')
for (const key of ['type.title', 'tab.library', 'tab.dicts', 'tab.taxonomy', 'tab.settings', 'tree.all', 'tree.uncategorized', 'detail.openPdf', 'detail.uploadPdf', 'settings.migrate', 'settings.migrated']) {
  if (typeof ns.zh[key] !== 'string' || ns.zh[key].length === 0) throw new Error(`missing zh key ${key}`)
  if (typeof ns.en[key] !== 'string' || ns.en[key].length === 0) throw new Error(`missing en key ${key}`)
}

// One dock panel with a nav row, a label, and a glyph.
if (panels.length !== 1) throw new Error(`expected one panel, got ${panels.length}`)
const panel = panels[0]
if (panel.id !== '@deepseek-ai/dsh-paper-management') throw new Error('panel id mismatch')
if (panel.nav !== true) throw new Error('panel must own a nav row')
if (panel.placement !== 'dock') throw new Error('panel must render in the dock column')
if (typeof panel.label !== 'function' || panel.label().length === 0) throw new Error('panel label missing')
if (typeof panel.icon !== 'function') throw new Error('panel has no nav glyph')
if (panel.label() !== '论文管理') throw new Error(`unexpected label ${panel.label()}`)

// The body renders (loading state, no fetch effects run under the shim).
const renderBody = (state = null) => {
  hookIndex = 0
  scriptedState.length = 0
  if (state !== null) scriptedState.push(...state)
  const element = panel.content()
  return element.type(element.props)
}
const body = renderBody()
if (body === null || typeof body !== 'object') throw new Error('missing body element')

// Walk the tree and collect class names and text. Function components are
// invoked (the shim has no renderer), so their subtrees are expanded.
function collect(node, into) {
  if (node === null || node === undefined || typeof node === 'boolean') return
  if (Array.isArray(node)) {
    for (const child of node) collect(child, into)
    return
  }
  if (typeof node === 'object' && node.props !== undefined) {
    if (typeof node.type === 'function') {
      collect(node.type(node.props), into)
      return
    }
    into.elements?.push(node)
    if (typeof node.props.className === 'string') into.classes.push(...node.props.className.split(' '))
    if (typeof node.props.children === 'string') into.text.push(node.props.children)
    collect(node.props.children, into)
    return
  }
  if (typeof node === 'string' || typeof node === 'number') into.text.push(String(node))
}

let found = { classes: [], text: [] }
collect(body, found)
if (!found.classes.includes('pm-page')) throw new Error('body missing page container')
for (const tab of ['文献库', '我的文献', 'UQMR文献', '设置']) {
  if (!found.text.includes(tab)) throw new Error(`body missing tab ${tab}`)
}
if (!found.text.includes('论文管理')) throw new Error('body missing title')
if (!found.text.includes('正在读取文献库…')) throw new Error('body missing loading state')

// Every view renders from a scripted state. Hook order: view, summary,
// library, filters, dicts, taxonomy, trees, treeViews, treePapers, settings,
// busy, notice, dup, form error, tree editor, side collapsed, plan reader.
const paper = (over = {}) => ({
  id: 'p1', title: 'Test paper', link: 'https://example.com', codeLink: '',
  direction: '可靠性', taxonomyRef: 'multiscale/xxx',
  categoryIds: [], abstract: 'Abstract text', keywords: ['kw1', 'kw2'],
  authors: ['Alice', 'Bob'], publicationDate: '2024-01-01', notes: '',
  source: 'manual', sourceRef: '', archiveStatus: 'none', pdfPath: '',
  createdAt: 0, updatedAt: 0, ...over,
})
const ready = { phase: 'ready', data: { entries: [] } }
const freshBrowse = { node: '', uncategorized: false, page: 0, q: '', collapsedIds: [] }
const treeNodes = [
  { id: 'mine:root', parentId: '', name: '监测收藏', position: 0 },
  { id: 'mine:leaf', parentId: 'mine:root', name: '结构可靠性', position: 0 },
]
const treesReady = {
  phase: 'ready',
  data: {
    mine: { tree: 'mine', nodes: treeNodes, counts: { 'mine:root': 1 }, uncategorized: 2 },
    uqmr: { tree: 'uqmr', nodes: [], counts: {}, uncategorized: 0 },
  },
}
const renderView = ({ view, library = { phase: 'ready', data: { total: 1, papers: [paper()] } }, filters = { q: '', source: '', page: 0, mode: 'grid' }, dicts = ready, taxonomy = null, trees = { phase: 'loading' }, treeViews = { mine: freshBrowse, uqmr: freshBrowse }, treePapers = { phase: 'ready', data: { total: 0, papers: [] } }, settings = ready, dupPrompt = null, treeEditor = null, sideCollapsed = false }) => {
  const found = { classes: [], text: [], elements: [] }
  collect(renderBody([view, ready, library, filters, dicts, taxonomy, trees, treeViews, treePapers, settings, false, null, dupPrompt, null, treeEditor, sideCollapsed, null]), found)
  return found
}
const assertClasses = (found, label, expected) => {
  for (const cls of expected) {
    if (!found.classes.includes(cls)) throw new Error(`${label} missing class ${cls}`)
  }
}

// Cards and details share the same actions regardless of their origin.
for (const name of ['library', 'dicts', 'taxonomy', 'detail']) {
  const result = renderView({
    view: { name, doc: paper() }, trees: treesReady,
    treePapers: { phase: 'ready', data: { total: 1, papers: [paper()] } },
  })
  assert.deepEqual(result.elements.map(el => el.props?.['data-action']).filter(Boolean),
    ['pdf', 'abstract', 'send', 'analyse', 'make', 'view', 'approve'], name)
}

// An approved plan alone must never mark the paper as archived.
for (const [archiveStatus, label] of [['none', '未归档'], ['pending', '待归档'], ['archived', '已归档']]) {
  const doc = paper({ source: 'pending', archiveStatus, planApproval: 'reviewed' })
  const papers = { phase: 'ready', data: { total: 1, papers: [doc] } }
  for (const [name, mode] of [['library', 'grid'], ['library', 'list'], ['dicts'], ['taxonomy'], ['detail']]) {
    const result = renderView({
      view: { name, doc }, library: papers, trees: treesReady, treePapers: papers,
      filters: { q: '', source: '', page: 0, mode },
    })
    const badges = result.elements.filter(el => el.props.className === 'pm-archive')
    assert.equal(badges.length, 1, name)
    assert.equal(badges[0].props['data-state'], archiveStatus)
    assert.ok(result.text.includes(label))
    if (name !== 'detail') {
      assert.equal(result.text.filter(text => text === '待归档').length, archiveStatus === 'pending' ? 1 : 0)
      assert.ok(!result.classes.includes('pm-source'))
      const meta = result.elements.find(el => el.props.className === 'pm-card-meta')
      assert.ok(!meta.props.title.includes('归档队列'))
    }
  }
}

// Opening a saved paper must be visibly distinct from fetching a missing PDF.
for (const [name, mode] of [['library', 'grid'], ['library', 'list'], ['dicts'], ['taxonomy'], ['detail']]) {
  for (const pdfPath of ['', 'p1.pdf']) {
    const doc = paper({ pdfPath })
    const data = { phase: 'ready', data: { total: 1, papers: [doc] } }
    const result = renderView({
      view: { name, doc }, trees: treesReady, filters: { q: '', page: 0, mode },
      library: data, treePapers: data,
    })
    const buttons = result.elements.filter(el => el.props?.['data-action'] === 'pdf')
    assert.equal(buttons.length, 1)
    assert.equal(buttons[0].props['data-local'], String(!!pdfPath))
    assert.equal(result.classes.includes('pm-pdf-file'), !!pdfPath)
    assert.ok(result.text.includes(pdfPath ? '查看本地 PDF' : '下载 PDF'), name)
    if (pdfPath && name === 'detail') assert.ok(result.text.includes(pdfPath))
  }
}

// Grid cards lead with chips and close with the archive footer and actions.
found = renderView({ view: { name: 'library' } })
assertClasses(found, 'grid', ['pm-spacer', 'pm-grid', 'pm-card', 'pm-card-chips', 'pm-card-title', 'pm-card-meta', 'pm-card-foot', 'pm-card-foot-actions', 'pm-icon-btn'])

// List mode renders compact one-row cards.
found = renderView({ view: { name: 'library' }, filters: { q: '', source: '', page: 0, mode: 'list' } })
assertClasses(found, 'list', ['pm-stack', 'pm-list-card', 'pm-list-main', 'pm-list-side', 'pm-paper-tools'])

// The empty library shows the icon, its title, the guide text, and the add CTA.
found = renderView({ view: { name: 'library' }, library: { phase: 'ready', data: { total: 0, papers: [] } } })
assertClasses(found, 'empty', ['pm-empty', 'pm-empty-icon', 'pm-empty-title', 'pm-empty-text'])
if (!found.text.includes('文献库还没有论文')) throw new Error('empty title text missing')

// An empty search result names the query and hides the generic guide text.
found = renderView({ view: { name: 'library' }, library: { phase: 'ready', data: { total: 0, papers: [] } }, filters: { q: '量子', source: '', page: 0, mode: 'grid' } })
if (!found.text.includes('没有匹配「量子」的论文。')) throw new Error('search-empty text missing')
if (found.classes.includes('pm-empty-text')) throw new Error('search-empty must not show generic empty text')

// The detail view groups facts, abstract, keywords, and notes; empty
// sections collapse instead of rendering "none" placeholders.
found = renderView({ view: { name: 'detail', doc: paper() } })
assertClasses(found, 'detail', ['pm-detail-title', 'pm-detail-chips', 'pm-detail-section', 'pm-section-label', 'pm-abstract', 'pm-row'])
if (!found.text.includes('Abstract text') || !found.text.includes('kw1')) throw new Error('detail section content missing')
found = renderView({ view: { name: 'detail', doc: paper({ abstract: '', keywords: [], notes: '', link: '', codeLink: '', authors: [], publicationDate: '', direction: '', taxonomyRef: '', createdAt: undefined, updatedAt: undefined }) } })
if (found.text.includes('无')) throw new Error('detail must not render "none" placeholders')

// The detail view lists the paper's category attachments by name.
found = renderView({ view: { name: 'detail', doc: paper({ categoryIds: ['mine:leaf'] }) }, trees: treesReady })
if (!found.text.includes('分类归属') || !found.text.includes('结构可靠性')) throw new Error('detail category chips missing')

// Each tree tab renders the sticky sidebar (all/uncategorized rows, the
// collapsible nodes with their carets and counts) beside the selected
// subtree's papers.
found = renderView({ view: { name: 'dicts' }, trees: treesReady, treePapers: { phase: 'ready', data: { total: 1, papers: [paper({ categoryIds: ['mine:root'] })] } } })
assertClasses(found, 'dicts', ['pm-tree-layout', 'pm-tree-side', 'pm-tree-head', 'pm-tree-head-label', 'pm-tree-head-actions', 'pm-tree-list', 'pm-tree-item', 'pm-tree-name', 'pm-tree-count', 'pm-tree-caret', 'pm-tree-children', 'pm-tree-main', 'pm-stack', 'pm-list-card', 'pm-card'])
if (!found.text.includes('全部文献') || !found.text.includes('未分类')) throw new Error('tree sidebar fixed rows missing')
if (!found.text.includes('监测收藏') || !found.text.includes('结构可靠性')) throw new Error('tree nodes missing')
const draggable = found.elements.find(el => el.props.draggable)
assert.ok(draggable)
const transfer = new Map()
draggable.props.onDragStart({ dataTransfer: { setData: (type, id) => transfer.set(type, id) } })
assert.equal(transfer.get('application/x-uqmr-paper'), 'p1')
const rows = found.elements.filter(el => el.props.className === 'pm-tree-item')
assert.deepEqual(rows.map(row => !!row.props.onDrop), [false, false, true, true])
if (!found.classes.includes('pm-tree-caret-spacer')) throw new Error('leaf nodes need a caret spacer')

// The tree editor renders inline where it was opened: root-level create
// above the node list, rename below its node row.
found = renderView({ view: { name: 'dicts' }, trees: treesReady, treeEditor: { mode: 'create', parentId: '', node: null, draft: '' } })
assertClasses(found, 'root create', ['pm-tree-editor'])
found = renderView({ view: { name: 'dicts' }, trees: treesReady, treeEditor: { mode: 'rename', parentId: '', node: treeNodes[0], draft: '监测收藏' } })
assertClasses(found, 'rename', ['pm-tree-editor'])

// A collapsed node hides its children; a collapsed sidebar hides the list.
found = renderView({ view: { name: 'dicts' }, trees: treesReady, treeViews: { mine: { ...freshBrowse, collapsedIds: ['mine:root'] }, uqmr: freshBrowse } })
if (found.classes.includes('pm-tree-children')) throw new Error('collapsed node must hide its children')
if (!found.classes.includes('pm-tree-caret')) throw new Error('collapsed node still needs its caret')
found = renderView({ view: { name: 'dicts' }, trees: treesReady, sideCollapsed: true })
assertClasses(found, 'side collapsed', ['pm-tree-main', 'pm-tree-side-toggle'])
if (found.classes.includes('pm-tree-side')) throw new Error('collapsed sidebar must not reserve a column')
if (found.classes.includes('pm-tree-list')) throw new Error('collapsed sidebar must hide the tree list')

// The sibling tab shows the other tree; its empty list uses the tree copy.
found = renderView({ view: { name: 'taxonomy' }, trees: treesReady })
assertClasses(found, 'taxonomy', ['pm-tree-side', 'pm-tree-item', 'pm-tree-main', 'pm-empty'])
if (!found.text.includes('这里还没有文献。')) throw new Error('tree empty copy missing')

// The settings current-root line sits on one row.
found = renderView({ view: { name: 'settings' }, settings: { phase: 'ready', data: { pdfRoot: 'D:/Papers', pdfRootSource: 'user', previousPdfRoot: null } } })
assertClasses(found, 'settings', ['pm-form', 'pm-kv-line', 'pm-kv-path'])

// The duplicate prompt is a structured card with its own actions.
found = renderView({ view: { name: 'add' }, dupPrompt: { field: 'title', input: { title: 'Test paper' }, existing: paper() } })
assertClasses(found, 'dup', ['pm-dup', 'pm-dup-title', 'pm-dup-existing', 'pm-dup-actions'])

// Add and edit share one listbox design. Personal values use category names
// (including parent nodes), whereas UQMR headers never supply a path.
const taxonomy = {
  directions: [{ id: 'multiscale', zh: '多尺度', en: 'Multiscale' }],
  categories: [{ path: 'multiscale/xxx', zh: '不确定性' }],
}
const menu = { query: '', height: 280, index: -1 }
for (const view of [{ name: 'add' }, { name: 'edit', doc: paper({ direction: '结构可靠性' }) }]) {
  found = renderView({ view, trees: treesReady, taxonomy })
  if (found.classes.filter(cls => cls === 'pm-picker').length !== 2) throw new Error('expected two category pickers')
  if (found.classes.includes('pm-picker-list')) throw new Error('pickers must start closed')
  for (const mine of [true, false]) {
    const state = [
      view, ready, ready, { q: '', source: '', page: 0, mode: 'grid' }, ready, taxonomy, treesReady, { mine: freshBrowse, uqmr: freshBrowse },
      ready, ready, false, null, null, null, null, false,
      null, undefined, mine ? menu : null, mine ? null : menu,
    ]
    found = { classes: [], text: [], elements: [] }
    collect(renderBody(state), found)
    assertClasses(found, 'category menu', ['pm-picker-list', 'pm-picker-root', 'pm-picker-sub'])
    const controls = found.elements.filter(el => el.props.role === 'combobox')
    const list = found.elements.find(el => el.props.role === 'listbox')
    const input = controls[mine ? 0 : 1]
    if (input.props['aria-controls'] !== list.props.id || input.props.readOnly === mine) throw new Error('wrong picker binding')
    const label = found.elements.find(el => el.props.htmlFor === input.props.id)
    if (label.props.children !== (mine ? '我的文献' : 'UQMR文献')) throw new Error('wrong category label')
    const options = found.elements.filter(el => el.props.role === 'option')
    if (options.length !== (mine ? 3 : 2)) throw new Error('wrong selectable rows')
    if (view.name === 'edit' && !options.at(-1).props['aria-selected']) throw new Error('saved value not selected')
    for (const text of mine ? ['监测收藏', '结构可靠性'] : ['多尺度', '不确定性', 'multiscale/xxx']) {
      if (!found.text.includes(text)) throw new Error(`missing category ${text}`)
    }
  }
}

// The nav glyph expands to an svg element.
const glyphElement = panel.icon().type(panel.icon().props)
if (glyphElement.type !== 'svg') throw new Error('nav glyph must be an svg')

// A local save must refresh both trees without SSE. A later external edit
// must also refresh them, even if the older requests finish last.
const effects = []
const updates = []
const useState = React.useState
React.useState = (initial) => {
  const slot = hookIndex
  const state = useState(initial)
  return slot === 6 ? [state[0], value => updates.push(value)] : state
}
React.useEffect = effect => effects.push(effect)
let stream
class EventSource {
  constructor() { stream = this }
  close() {}
}
const pending = []
const calls = []
let pdfResponse = { local: null, remote: 'https://example.org/broken.pdf', link: 'https://example.org', pdfError: 'network' }
const fetch = async (url, init) => {
  if (url === 'paper-management/actions') {
    const body = JSON.parse(init.body)
    calls.push(body)
    if (body.action === 'pdf') return { ok: true, json: async () => pdfResponse }
    const value = body.action === 'source'
      ? { local: '/library/p1.pdf', link: 'https://example.org' }
      : { file: 'ArchReproPlan/p1.md', content: 'Plan', revision: 'v1' }
    return { ok: true, json: async () => value }
  }
  if (url.startsWith('paper-management/tree?')) {
    return new Promise(resolve => pending.push({
      tree: new URLSearchParams(url.split('?')[1]).get('which'),
      finish: count => resolve({ ok: true, json: async () => ({ mounted: count }) }),
    }))
  }
  return { ok: true, json: async () => init.method === 'PUT' ? { status: 'updated', paper: paper() } : {} }
}
const edit = { classes: [], text: [], elements: [] }
collect(renderBody([{ name: 'edit', doc: paper() }]), edit)
const disposers = effects.map(effect => effect())
const takeRequests = () => {
  const requests = pending.splice(0)
  assert.deepEqual(requests.map(request => request.tree).sort(), ['mine', 'uqmr'])
  return count => requests.forEach(request => request.finish(count))
}
const finishInitial = takeRequests()
edit.elements.find(el => el.type === 'form').props.onSubmit({ preventDefault() {} })
await setImmediate()
const finishSave = takeRequests()
stream.onmessage({ data: JSON.stringify({ kind: 'papers' }) })
const finishExternal = takeRequests()
finishExternal(0)
await setImmediate()
finishSave(1)
finishInitial(2)
await setImmediate()
assert.deepEqual(updates, [{ phase: 'ready', data: { mine: { mounted: 0 }, uqmr: { mounted: 0 } } }])
for (const dispose of disposers) dispose?.()

// Send a library reference and fallback without embedding a Host path. Approve
// without a preview must only read the plan, never authorise execution.
React.useEffect = () => {}
const sends = []
context.sessions = {
  list: { getSnapshot: () => ({ current: 'chat', byId: { chat: { cwd: '/work' } } }) },
  scope: () => ({ get: () => ({ send: text => sends.push(text) }) }),
}
const controls = renderView({ view: { name: 'library' } })
const clickAction = action => controls.elements.find(el => el.props['data-action'] === action).props.onClick()
await clickAction('make')
assert.equal(sends.length, 1)
assert.ok(!sends[0].includes('/library/p1.pdf'))
for (const expected of ['paper_library get · id=p1', 'https://example.org', 'ArchReproPlan/p1.md']) {
  assert.ok(sends[0].includes(expected))
}
await clickAction('send')
assert.equal(sends.length, 2)
assert.ok(sends[1].includes('paper_library get · id=p1'))
assert.ok(sends[1].includes('Abstract text'))
assert.ok(!sends[1].includes('/library/p1.pdf'))
assert.ok(!sends[1].includes('ArchReproPlan'))
await clickAction('approve')
assert.deepEqual(calls.map(call => call.action), ['source', 'plan', 'plan'])
assert.equal(calls[2].cwd, '/work')
assert.equal(sends.length, 2)

// Failed downloads keep the user in the library. Successful downloads
// offer a separate view action so delayed responses never rely on a popup.
const opened = []
globalThis.window.open = url => opened.push(url)
await clickAction('pdf')
assert.deepEqual(opened, [])
pdfResponse = { local: '/library/p1.pdf', remote: 'https://example.org/broken.pdf' }
await clickAction('pdf')
assert.deepEqual(opened, [])
const saved = renderView({ view: { name: 'detail', doc: paper({ pdfPath: 'p1.pdf' }) } })
await saved.elements.find(el => el.props['data-action'] === 'pdf').props.onClick()
assert.deepEqual(opened, ['paper-management/pdf/p1?resolved=1'])

// Disposal runs cleanly.
for (const dispose of cleanups) dispose?.()

console.log('client.test: ok')
