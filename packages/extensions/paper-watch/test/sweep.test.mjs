/**
 * End-to-end harness for the host half against the live PMLR site plus two local
 * fixture sites (an RSS feed and a link-list page) served from one throwaway
 * HTTP server, so the multi-source path is exercised without depending on a
 * third-party service staying up.
 *
 * Run: node test/sweep.test.mjs
 */
import { apply } from '../index.js'
import { planFileNameFor } from '../lib/pending-archive.js'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const root = path.join(os.tmpdir(), `paper-watch-e2e-${process.pid}`)
const statePath = path.join(root, 'state.json')
// The paper index lives in its own file beside the state snapshot.
const indexPath = path.join(root, 'index.json')
await fs.rm(root, { recursive: true, force: true })

// ---- a local fixture site: one RSS feed and one link listing -----------------
const feedItems = [
  { title: 'Fixture fairness paper', link: 'https://example.org/papers/fixture-1', summary: 'A study of <em>fairness</em> in ranking.', date: 'Tue, 01 Dec 2026 00:00:00 +0000' },
  { title: 'Fixture unrelated paper', link: 'https://example.org/papers/fixture-2', summary: 'Nothing to do with the other one.', date: 'Mon, 30 Nov 2026 00:00:00 +0000' },
]
const fixtureServer = http.createServer((req, res) => {
  if (req.url === '/feed.xml') {
    res.writeHead(200, { 'content-type': 'application/rss+xml' })
    res.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>Fixture feed</title>
${feedItems.map((item) => `<item><title>${item.title}</title><link>${item.link}</link><description>${item.summary.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</description><pubDate>${item.date}</pubDate><guid>${item.link}</guid></item>`).join('\n')}
</channel></rss>`)
    return
  }
  if (req.url === '/list/') {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(`<html><body>
      <a href="/papers/listed-1.html">Listed fairness paper</a>
      <a href="/about.html">About this site</a>
    </body></html>`)
    return
  }
  res.writeHead(404)
  res.end()
})
await new Promise((resolve) => fixtureServer.listen(0, '127.0.0.1', resolve))
const fixturePort = fixtureServer.address().port
const fixtureOrigin = `http://127.0.0.1:${fixturePort}`

// ---- a stand-in Cordis context ----------------------------------------------
const effects = []
const tools = new Map()
const routes = new Map()
const logs = []
const ctx = {
  logger: {
    info: (message) => logs.push(`INFO ${message}`),
    warn: (message) => logs.push(`WARN ${message}`),
  },
  effect(factory) {
    const dispose = factory()
    effects.push(dispose)
    return () => { dispose?.() }
  },
  inject(names, callback) {
    const services = {}
    if (names.includes('tools')) {
      services.tools = {
        register(definition) { tools.set(definition.name, definition); return () => { tools.delete(definition.name) } },
      }
    }
    if (names.includes('webServer')) {
      services.webServer = {
        register(route) { routes.set(`${route.kind}:${route.path}`, route.handler); return () => { routes.delete(`${route.kind}:${route.path}`) } },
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
  indexLimit: 5000,
  initialDelaySeconds: 3600,
  statePath,
  sources: [
    { id: 'pmlr', kind: 'pmlr', title: 'PMLR', recentVolumes: 3 },
    { id: 'fixture-feed', kind: 'feed', title: 'Fixture feed', url: `${fixtureOrigin}/feed.xml` },
    { id: 'fixture-list', kind: 'listing', title: 'Fixture list', url: `${fixtureOrigin}/list/`, hrefPattern: '/papers/[^/]+\\.html$' },
  ],
})

const updates = tools.get('paper_updates')
const search = tools.get('paper_search')
if (updates === undefined || search === undefined) throw new Error('tools were not registered')
console.log('tools:', [...tools.keys()].join(', '))
console.log('routes:', [...routes.keys()].join(', '))

const exec = { signal: undefined }
const call = (tool, args) => tool.execute(args, exec)

console.log('\n=== 1. first scan (baseline for all three sources) ===')
console.log(await call(updates, { action: 'check' }))

console.log('\n=== 2. status ===')
console.log(await call(updates, { action: 'status' }))

console.log('\n=== 3. search: keyword across everything indexed ===')
console.log(await call(search, { query: 'fairness', limit: 5, abstracts: true }))

console.log('\n=== 4. search: two words must both match ===')
console.log(await call(search, { query: 'fairness ranking' }))
console.log('--- expected: the fixture paper (title/abstract) and PMLR papers containing both words ---')

console.log('\n=== 5. search: no match ===')
console.log(await call(search, { query: 'zzzznotaword' }))

console.log('\n=== 6. simulate publication: a new PMLR paper and a new feed item ===')
const state = JSON.parse(await fs.readFile(statePath, 'utf8'))
const index = JSON.parse(await fs.readFile(indexPath, 'utf8'))
const pmlrVolumes = Object.keys(state.sources).length > 0
  ? Object.entries(state.sources).find(([id]) => id === 'pmlr')
  : undefined
if (pmlrVolumes === undefined) throw new Error('pmlr source record missing')
for (const key of Object.keys(state.sources.pmlr.documents)) {
  if (/\/v\d+\/assets\/bib\/citeproc\.yaml$/.test(key)) delete state.sources.pmlr.documents[key]
}
// Drop one indexed PMLR paper so the site's copy looks newly published.
const pmlrEntries = index.filter((paper) => paper.sourceId === 'pmlr')
const newestPmlr = pmlrEntries[0]
const remaining = index.filter((paper) => paper.key !== newestPmlr.key)
await fs.writeFile(statePath, JSON.stringify(state), 'utf8')
await fs.writeFile(indexPath, JSON.stringify(remaining), 'utf8')
const dropped = newestPmlr.title
console.log(`(simulated: ${dropped} re-appears; one new feed item also appears)`)

feedItems.push({
  title: 'Fixture brand-new paper',
  link: 'https://example.org/papers/fixture-3',
  summary: 'A brand new fairness result.',
  date: 'Wed, 02 Dec 2026 00:00:00 +0000',
})

console.log(await call(updates, { action: 'check', limit: 5 }))

console.log('\n=== 7. list after the simulation ===')
console.log(await call(updates, { action: 'list', limit: 5 }))

console.log('\n=== 8. search finds the newly published paper ===')
console.log(await call(search, { query: 'brand-new', limit: 3 }))

console.log('\n=== 8. an unchanged third scan keeps the reported counts ===')
// Second 304 round: every document revalidates, so a source's item count must be
// remembered rather than reported as zero.
console.log(await call(updates, { action: 'check' }))
const settled = JSON.parse(await fs.readFile(statePath, 'utf8'))
console.log('item counts after the unchanged scan:', JSON.stringify(Object.fromEntries(
  Object.entries(settled.sources).map(([id, record]) => [id, record.itemCount]),
)))
for (const [id, record] of Object.entries(settled.sources)) {
  if (record.itemCount === 0) throw new Error(`${id} reported zero items after an unchanged scan`)
}

console.log('\n=== 9. a snapshot with lost per-volume counts repairs itself ===')
// An older snapshot can carry zero per-volume counts while the index still holds
// the papers; the sweep must restore them from the index rather than keep zero.
const withered = JSON.parse(await fs.readFile(statePath, 'utf8'))
for (const volume of withered.sources.pmlr.volumes) volume.count = 0
withered.sources.pmlr.itemCount = 0
await fs.writeFile(statePath, JSON.stringify(withered), 'utf8')
await call(updates, { action: 'check' })
const healed = JSON.parse(await fs.readFile(statePath, 'utf8'))
const healedCounts = healed.sources.pmlr.volumes.map((volume) => volume.count)
console.log('per-volume counts after repair:', healedCounts.join(','))
if (!healedCounts.some((count) => count > 0)) throw new Error('per-volume counts were not repaired from the index')
if (healed.sources.pmlr.itemCount === 0) throw new Error('source item count was not repaired')
// The source total must equal the sum of its per-volume counts, so a sweep where
// every volume answered 304 still reports the real catalogue size.
const summed = healed.sources.pmlr.volumes.reduce((total, volume) => total + volume.count, 0)
console.log(`source itemCount=${healed.sources.pmlr.itemCount} sum(volumes)=${summed}`)
if (healed.sources.pmlr.itemCount !== summed) throw new Error('source item count disagrees with its per-volume counts')

console.log('\n=== 10. a partial sweep does not shrink the reported count ===')
// Force exactly one volume to change: its document validators are dropped, so the
// rest answer 304 and the sweep reads far fewer items than the source holds.
const partial = JSON.parse(await fs.readFile(statePath, 'utf8'))
const partialPmlr = partial.sources.pmlr
const firstVolume = partialPmlr.volumes[0]
const beforeCount = partialPmlr.itemCount
const kept = {}
for (const [url, validators] of Object.entries(partialPmlr.documents)) {
  if (url.includes(`/${firstVolume.id}/`)) kept[url] = validators
}
partialPmlr.documents = kept
await fs.writeFile(statePath, JSON.stringify(partial), 'utf8')
await call(updates, { action: 'check' })
const afterPartial = JSON.parse(await fs.readFile(statePath, 'utf8')).sources.pmlr
console.log(`itemCount before=${beforeCount} after a 1-of-${afterPartial.volumes.length}-volume sweep=${afterPartial.itemCount}`)
// The reported size must not collapse when most volumes answer 304. It may grow:
// the re-read volume can genuinely have published something since the last sweep.
if (afterPartial.itemCount < beforeCount) {
  throw new Error(`a partial sweep shrank the reported source size (${beforeCount} -> ${afterPartial.itemCount})`)
}

console.log('\n=== 11. panel routes ===')
const readBody = async (handler, req) => {
  const response = { status: 0, headers: {}, writeHead(status, headers) { this.status = status; this.headers = headers }, end(body) { this.body = body } }
  await handler(req, response)
  return response
}
const stateResponse = await readBody(routes.get('exact:/paper-watch/state.json'), { method: 'GET', headers: {} })
const panel = JSON.parse(stateResponse.body)
console.log('state route:', stateResponse.status, '| sources', panel.sources.length, '| indexed', panel.indexedPapers, '| updates', panel.totalUpdates)
const searchResponse = await readBody(routes.get('prefix:/paper-watch/search'), { method: 'GET', url: '/paper-watch/search?q=fairness&limit=3', headers: {} })
const found = JSON.parse(searchResponse.body)
console.log('search route:', searchResponse.status, '| total', found.total, '| first', found.items[0]?.title)
// Every PMLR result the panel can show must carry its PDF link, or the panel
// cannot offer a download control for it. A feed or listing item has no PDF to
// point at, and the panel simply omits the control for those.
const pmlrResults = found.items.filter((item) => item.sourceId === 'pmlr')
const missingPdf = pmlrResults.filter((item) => typeof item.pdf !== 'string' || item.pdf.length === 0)
console.log(`PMLR search results carrying a PDF link: ${pmlrResults.length - missingPdf.length}/${pmlrResults.length}`)
if (pmlrResults.length === 0) throw new Error('the search returned no PMLR result to check')
if (missingPdf.length > 0) throw new Error(`PMLR search results without a PDF link: ${missingPdf.map((item) => item.title).join(', ')}`)
const legacy = await readBody(routes.get('exact:/pmlr-watch/state.json'), { method: 'GET', headers: {} })
console.log('legacy state route still answers:', legacy.status)

console.log('\n=== 12. the panel can add and remove a monitored site ===')
const sourcesRoute = routes.get('exact:/paper-watch/sources')
const listResponse = await readBody(sourcesRoute, { method: 'GET', headers: {} })
const listed = JSON.parse(listResponse.body)
console.log('sources route:', listResponse.status, '| managed', listed.managed, '| sources', listed.sources.map((source) => `${source.id}(${source.kind})`).join(', '))
if (listed.sources.length !== 3) throw new Error(`expected the 3 configured sources, got ${listed.sources.length}`)

/**
 * A stand-in POST request carrying a JSON body. A real `IncomingMessage` delivers
 * its data after the handler attaches listeners, so the body goes out on a later
 * timer tick.
 * @param body - JSON-serialisable body.
 * @returns the request stand-in.
 */
const request = (body) => {
  const handlers = {}
  const stream = {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    on(event, handler) { handlers[event] = handler; return stream },
    destroy() {},
  }
  const payload = Buffer.from(JSON.stringify(body))
  setTimeout(() => {
    handlers.data?.(payload)
    handlers.end?.()
  }, 0)
  return stream
}

console.log('\n=== 12d. archive routes: taxonomy, analyse, queue, export ===')
// A request stand-in whose method the caller chooses; the shared `request` above
// is fixed to POST, and the queue also answers DELETE.
const jsonRequest = (method, body) => {
  const handlers = {}
  const stream = {
    method,
    headers: { 'content-type': 'application/json' },
    on(event, handler) { handlers[event] = handler; return stream },
    destroy() {},
  }
  const payload = Buffer.from(JSON.stringify(body))
  setTimeout(() => {
    handlers.data?.(payload)
    handlers.end?.()
  }, 0)
  return stream
}

// The taxonomy route is what lets the panel show real library paths.
const taxonomyResponse = await readBody(routes.get('exact:/paper-watch/archive/taxonomy'), { method: 'GET', headers: {} })
const taxonomy = JSON.parse(taxonomyResponse.body)
console.log('taxonomy route:', taxonomyResponse.status,
  '| directions', taxonomy.directions.length, '| categories', taxonomy.categories.length,
  '| model', taxonomy.model === null ? '(none)' : taxonomy.model.model)
if (taxonomyResponse.status !== 200) throw new Error(`taxonomy answered ${taxonomyResponse.status}`)
if (taxonomy.directions.length !== 5) throw new Error(`expected 5 directions, got ${taxonomy.directions.length}`)
if (taxonomy.categories.length !== 29) throw new Error(`expected 29 categories, got ${taxonomy.categories.length}`)
// Every category must sit under a declared direction, or the panel cannot group it.
for (const category of taxonomy.categories) {
  const direction = taxonomy.directions.find((entry) => category.path.startsWith(`${entry.id}/`))
  if (direction === undefined) throw new Error(`${category.path} has no direction`)
}

// This harness mounts no model service, so analysis must fall back to keyword
// scoring and say so rather than failing.
const analysedPaper = found.items.find((item) => item.sourceId === 'pmlr'
  && typeof item.abstract === 'string' && item.abstract.length > 0)
if (analysedPaper === undefined) throw new Error('the search returned no PMLR paper with an abstract to analyse')
const analyseResponse = await readBody(routes.get('exact:/paper-watch/archive/analyse'),
  jsonRequest('POST', { key: analysedPaper.key }))
const analysed = JSON.parse(analyseResponse.body)
console.log('analyse route:', analyseResponse.status,
  '| method', analysed.verdict?.method,
  '| worth', analysed.verdict?.worthArchiving,
  '| confidence', analysed.verdict?.confidence)
if (analyseResponse.status !== 200) throw new Error(`analyse answered ${analyseResponse.status}: ${analyseResponse.body}`)
if (analysed.verdict === undefined) throw new Error('analyse returned no verdict')
if (analysed.verdict.method !== 'offline') throw new Error(`analyse used ${analysed.verdict.method} with no model mounted`)
if (!Array.isArray(analysed.verdict.reasons) || analysed.verdict.reasons.length === 0) {
  throw new Error('the verdict carried no reasons')
}
if (analysed.note === null) throw new Error('the offline fallback did not explain itself')
console.log('analyse reasons:', analysed.verdict.reasons.join(' / '))

// A key the index does not hold is a 404, not a crash.
const missingResponse = await readBody(routes.get('exact:/paper-watch/archive/analyse'),
  jsonRequest('POST', { key: 'pmlr\u0000v0/nope' }))
console.log('analyse of an unknown key:', missingResponse.status)
if (missingResponse.status !== 404) throw new Error(`expected 404 for an unknown key, got ${missingResponse.status}`)

// The update list names a paper by its recorded event id (`paper:<source>:<item>`),
// while the index keys it `<source>\0<item>`. Both must resolve, or the archive
// button fails in exactly the list a reader presses it in.
const eventStyleKey = `paper:pmlr:${analysedPaper.key.split('\u0000')[1]}`
const eventStyleResponse = await readBody(routes.get('exact:/paper-watch/archive/analyse'),
  jsonRequest('POST', { key: eventStyleKey }))
const eventStyle = JSON.parse(eventStyleResponse.body)
console.log('analyse by event id:', eventStyleResponse.status, '| resolved to', eventStyle.key)
if (eventStyleResponse.status !== 200) throw new Error(`an event-style id did not resolve: ${eventStyleResponse.body}`)
if (eventStyle.key !== analysedPaper.key) {
  throw new Error(`an event-style id resolved to ${eventStyle.key}, expected ${analysedPaper.key}`)
}

// A recorded update event must carry the index key, so the panel can post it back.
const stateNow = JSON.parse((await readBody(routes.get('exact:/paper-watch/state.json'), { method: 'GET', headers: {} })).body)
for (const recorded of stateNow.events) {
  if (recorded.kind !== 'paper') continue
  if (typeof recorded.key !== 'string' || !recorded.key.includes('\u0000')) {
    throw new Error(`recorded update event ${recorded.id} carries no index key`)
  }
}
console.log(`recorded update events carrying an index key: ${stateNow.events.filter((entry) => typeof entry.key === 'string').length}/${stateNow.events.length}`)

// Queue the analysed paper. A negative verdict needs an explicit category, which
// is exactly the override the panel offers.
const queueBody = analysed.verdict.worthArchiving
  ? { key: analysedPaper.key }
  : { key: analysedPaper.key, category: 'uncertainty_analysis/uncertainty_propagation' }
const addResponse = await readBody(routes.get('exact:/paper-watch/archive/pending'), jsonRequest('POST', queueBody))
const queuedAdd = JSON.parse(addResponse.body)
console.log('pending POST:', addResponse.status, '| added', queuedAdd.added,
  '| count', queuedAdd.count, '| category', queuedAdd.entry?.category)
if (addResponse.status !== 200) throw new Error(`pending POST answered ${addResponse.status}: ${addResponse.body}`)
if (queuedAdd.count < 1) throw new Error('the queue did not gain an entry')

const pendingResponse = await readBody(routes.get('exact:/paper-watch/archive/pending'), { method: 'GET', headers: {} })
const queue = JSON.parse(pendingResponse.body)
console.log('pending GET:', pendingResponse.status, '| entries', queue.count,
  '| categories', [...new Set(queue.entries.map((entry) => entry.category))].join(', '))
if (queue.count < 1) throw new Error('the queue read back empty')
const queued = queue.entries.find((entry) => entry.key === analysedPaper.key)
if (queued === undefined) throw new Error('the queued paper is missing from the queue')
if (queued.verdict.reasons.length === 0) throw new Error('the queued entry lost its reasons')
if (typeof queued.verdict.confidence !== 'number') throw new Error('the queued entry lost its confidence')

// The export is the artifact a reader hands to the library.
const exportResponse = await readBody(routes.get('exact:/paper-watch/archive/export'),
  { method: 'GET', url: '/paper-watch/archive/export', headers: {} })
console.log('export route:', exportResponse.status, '| bytes', exportResponse.body.length,
  '| has the paper:', exportResponse.body.includes(analysedPaper.title))
if (exportResponse.status !== 200) throw new Error(`export answered ${exportResponse.status}`)
if (!exportResponse.body.includes('# 待归档论文')) throw new Error('export is missing its heading')
if (!exportResponse.body.includes(analysedPaper.title)) throw new Error('export is missing the queued paper')
if (!exportResponse.body.includes(queued.category)) throw new Error('export is missing the category grouping')

// Removing the entry leaves the queue smaller.
const dropResponse = await readBody(routes.get('exact:/paper-watch/archive/pending'),
  jsonRequest('DELETE', { key: analysedPaper.key }))
const droppedEntry = JSON.parse(dropResponse.body)
console.log('pending DELETE:', dropResponse.status, '| ok', droppedEntry.ok, '| remaining', droppedEntry.count)
if (droppedEntry.ok !== true) throw new Error('the entry was not removed')
if (droppedEntry.count !== queue.count - 1) throw new Error('the queue did not shrink by one')

console.log('\n=== 12e. the events stream pushes panel notices ===')
// The stream is the live channel between the agent and an open panel: the
// handshake must answer as SSE, a queue mutation must reach the subscriber,
// and a disconnected stream must stop receiving frames.
const sseWrites = []
const sseResponse = {
  status: 0,
  headers: {},
  writeHead(status, headers) { this.status = status; this.headers = headers },
  write(chunk) { sseWrites.push(chunk) },
}
const sseHandlers = {}
const sseRequest = { on(event, handler) { sseHandlers[event] = handler } }
routes.get('exact:/paper-watch/events')(sseRequest, sseResponse)
console.log('events handshake:', sseResponse.status, '|', sseResponse.headers['content-type'],
  '| retry frame', JSON.stringify(sseWrites[0]))
if (sseResponse.status !== 200) throw new Error('the events route did not answer')
if (sseResponse.headers['content-type'].includes('text/event-stream') === false) {
  throw new Error(`the events route answered ${sseResponse.headers['content-type']}, not an SSE stream`)
}
sseWrites.length = 0
await readBody(routes.get('exact:/paper-watch/archive/pending'), jsonRequest('POST',
  { key: analysedPaper.key, category: 'uncertainty_analysis/uncertainty_propagation' }))
console.log('pending broadcast frame:', JSON.stringify(sseWrites[0]))
if (sseWrites.some((chunk) => chunk.startsWith('data: ') && chunk.includes('"kind":"pending"')) === false) {
  throw new Error(`the queue mutation pushed no pending notice: ${JSON.stringify(sseWrites)}`)
}
sseHandlers.close?.()
sseWrites.length = 0
await readBody(routes.get('exact:/paper-watch/archive/pending'), jsonRequest('POST',
  { key: analysedPaper.key, category: 'uncertainty_analysis/uncertainty_propagation' }))
console.log('frames after disconnect:', sseWrites.length)
if (sseWrites.length !== 0) throw new Error(`a closed stream still received frames: ${JSON.stringify(sseWrites)}`)
// Leave the queue as the archive tests above left it.
await readBody(routes.get('exact:/paper-watch/archive/pending'), jsonRequest('DELETE', { key: analysedPaper.key }))

console.log('\n=== 12f. the events stream over real HTTP ===')
// The fake-response probe proves the handler contract; this probe proves the
// wire: the SSE headers and frames must travel chunked HTTP to a real client,
// and a closed body must end the stream the way a closing panel tab would.
const realServer = http.createServer((req, res) => {
  const handler = routes.get(`exact:${req.url.split('?')[0]}`)
  if (handler === undefined) {
    res.writeHead(404, { 'content-type': 'application/json' })
    res.end('{}')
    return
  }
  void handler(req, res)
})
await new Promise((resolve) => realServer.listen(0, '127.0.0.1', resolve))
const realOrigin = `http://127.0.0.1:${realServer.address().port}`
const streamResponse = await fetch(`${realOrigin}/paper-watch/events`)
if (streamResponse.headers.get('content-type').includes('text/event-stream') === false) {
  throw new Error(`the real-HTTP stream answered ${streamResponse.headers.get('content-type')}`)
}
const reader = streamResponse.body.getReader()
const decoder = new TextDecoder()
const readChunk = () => Promise.race([
  reader.read().then((chunk) => (chunk.done ? '' : decoder.decode(chunk.value))),
  new Promise((_resolve, reject) => setTimeout(() => reject(new Error('no SSE bytes within 3s')), 3000)),
])
const retryFrame = await readChunk()
console.log('real-HTTP first frame:', JSON.stringify(retryFrame))
if (retryFrame.includes('retry: 3000') === false) throw new Error(`the stream opened with ${JSON.stringify(retryFrame)}`)
await fetch(`${realOrigin}/paper-watch/archive/pending`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ key: analysedPaper.key, category: 'uncertainty_analysis/uncertainty_propagation' }),
})
let noticeFrame = ''
while (noticeFrame.includes('"kind":"pending"') === false) {
  noticeFrame += await readChunk()
}
console.log('real-HTTP notice frame:', JSON.stringify(noticeFrame))
await reader.cancel()
// Keep-alive connections from the probe's fetches must not hold close() open.
realServer.closeAllConnections()
await new Promise((resolve) => realServer.close(resolve))
// Leave the queue as the archive tests above left it.
await readBody(routes.get('exact:/paper-watch/archive/pending'), jsonRequest('DELETE', { key: analysedPaper.key }))

const addedResponse = await readBody(sourcesRoute, request({
  sources: [
    ...listed.raw,
    { id: 'added-feed', kind: 'feed', title: 'Added feed', url: `${fixtureOrigin}/feed.xml` },
  ],
}))
const added = JSON.parse(addedResponse.body)
console.log('POST sources:', addedResponse.status, '| added', JSON.stringify(added.added), '| swept new', added.sweep?.newPapers)
if (addedResponse.status !== 200) throw new Error(`adding a source failed: ${addedResponse.body}`)
if (!Array.isArray(added.added) || !added.added.includes('added-feed')) throw new Error('the added source was not reported')

const afterAdd = JSON.parse((await readBody(routes.get('exact:/paper-watch/state.json'), { method: 'GET', headers: {} })).body)
console.log('sources after adding:', afterAdd.sources.map((source) => source.id).join(', '))
if (!afterAdd.sources.some((source) => source.id === 'added-feed')) throw new Error('the new source did not reach the panel state')

// A listing source without its link pattern must be refused, not stored.
const invalid = await readBody(sourcesRoute, request({
  sources: [{ id: 'bad', kind: 'listing', url: `${fixtureOrigin}/list/` }],
}))
console.log('POST invalid source:', invalid.status)
if (invalid.status !== 400) throw new Error(`an invalid source was accepted (status ${invalid.status})`)

// Removing every source must be refused too: an empty watch cannot be undone
// from the panel.
const emptied = await readBody(sourcesRoute, request({ sources: [] }))
console.log('POST empty list:', emptied.status)
if (emptied.status !== 400) throw new Error('an empty source list was accepted')

// Remove the added site again, leaving the configured three.
const reduced = await readBody(sourcesRoute, request({ sources: listed.raw }))
if (reduced.status !== 200) throw new Error(`removing a source failed: ${reduced.body}`)
const afterRemove = JSON.parse((await readBody(routes.get('exact:/paper-watch/state.json'), { method: 'GET', headers: {} })).body)
console.log('sources after removal:', afterRemove.sources.map((source) => source.id).join(', '))
if (afterRemove.sources.some((source) => source.id === 'added-feed')) throw new Error('the removed source is still listed')

// DELETE returns the plugin to its configured sources.
const resetResponse = await readBody(sourcesRoute, { method: 'DELETE', headers: {} })
const reset = JSON.parse(resetResponse.body)
console.log('DELETE sources:', resetResponse.status, '| managed', reset.managed)
if (resetResponse.status !== 200 || reset.managed !== false) throw new Error('resetting the source list failed')

console.log('\n=== 12h. the paper_sources tool drives the same paths ===')
const sourcesTool = tools.get('paper_sources')
if (sourcesTool === undefined) throw new Error('the paper_sources tool was not registered')
console.log(await call(sourcesTool, { action: 'list' }))

// Adding through the tool lands in the same managed list, with the keywords
// parsed by the shared validator.
const addedTool = await call(sourcesTool, {
  action: 'add', kind: 'feed', id: 'tool-feed', url: `${fixtureOrigin}/feed.xml`, keywords: 'fairness, robustness',
})
if (!addedTool.includes('已添加来源 tool-feed')) throw new Error(`the tool add did not report the source: ${addedTool}`)
const toolAddState = JSON.parse(await fs.readFile(statePath, 'utf8'))
if (toolAddState.sources['tool-feed'] === undefined) throw new Error('the tool add did not reach the snapshot')
const toolAddRows = JSON.parse((await readBody(routes.get('exact:/paper-watch/sources'), { method: 'GET', headers: {} })).body)
const toolFeedRow = toolAddRows.sources.find((source) => source.id === 'tool-feed')
if (toolFeedRow === undefined || JSON.stringify(toolFeedRow.keywords) !== JSON.stringify(['fairness', 'robustness'])) {
  throw new Error('the tool add did not carry the keywords into the source')
}

// A keyword-only edit keeps the baseline: the record must survive untouched.
const keyedTool = await call(sourcesTool, { action: 'update', id: 'tool-feed', keywords: 'robustness' })
if (keyedTool.includes('已重新建立基线')) throw new Error('a keyword-only edit reset the baseline')
const keyedState = JSON.parse(await fs.readFile(statePath, 'utf8'))
if (keyedState.sources['tool-feed'] === undefined || keyedState.sources['tool-feed'].baselineAt === null) {
  throw new Error('a keyword-only edit dropped the record')
}

// A content change (kind, url, pattern) re-establishes the baseline quietly
// instead of reporting the new address's catalogue as one burst of updates.
const movedTool = await call(sourcesTool, {
  action: 'update', id: 'tool-feed', kind: 'listing', url: `${fixtureOrigin}/list/`, hrefPattern: '/papers/[^/]+\\.html$',
})
if (!movedTool.includes('已重新建立基线：tool-feed')) throw new Error(`a changed kind kept the old baseline: ${movedTool}`)
// The sweep after the rebase rebuilds the record quietly: the new baseline sits
// later than the previous one, and the listing's stored paper is not an update.
const movedState = JSON.parse(await fs.readFile(statePath, 'utf8'))
const movedRecord = movedState.sources['tool-feed']
if (movedRecord === undefined || movedRecord.baselineAt === null
  || movedRecord.baselineAt <= keyedState.sources['tool-feed'].baselineAt) {
  throw new Error('the rebased source did not re-establish a later baseline')
}
if (!movedTool.includes('新论文 0 篇')) throw new Error(`the rebased sweep reported updates: ${movedTool}`)

// An unknown id answers with the current list instead of failing.
const missingTool = await call(sourcesTool, { action: 'update', id: 'no-such', title: 'x' })
if (!missingTool.includes('没有 id 为 no-such 的来源')) throw new Error('an unknown id was not reported')

// Remove through the tool, then reset to the configured sources.
const removedTool = await call(sourcesTool, { action: 'remove', id: 'tool-feed' })
if (!removedTool.includes('已移除来源 tool-feed')) throw new Error('the tool remove did not report the source')
const toolReset = await call(sourcesTool, { action: 'reset' })
if (!toolReset.includes('回到插件配置的默认来源')) throw new Error('the tool reset did not report the fallback')
const toolResetRows = JSON.parse((await readBody(routes.get('exact:/paper-watch/sources'), { method: 'GET', headers: {} })).body)
if (toolResetRows.managed !== false) throw new Error('the tool reset left a managed list behind')

console.log('\n=== 12b. a volume whose earlier read failed is caught up quietly ===')
// A container that failed last sweep and answers now is being indexed for the
// first time, not republished: its whole paper list must not arrive as one burst
// of "new" papers.
const before = JSON.parse(await fs.readFile(statePath, 'utf8'))
const indexBefore = JSON.parse(await fs.readFile(indexPath, 'utf8'))
const failedVolume = before.sources.pmlr.volumes.find((volume) => volume.count > 0)
before.sources.pmlr.lastError = `pmlr/${failedVolume.id}: HTTP 0`
// Forget that volume's papers and its validators, so this sweep reads it fresh.
const withoutVolume = indexBefore.filter((paper) => paper.volume !== failedVolume.id)
for (const url of Object.keys(before.sources.pmlr.documents)) {
  if (url.includes(`/${failedVolume.id}/`)) delete before.sources.pmlr.documents[url]
}
const eventCountBefore = before.events.length
await fs.writeFile(statePath, JSON.stringify(before), 'utf8')
await fs.writeFile(indexPath, JSON.stringify(withoutVolume), 'utf8')

const caughtUpOutput = await call(updates, { action: 'check' })
const after = JSON.parse(await fs.readFile(statePath, 'utf8'))
const indexAfter = JSON.parse(await fs.readFile(indexPath, 'utf8'))
const restored = indexAfter.filter((paper) => paper.volume === failedVolume.id).length
const newEvents = after.events.length - eventCountBefore
console.log(`volume ${failedVolume.id}: restored ${restored} paper(s), ${newEvents} new update event(s) reported`)
console.log(caughtUpOutput.split('\n')[0])
if (restored === 0) throw new Error('the failed volume was not re-indexed')
if (newEvents !== 0) throw new Error(`a caught-up volume reported ${newEvents} papers as new`)

console.log('\n=== 12c. a volume read from HTML is flagged for the abstract backfill ===')
// The fixture feed has no abstracts; a PMLR volume read from HTML must announce
// the gap so the backfill knows which volumes to retry.
const withFlag = JSON.parse(await fs.readFile(statePath, 'utf8'))
const htmlRead = withFlag.sources.pmlr.volumes.find((volume) => volume.abstractsMissing === true)
console.log('volumes flagged abstractsMissing:', withFlag.sources.pmlr.volumes.filter((v) => v.abstractsMissing === true).length)
// In this harness every volume came from citeproc, so none should be flagged.
if (htmlRead !== undefined) throw new Error('a citeproc-read volume was flagged as missing abstracts')

console.log('\n=== 12g. the plan and approve routes drive the two-phase flow ===')
// The plan routes are the two-phase archiving seam: the workspace comes from the
// client's session snapshot, the server derives the file name from the stored
// entry, saving clears a stale approval, and only a stamped entry may execute.
const workspace = path.join(root, 'workspace')
await fs.mkdir(workspace, { recursive: true })
// Re-add the analysed paper; the SSE probes above removed it.
await readBody(routes.get('exact:/paper-watch/archive/pending'), jsonRequest('POST',
  { key: analysedPaper.key, category: 'uncertainty_analysis/uncertainty_propagation' }))

const planUrl = (cwd) => `/paper-watch/archive/plan?cwd=${encodeURIComponent(cwd)}&key=${encodeURIComponent(analysedPaper.key)}`
const queueForName = JSON.parse((await readBody(routes.get('exact:/paper-watch/archive/pending'), { method: 'GET', headers: {} })).body)
const entryForName = queueForName.entries.find((entry) => entry.key === analysedPaper.key)
if (entryForName === undefined) throw new Error('the re-added entry is missing from the queue')
const expectedName = planFileNameFor(entryForName)
const emptyWorkspace = await readBody(routes.get('exact:/paper-watch/archive/plan'),
  { method: 'GET', url: planUrl(''), headers: {} })
console.log('plan GET without a workspace:', emptyWorkspace.status, '|', JSON.parse(emptyWorkspace.body).error)
if (emptyWorkspace.status !== 400) throw new Error(`a workspace-less plan read answered ${emptyWorkspace.status}`)

const beforeWrite = await readBody(routes.get('exact:/paper-watch/archive/plan'),
  { method: 'GET', url: planUrl(workspace), headers: {} })
const initialPlan = JSON.parse(beforeWrite.body)
console.log('plan GET before the agent wrote:', beforeWrite.status, '| exists', initialPlan.exists, '| file', initialPlan.fileName)
if (beforeWrite.status !== 200 || initialPlan.exists !== false) throw new Error(`a fresh plan read answered ${beforeWrite.body}`)
if (initialPlan.fileName !== expectedName) {
  throw new Error(`the derived plan file name is ${initialPlan.fileName}, expected ${expectedName}`)
}

const planText = '# 复现归档方案\n\n按论文算例复现并归档。\n'
const saveResponse = await readBody(routes.get('exact:/paper-watch/archive/plan'), jsonRequest('POST',
  { cwd: workspace, key: analysedPaper.key, content: planText }))
const saved = JSON.parse(saveResponse.body)
console.log('plan POST:', saveResponse.status, '| file', saved.fileName, '| approved', saved.approved)
if (saveResponse.status !== 200) throw new Error(`plan POST answered ${saveResponse.status}: ${saveResponse.body}`)
if (saved.fileName !== expectedName) throw new Error(`plan POST derived ${saved.fileName}, expected ${expectedName}`)
const written = await fs.readFile(path.join(workspace, 'ArchReproPlan', saved.fileName), 'utf8')
if (written !== planText) throw new Error('the saved plan text did not reach ArchReproPlan/')

const approveResponse = await readBody(routes.get('exact:/paper-watch/archive/pending/approve'), jsonRequest('POST',
  { key: analysedPaper.key, approved: true }))
const approved = JSON.parse(approveResponse.body)
console.log('approve POST:', approveResponse.status, '| stamped', approved.planApprovedAt !== null)
if (approveResponse.status !== 200 || approved.planApprovedAt === null) throw new Error(`approve answered ${approveResponse.body}`)
const stampedQueue = JSON.parse((await readBody(routes.get('exact:/paper-watch/archive/pending'), { method: 'GET', headers: {} })).body)
if (stampedQueue.entries.find((entry) => entry.key === analysedPaper.key)?.planApprovedAt === null) {
  throw new Error('the approval stamp did not reach the stored entry')
}

const editResponse = await readBody(routes.get('exact:/paper-watch/archive/plan'), jsonRequest('POST',
  { cwd: workspace, key: analysedPaper.key, content: `${planText}\n## 修订\n\n补充数据集来源。\n` }))
const edited = JSON.parse(editResponse.body)
console.log('plan re-POST:', editResponse.status, '| approved', edited.approved)
if (editResponse.status !== 200 || edited.approved !== false) throw new Error(`a plan edit answered ${editResponse.body}`)
const clearedQueue = JSON.parse((await readBody(routes.get('exact:/paper-watch/archive/pending'), { method: 'GET', headers: {} })).body)
if (clearedQueue.entries.find((entry) => entry.key === analysedPaper.key)?.planApprovedAt !== null) {
  throw new Error('a plan edit did not clear the approval stamp')
}

const readBack = JSON.parse((await readBody(routes.get('exact:/paper-watch/archive/plan'),
  { method: 'GET', url: planUrl(workspace), headers: {} })).body)
console.log('plan GET round-trip:', readBack.exists, '| bytes', (readBack.content ?? '').length)
if (readBack.exists !== true || readBack.content !== `${planText}\n## 修订\n\n补充数据集来源。\n`) {
  throw new Error('the plan read-back lost the edited text')
}

const unknownApprove = await readBody(routes.get('exact:/paper-watch/archive/pending/approve'), jsonRequest('POST',
  { key: 'no/such/key', approved: true }))
console.log('approve of an unknown key:', unknownApprove.status)
if (unknownApprove.status !== 404) throw new Error(`an unknown key was approved (status ${unknownApprove.status})`)

// Leave the queue as the archive tests above left it.
await readBody(routes.get('exact:/paper-watch/archive/pending'), jsonRequest('DELETE', { key: analysedPaper.key }))

console.log('\n=== 13. storage: index split from the snapshot ===')
const stateBytes = (await fs.stat(statePath)).size
const indexBytes = (await fs.stat(indexPath)).size
const finalState = JSON.parse(await fs.readFile(statePath, 'utf8'))
const finalIndex = JSON.parse(await fs.readFile(indexPath, 'utf8'))
console.log(`state.json ${stateBytes} B | index.json ${indexBytes} B | indexed papers ${finalIndex.length}`)
if (Object.hasOwn(finalState, 'papers')) throw new Error('the snapshot still carries the paper index inline')
console.log('source item counts:', JSON.stringify(Object.fromEntries(
  Object.entries(finalState.sources).map(([id, record]) => [id, record.itemCount]),
)))
// Every indexed paper must be distinguishable: a PMLR id is only unique within
// its volume, so the sweep qualifies it and no item may be lost to a collision.
const pmlrPapers = finalIndex.filter((paper) => paper.sourceId === 'pmlr')
const distinctPmlrTitles = new Set(pmlrPapers.map((paper) => `${paper.container}\u0000${paper.title}`))
console.log(`pmlr indexed=${pmlrPapers.length} distinct (container,title)=${distinctPmlrTitles.size}`)
if (pmlrPapers.length !== distinctPmlrTitles.size) {
  throw new Error('indexed PMLR papers collided: two papers share one key')
}
if (new Set(finalIndex.map((paper) => paper.key)).size !== finalIndex.length) throw new Error('duplicate index keys')

for (const dispose of effects) dispose?.()
fixtureServer.close()
console.log('\nlogs:\n' + logs.join('\n'))
await fs.rm(root, { recursive: true, force: true })
