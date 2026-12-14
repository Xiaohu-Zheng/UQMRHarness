/**
 * Runtime smoke test for the browser half without a browser.
 *
 * It evaluates client.js against a stand-in `window.__ModuleLoader__` and a
 * minimal React shim, then checks that `apply` registers the panel type, that
 * the locale dictionaries shipped, and that the body renders every view
 * (loading, empty library, dicts, taxonomy, settings) without throwing.
 */
import { readFileSync } from 'node:fs'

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
  useRef(value) { return { current: value } },
  useCallback(fn) { return fn },
  useMemo(fn) { return fn() },
}

const requireShim = (name) => {
  if (name === 'react') return React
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
for (const key of ['type.title', 'tab.library', 'tab.dicts', 'tab.taxonomy', 'tab.settings', 'detail.openPdf', 'detail.uploadPdf', 'settings.migrate', 'settings.migrated']) {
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
for (const tab of ['文献库', '字典', '分类', '设置']) {
  if (!found.text.includes(tab)) throw new Error(`body missing tab ${tab}`)
}
if (!found.text.includes('论文管理')) throw new Error('body missing title')
if (!found.text.includes('正在读取文献库…')) throw new Error('body missing loading state')

// Every view renders from a scripted state. Hook order: view, summary,
// library, filters, dicts, taxonomy, settings, busy, notice, dup, form error.
const paper = (over = {}) => ({
  id: 'p1', title: 'Test paper', link: 'https://example.com', codeLink: '',
  direction: '可靠性', algorithmName: 'MC', taxonomyRef: 'multiscale/xxx',
  abstract: 'Abstract text', keywords: ['kw1', 'kw2'], authors: ['Alice', 'Bob'],
  publicationDate: '2024-01-01', notes: '', source: 'manual', sourceRef: '',
  archiveStatus: 'none', pdfPath: '', createdAt: 0, updatedAt: 0, ...over,
})
const ready = { phase: 'ready', data: { entries: [] } }
const renderView = ({ view, library = { phase: 'ready', data: { total: 1, papers: [paper()] } }, filters = { q: '', source: '', page: 0, mode: 'grid' }, dicts = ready, taxonomy = null, settings = ready, dupPrompt = null }) => {
  const found = { classes: [], text: [] }
  collect(renderBody([view, ready, library, filters, dicts, taxonomy, settings, false, null, dupPrompt, null]), found)
  return found
}
const assertClasses = (found, label, expected) => {
  for (const cls of expected) {
    if (!found.classes.includes(cls)) throw new Error(`${label} missing class ${cls}`)
  }
}

// Grid cards lead with chips and close with the archive footer and actions.
found = renderView({ view: { name: 'library' } })
assertClasses(found, 'grid', ['pm-spacer', 'pm-grid', 'pm-card', 'pm-card-chips', 'pm-card-title', 'pm-card-meta', 'pm-card-foot', 'pm-card-foot-actions', 'pm-icon-btn'])

// List mode renders compact one-row cards.
found = renderView({ view: { name: 'library' }, filters: { q: '', source: '', page: 0, mode: 'list' } })
assertClasses(found, 'list', ['pm-stack', 'pm-list-card', 'pm-list-main', 'pm-list-side'])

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
found = renderView({ view: { name: 'detail', doc: paper({ abstract: '', keywords: [], notes: '', link: '', codeLink: '', authors: [], publicationDate: '', direction: '', algorithmName: '', taxonomyRef: '', createdAt: undefined, updatedAt: undefined }) } })
if (found.text.includes('无')) throw new Error('detail must not render "none" placeholders')

// Dict columns carry visible input boxes and the entry list.
found = renderView({ view: { name: 'dicts' }, dicts: { phase: 'ready', data: { entries: [{ kind: 'direction', name: '可靠性' }] } } })
assertClasses(found, 'dicts', ['pm-dict-grid', 'pm-dict-col', 'pm-input-box', 'pm-dict-list', 'pm-dict-item'])

// Taxonomy groups carry their per-direction sub-category counts.
found = renderView({ view: { name: 'taxonomy' }, taxonomy: { directions: [{ id: 'reliability', zh: '可靠性', en: 'Reliability' }], categories: [{ path: 'reliability/struct', zh: '结构可靠性', en: 'Structural' }] } })
assertClasses(found, 'taxonomy', ['pm-tax-group', 'pm-tax-dir', 'pm-tax-count', 'pm-tax-items', 'pm-tax-chip'])

// The settings current-root line sits on one row.
found = renderView({ view: { name: 'settings' }, settings: { phase: 'ready', data: { pdfRoot: 'D:/Papers', pdfRootSource: 'user', previousPdfRoot: null } } })
assertClasses(found, 'settings', ['pm-form', 'pm-kv-line', 'pm-kv-path'])

// The duplicate prompt is a structured card with its own actions.
found = renderView({ view: { name: 'add' }, dupPrompt: { field: 'title', input: { title: 'Test paper' }, existing: paper() } })
assertClasses(found, 'dup', ['pm-dup', 'pm-dup-title', 'pm-dup-existing', 'pm-dup-actions'])

// The nav glyph expands to an svg element.
const glyphElement = panel.icon().type(panel.icon().props)
if (glyphElement.type !== 'svg') throw new Error('nav glyph must be an svg')

// Disposal runs cleanly.
for (const dispose of cleanups) dispose?.()

console.log('client.test: ok')
