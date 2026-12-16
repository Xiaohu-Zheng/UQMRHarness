/**
 * Bridge-route behaviour for the paperLibrary consumer seam, in both assembly
 * combinations: without the paper-management plugin (a semantic 503, never a
 * bare 404 or a silent no-op) and with a live library service (the structured
 * result passes through, the force flag travels, and service errors keep
 * their own status instead of collapsing into the bridge).
 *
 * Run: node test/library-link.test.mjs
 */
import { EventEmitter } from 'node:events'
import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import { emptyState, saveIndex, saveState } from '../lib/store.js'
import { savePending } from '../lib/pending-archive.js'
import { apply } from '../index.js'
import os from 'node:os'
import path from 'node:path'

const root = path.join(os.tmpdir(), `paper-watch-link-${process.pid}`)
const statePath = path.join(root, 'state.json')

// ---- a stand-in Cordis context (the sweep.test.mjs shape) --------------------
const tools = new Map()
const routes = new Map()
const ctx = {
  logger: {
    info: () => {},
    warn: () => {},
  },
  effect(factory) {
    const dispose = factory()
    return () => { dispose?.() }
  },
  inject(names, callback) {
    const services = {}
    if (names.includes('tools')) {
      services.tools = {
        register(definition) { tools.set(definition.name, definition); return () => {} },
      }
    }
    if (names.includes('webServer')) {
      services.webServer = {
        register(route) { routes.set(`${route.kind}:${route.path}`, route.handler); return () => {} },
      }
    }
    if (names.includes('connection')) {
      services.connection = { requestRejection() { return undefined } }
    }
    callback({ ...this, ...services, effect: this.effect.bind(this) })
  },
}

apply(ctx, {
  intervalMinutes: 1440,
  initialDelaySeconds: 3600,
  statePath,
  sources: [],
})

const handler = routes.get('exact:/paper-watch/library/save')
if (handler === undefined) throw new Error('the library-save bridge route was not registered')
console.log('bridge route registered:', 'exact:/paper-watch/library/save')

/**
 * Drive one request through the handler with a stand-in req/res pair.
 * @param method - the HTTP method.
 * @param raw - the raw body text, or undefined for an empty body.
 * @returns the collected response.
 */
const dispatch = (method, raw) => new Promise((resolve, reject) => {
  const req = new EventEmitter()
  req.method = method
  req.headers = { 'content-type': 'application/json' }
  req.destroy = () => {}
  const res = { statusCode: 0, headers: {}, body: null }
  res.writeHead = (code, headers) => { res.statusCode = code; Object.assign(res.headers, headers ?? {}) }
  res.setHeader = (name, value) => { res.headers[name] = value }
  res.end = (text) => {
    res.body = typeof text === 'string' ? text : String(text ?? '')
    resolve(res)
  }
  // Call the handler first: it registers its body listeners synchronously
  // before its first await, so the emits below land in them. Emitting after
  // the handler settles would deadlock the body read instead.
  const done = handler(req, res)
  if (raw !== undefined) req.emit('data', Buffer.from(raw))
  req.emit('end')
  done.catch(reject)
})

// ---- combination 1: paper-management not assembled --------------------------
// The stand-in context has no ctx.get at all, which is exactly what the lazy
// lookup sees when the library plugin is missing from the assembly.
{
  const missing = await dispatch('POST', JSON.stringify({ paper: { title: 'Some paper' } }))
  if (missing.statusCode !== 503) throw new Error(`a missing assembly must be 503, got ${missing.statusCode}`)
  if (JSON.parse(missing.body).error !== 'library-unavailable') {
    throw new Error(`a missing assembly lost its reason (${missing.body})`)
  }
  console.log('without the library plugin: POST answers 503 library-unavailable')

  const methodless = await dispatch('GET', undefined)
  if (methodless.statusCode !== 405) throw new Error(`GET must be 405, got ${methodless.statusCode}`)
  console.log('without the library plugin: GET answers 405 before any body is read')

  const broken = await dispatch('POST', '{not json')
  if (broken.statusCode !== 400) throw new Error(`a malformed body must be 400, got ${broken.statusCode}`)
  if (!JSON.parse(broken.body).error.includes('not valid JSON')) {
    throw new Error(`a malformed body lost its reason (${broken.body})`)
  }
  console.log('a malformed body answers 400 with its reason')

  const empty = await dispatch('POST', '')
  if (empty.statusCode !== 503) throw new Error(`an empty body still resolves the service, got ${empty.statusCode}`)
  console.log('an empty body reaches the same service check')
}

// ---- combination 2: paper-management assembled ------------------------------
// The service resolves lazily at request time, so attaching ctx.get after
// apply is exactly how the real Host behaves when both plugins are listed.
const calls = []
let stubResult = null
ctx.get = (name) => (name === 'paperLibrary'
  ? {
    async addPaper(input, options) {
      calls.push({ input, options })
      return stubResult
    },
  }
  : undefined)
{
  stubResult = { status: 'added', paper: { id: 'pm-1', title: 'Some paper' } }
  const added = await dispatch('POST', JSON.stringify({ pdfUrl: 'https://example.org/test.pdf', paper: { title: 'Some paper', abstract: 'Text' } }))
  if (added.statusCode !== 200) throw new Error(`an added paper must be 200, got ${added.statusCode}`)
  const body = JSON.parse(added.body)
  if (body.status !== 'added' || body.paper.id !== 'pm-1') throw new Error(`an added paper lost its payload (${added.body})`)
  if (calls[0].input.title !== 'Some paper' || calls[0].input.abstract !== 'Text') {
    throw new Error('the bridge lost the paper fields on the way to the service')
  }
  if (!calls[0].options.cachePdf || calls[0].options.pdfUrl !== 'https://example.org/test.pdf') {
    throw new Error('the bridge did not request PDF caching')
  }
  if (calls[0].options.force !== false) throw new Error('a plain save must not force')
  console.log('with the library plugin: an added paper passes through with its fields')

  stubResult = { status: 'duplicated', field: 'title', existing: { id: 'pm-0', title: 'Some paper' } }
  const dup = await dispatch('POST', JSON.stringify({ paper: { title: 'Some paper' } }))
  if (dup.statusCode !== 200) throw new Error(`a duplicate is a structured result, not an error: got ${dup.statusCode}`)
  const dupBody = JSON.parse(dup.body)
  if (dupBody.status !== 'duplicated' || dupBody.field !== 'title' || dupBody.existing.id !== 'pm-0') {
    throw new Error(`a duplicate lost its structure (${dup.body})`)
  }
  console.log('with the library plugin: a duplicate passes through with its structure')

  const forced = await dispatch('POST', JSON.stringify({ paper: { title: 'Some paper' }, force: true }))
  if (forced.statusCode !== 200) throw new Error(`a forced save must be 200, got ${forced.statusCode}`)
  if (calls[calls.length - 1].options.force !== true) throw new Error('the force flag did not travel to the service')
  console.log('with the library plugin: the force flag travels to the service')

  const noPaper = await dispatch('POST', JSON.stringify({ paper: 'not-an-object' }))
  if (noPaper.statusCode !== 200) throw new Error(`a non-object paper must still reach the service, got ${noPaper.statusCode}`)
  if (Object.keys(calls[calls.length - 1].input).length !== 0) {
    throw new Error('a non-object paper must degrade to an empty input')
  }
  console.log('with the library plugin: a non-object paper degrades to an empty input')

  stubResult = { error: 'title-required' }
  const rejected = await dispatch('POST', JSON.stringify({ paper: {} }))
  if (rejected.statusCode !== 400) throw new Error(`a service error must be 400, got ${rejected.statusCode}`)
  if (JSON.parse(rejected.body).error !== 'title-required') {
    throw new Error(`a service error lost its reason (${rejected.body})`)
  }
  console.log('with the library plugin: a service error answers 400 with its reason')

  ctx.get = () => ({
    addPaper: async () => { throw new Error('backend exploded') },
  })
  const crashed = await dispatch('POST', JSON.stringify({ paper: { title: 'Some paper' } }))
  if (crashed.statusCode !== 500) throw new Error(`a service crash must be 500, got ${crashed.statusCode}`)
  if (!JSON.parse(crashed.body).error.includes('backend exploded')) {
    throw new Error(`a service crash lost its message (${crashed.body})`)
  }
  console.log('with the library plugin: a service crash answers 500 with its message')
}

// The preview URL only accepts stored keys. Pending entries survive pruning.
const preview = routes.get('exact:/paper-watch/pdf')
const sendPreview = async (query, method = 'GET') => {
  const res = new EventEmitter()
  res.setHeader = (name, value) => { res[name] = value }
  res.writeHead = (status, headers) => Object.assign(res, { status, headers })
  res.end = body => { res.body = body }
  await preview({ method, url: '/paper-watch/pdf?' + query, headers: {} }, res)
  return res
}
const paper = { key: 'pmlr\0v335/lu26b', title: 'NeuroMAS', url: 'https://example.org/paper', pdf: 'https://example.org/doc.pdf' }
const query = new URLSearchParams({ key: paper.key }).toString()
const pdf = Buffer.from('%PDF-1.7\nTest\n%%EOF')
const records = []
ctx.get = () => ({
  async previewPdf(record) {
    records.push(record.pdf)
    return { bytes: pdf }
  },
})
try {
  await saveState(statePath, { ...emptyState(), events: [{ ...paper, id: 'event' }] })
  await saveIndex(statePath, { hit: { ...paper, key: 'hit' } })
  await savePending(statePath, [{ ...paper, key: 'orphan' }])
  const loading = await sendPreview(query + '&loading=1')
  assert.equal(loading.refresh, '0; url=?' + query)
  assert.match(loading.body, /<progress>/)
  for (const params of [query, 'key=hit', 'pending=1&key=orphan']) {
    const res = await sendPreview(params + '&url=https://example.org/other')
    assert.equal(res.status, 200)
    assert.equal(res.headers['content-type'], 'application/pdf')
    assert.match(res.headers['content-disposition'], /^inline/)
    assert.deepEqual(res.body, pdf)
  }
  assert.equal((await sendPreview('url=https://example.org/other')).status, 400)
  assert.equal((await sendPreview('key=missing')).status, 404)
  assert.equal((await sendPreview(query, 'POST')).status, 405)
  assert.deepEqual(records, [paper.pdf, paper.pdf, paper.pdf])
  ctx.get = () => ({ previewPdf: async () => ({ pdfError: 'invalid' }) })
  const failed = await sendPreview(query)
  assert.equal(failed.status, 502)
  assert.match(failed.body, /重试/)
  assert.ok(failed.body.includes(paper.url))
  assert.equal(failed.headers.location, undefined)
} finally {
  await rm(root, { recursive: true, force: true })
}

console.log('\nLIBRARY LINK OK')
