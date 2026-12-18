/**
 * Drive the panel's archive button for real.
 *
 * The other client tests assert that the button renders. This walks the rendered
 * tree, presses "add to pending", and records what the component actually posts —
 * the only way to tell a wiring fault from a Host fault without browser control.
 *
 * Run: node test/archive-click.test.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

// A hook shim whose setters keep their value, so a second render sees the update.
const hookQueue = []
const hookValues = new Map()
let hookCursor = 0

const React = {
  createElement(type, props, ...children) {
    // React treats `key` as its own prop and never passes it to a component. Stripping
    // it here keeps this shim honest: a component that reads `props.key` would see
    // `undefined` in a browser, and the tests must see the same.
    const { key: _key, ...rest } = props ?? {}
    void _key
    return { type, props: { ...rest, children: children.length === 1 ? children[0] : children } }
  },
  memo: (component) => component,
  useState(initial) {
    const index = hookCursor
    hookCursor += 1
    if (!hookValues.has(index)) {
      hookValues.set(index, hookQueue.length > 0 ? hookQueue.shift() : (typeof initial === 'function' ? initial() : initial))
    }
    return [hookValues.get(index), (next) => {
      const current = hookValues.get(index)
      hookValues.set(index, typeof next === 'function' ? next(current) : next)
    }]
  },
  useEffect() {},
  useRef(value) { return { current: value } },
  useCallback(fn) { return fn },
  useMemo(fn) { return fn() },
}

/** Every request the component issued, so assertions can inspect the exact call. */
const requests = []
let refuseAdd = false
let pendingCount = 0

globalThis.fetch = async (url, init = {}) => {
  const target = String(url)
  const method = init.method ?? 'GET'
  requests.push({ url: target, method, body: init.body })
  const respond = (payload, status = 200) => ({ ok: status < 300, status, json: async () => payload })
  if (target.includes('archive/pending')) {
    if (method === 'POST') {
      if (refuseAdd) return respond({ error: 'no-category' }, 422)
      pendingCount += 1
      return respond({ ok: true, added: true, entry: JSON.parse(init.body), count: pendingCount })
    }
    return respond({ entries: [], count: pendingCount, problem: null })
  }
  if (target.includes('archive/taxonomy')) {
    return respond({ directions: [], categories: [], model: null, mode: 'auto', diagnostics: {} })
  }
  return respond({})
}

globalThis.window = { __ModuleLoader__: { load(entry) { globalThis.__entry = entry } } }
eval(source)

const mod = globalThis.__entry.factory((name) => {
  if (name === 'react') return React
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return { MarkdownText: ({ text }) => text }
  throw new Error(`unexpected require(${name})`)
})

// Mount the client half exactly as the shipped test does.
const dictionaries = {}
const panels = []
const context = {
  effect(factory) { factory(); return () => {} },
  locale: {
    register(namespace, dicts) { dictionaries[namespace] = dicts; return () => {} },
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
  panels: { register(entry) { panels.push(entry); return () => {} } },
}
mod.apply(context)

const t = (key, params) => context.locale.bind('paperWatch')(key, params)
const panel = panels[0]
assert.ok(panel, 'the panel was not registered')
assert.equal(panel.placement, 'dock', 'the panel must render in the dock column')
// The body closes over the bound translate; `renderBody` is unused here.
// `content` returns a mounted element, so unwrap one level.
const Body = () => {
  const element = panel.content({ renderBody: () => null })
  return element.type(element.props)
}

// One analysed paper, already judged worth archiving.
const CARD_KEY = 'paper:pmlr:v350/sikder26a'
const CANONICAL = 'pmlr\u0000v350/sikder26a'
const PAPER = {
  id: CARD_KEY, key: CANONICAL, kind: 'paper', at: '2026-12-01T03:00:00.000Z',
  sourceId: 'pmlr', sourceTitle: 'PMLR', container: 'v350',
  title: 'FairCert', authors: 'Md Fahim Sikder', pages: '8-23', publishedAt: '2026-09-30',
  url: 'https://proceedings.mlr.press/v350/sikder26a.html', pdf: 'https://example.org/p.pdf',
  abstract: 'A short abstract about fairness.',
}
const STATE = {
  sources: [{ id: 'pmlr', kind: 'pmlr', title: 'PMLR', keywords: [], baselineAt: 'x', lastCheckAt: 'x', lastError: null, items: 1 }],
  lastCheckAt: 'x', nextCheckAt: 'y', lastCheckOk: true, lastError: null,
  lastSweep: { newPapers: 1, errors: [], sources: [] },
  indexedPapers: 828, totalUpdates: 1, events: [PAPER],
}
const VERDICT = {
  phase: 'ready',
  note: null,
  added: false,
  canonicalKey: CANONICAL,
  data: {
    key: CANONICAL,
    title: 'FairCert',
    route: { provider: 'p', model: 'm' },
    verdict: {
      method: 'model', worthArchiving: true, confidence: 0.9,
      primary: 'uncertainty_analysis/uncertainty_calibration', secondary: [],
      reasons: ['提出了公平性认证校准方法。'], keywords: ['calibration'],
    },
  },
}

/** Seed the component's hooks in declaration order. */
function seed({ archive }) {
  hookValues.clear()
  hookQueue.length = 0
  hookQueue.push({ phase: 'ready', data: STATE }, false, null, '', '', '', null, 'watch', { phase: 'idle' }, {}, archive, { phase: 'idle' })
  hookCursor = 0
  return Body()
}

/** Find the first element in a rendered tree that matches. */
function find(node, predicate) {
  if (node === null || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, predicate)
      if (hit !== null) return hit
    }
    return null
  }
  if (predicate(node)) return node
  const children = node.props?.children
  return children === undefined ? null : find(children, predicate)
}

/**
 * Expand function components into their rendered output.
 *
 * The panel nests PaperCard and ArchiveVerdict as function components; searching the
 * unexpanded tree would find neither, so every function-typed node is invoked.
 */
function expand(node, depth = 0) {
  if (depth > 30 || node === null || typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map((child) => expand(child, depth + 1))
  if (typeof node.type === 'function') return expand(node.type(node.props), depth + 1)
  const props = { ...node.props }
  if (props.children !== undefined) props.children = expand(props.children, depth + 1)
  return { type: node.type, props }
}

const isAddButton = (node) => node.type === 'button'
  && typeof node.props?.onClick === 'function'
  && JSON.stringify(node.props.children ?? '').includes(t('archive.add'))

// --- press add -------------------------------------------------------------------
const tree = seed({ archive: { [CANONICAL]: VERDICT } })
const button = find(expand(tree), isAddButton)
assert.notEqual(button, null, `the "${t('archive.add')}" button did not render`)
assert.equal(button.props.disabled, false, 'the add button is disabled')
console.log('found the add button, enabled')

await button.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 30))

const posted = requests.filter((request) => request.method === 'POST' && request.url.includes('archive/pending'))
console.log(`POSTs to the pending route: ${posted.length}`)
for (const request of posted) console.log(`  body: ${request.body}`)
assert.equal(posted.length, 1, 'pressing add should post exactly once to the pending route')

const body = JSON.parse(posted[0].body)
assert.equal(body.key, CANONICAL, `the queue received "${body.key}" instead of the index key`)
assert.equal(body.category, 'uncertainty_analysis/uncertainty_calibration')
// The stored reason must be the one the reader approved, so the verdict travels with
// the request instead of being recomputed on the Host.
assert.equal(body.verdict.method, 'model', 'the posted verdict was dropped')
assert.deepEqual(body.verdict.reasons, ['提出了公平性认证校准方法。'])
console.log('the posted request carries the verdict the reader was shown')
console.log('the posted key is the canonical index key, not the event id')

// --- the verdict block reflects the post-add state --------------------------------
// The question this answers is whether ArchiveVerdict renders a confirmation once the
// state says the paper is queued. Rendering it directly avoids depending on this
// harness's hook re-entrancy, which a real React renderer provides and it does not.
const { ArchiveVerdict } = mod.components
assert.equal(typeof ArchiveVerdict, 'function', 'ArchiveVerdict was not exported for tests')

const confirmedText = JSON.stringify(expand(ArchiveVerdict({
  t,
  key: CARD_KEY,
  state: { ...VERDICT, adding: false, added: true },
  onAdd: () => {},
})))
assert.ok(confirmedText.includes(t('archive.added')), 'the verdict block did not confirm the paper as pending')
assert.ok(!confirmedText.includes(t('archive.add')), 'the add button survived the added state')
console.log('the verdict block converts the add button into a pending confirmation')

// --- a refusal is surfaced -------------------------------------------------------
const failedText = JSON.stringify(expand(ArchiveVerdict({
  t,
  key: CARD_KEY,
  state: { phase: 'error', message: 'no-category' },
  onAdd: () => {},
})))
assert.ok(failedText.includes(t('archive.failed')), 'a refused add was not reported')
assert.ok(failedText.includes('no-category'), 'the refusal reason was dropped')
console.log('a refused add is surfaced as a failure notice')

console.log('\nARCHIVE CLICK OK')
