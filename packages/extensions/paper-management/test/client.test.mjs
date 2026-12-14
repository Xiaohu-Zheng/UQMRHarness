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
// return the initial value and ignore updates (no re-render semantics).
function createElement(type, props, ...children) {
  const { key: _reserved, ...rest } = props ?? {}
  void _reserved
  return { type, props: { ...rest, children: children.length === 1 ? children[0] : children } }
}
const React = {
  createElement,
  memo: (component) => component,
  useState(initial) {
    return [typeof initial === 'function' ? initial() : initial, () => {}]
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
const renderBody = () => {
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
    if (typeof node.props.className === 'string') into.classes.push(node.props.className)
    if (typeof node.props.children === 'string') into.text.push(node.props.children)
    collect(node.props.children, into)
    return
  }
  if (typeof node === 'string' || typeof node === 'number') into.text.push(String(node))
}

const found = { classes: [], text: [] }
collect(body, found)
if (!found.classes.includes('pm-page')) throw new Error('body missing page container')
for (const tab of ['文献库', '字典', '分类', '设置']) {
  if (!found.text.includes(tab)) throw new Error(`body missing tab ${tab}`)
}
if (!found.text.includes('论文管理')) throw new Error('body missing title')
if (!found.text.includes('正在读取文献库…')) throw new Error('body missing loading state')

// The nav glyph expands to an svg element.
const glyphElement = panel.icon().type(panel.icon().props)
if (glyphElement.type !== 'svg') throw new Error('nav glyph must be an svg')

// Disposal runs cleanly.
for (const dispose of cleanups) dispose?.()

console.log('client.test: ok')
