/**
 * Integration test: wire the service over the real storage hub, SQLite
 * backend, and storage domain, with doubles for the tools and web-server
 * seams, then exercise the library operations, the routes, and the tool.
 *
 * The doubles mirror the real seams' contracts: `tools.register` returns a
 * disposer; the web server captures named routes, matches exact-then-longest
 * prefix, and hands each handler the raw `req`/`res` pair.
 */
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import * as StorageSqlite from '@deepseek-ai/dsh-storage-sqlite'
import PaperLibraryService from '../index.js'
import { saveUserSettings } from '../lib/store.js'

/** Fake tools seam: captures tool registrations. */
function fakeTools() {
  const registered = []
  return {
    plugin: {
      name: 'tools',
      apply(ctx) {
        ctx.provide('tools', { register(tool) { registered.push(tool); return () => {} } })
      },
    },
    registered,
  }
}

/** Fake web-server seam: named routes, exact-then-longest-prefix matching. */
function fakeWebServer() {
  const routes = new Map()
  const server = {
    // Every dispatched response object, kept alive so tests can inspect a
    // long-lived stream (SSE) after `dispatch` has returned its snapshot.
    streams: [],
    register(route) {
      if (routes.has(route.path)) throw new Error(`duplicate route ${route.path}`)
      routes.set(route.path, route)
      return () => { routes.delete(route.path) }
    },
    match(pathname) {
      const exact = routes.get(pathname)
      if (exact !== undefined) return exact
      let best
      for (const [prefix, route] of routes) {
        if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) continue
        if (best === undefined || prefix.length > best.path.length) best = route
      }
      return best
    },
    /**
     * Drive one request through the matched route.
     * @param method - HTTP method.
     * @param url - the raw request URL.
     * @param body - JSON body to stream, a raw Buffer for binary uploads,
     *   absent for none.
     * @param headers - request headers, defaults to empty.
     * @returns the captured status, headers, parsed JSON, and raw body.
     */
    async dispatch(method, url, body, headers = {}) {
      const route = server.match(new URL(url, 'http://localhost').pathname)
      if (route === undefined) return { status: 501, json: { error: 'no-route' } }
      const req = new EventEmitter()
      req.method = method
      req.url = url
      req.headers = headers
      // IncomingMessage is a Readable; the doubles only need the drain call.
      req.resume = () => {}
      const res = {
        statusCode: 0,
        headers: null,
        body: '',
        bytes: Buffer.alloc(0),
        writeHead(status, headers) { this.statusCode = status; this.headers = headers },
        end(text) {
          if (typeof text === 'string') this.body += text
          else if (Buffer.isBuffer(text)) this.bytes = Buffer.concat([this.bytes, text])
        },
        write(text) { if (typeof text === 'string') this.body += text },
      }
      server.streams.push(res)
      const handled = route.handler(req, res)
      if (body !== undefined) {
        req.emit('data', Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body)))
      }
      req.emit('end')
      await handled
      let json
      try { json = JSON.parse(res.body) } catch { json = undefined }
      return { status: res.statusCode, headers: res.headers, json, raw: res.body, bytes: res.bytes }
    },
  }
  return { plugin: { name: 'webServer', apply(ctx) { ctx.provide('webServer', server) } }, server }
}

/** Compose the service over the real storage stack with the fake seams. */
async function setup() {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-paper-mgmt-svc-'))
  process.env.DSH_HOME = root
  const tools = fakeTools()
  const web = fakeWebServer()
  const ctx = new Context()
  try {
    await ctx.plugin(Storage)
    await ctx.plugin(StorageSqlite, { path: path.join(root, 'library.db') })
    await ctx.plugin(StorageDomain, { backend: 'sqlite' })
    await ctx.plugin(tools.plugin)
    await ctx.plugin(web.plugin)
    await ctx.plugin(PaperLibraryService, {})
  } catch (error) {
    await ctx.fiber.dispose()
    delete process.env.DSH_HOME
    await rm(root, { recursive: true, force: true })
    throw error
  }
  return {
    root, ctx, tools: tools.registered, web: web.server,
    service: ctx.paperLibrary,
    async dispose() {
      await ctx.fiber.dispose()
      delete process.env.DSH_HOME
      await rm(root, { recursive: true, force: true })
    },
  }
}

const h = await setup()
try {
  // The tool and every route registered on activation.
  const tool = h.tools.find((entry) => entry.name === 'paper_library')
  assert.ok(tool !== undefined, 'paper_library tool registered')
  assert.equal(tool.parameters.required[0], 'action')
  assert.ok(h.web.match('/paper-management/state') !== undefined, 'state route')
  assert.ok(h.web.match('/paper-management/events') !== undefined, 'events route')
  assert.ok(h.web.match('/paper-management/paper/pm_a_b') !== undefined, 'paper prefix route')

  // Initial state: an empty library over the default PDF root.
  const state0 = await h.service.state()
  assert.equal(state0.paperCount, 0)
  assert.equal(state0.pdfRootSource, 'default')
  assert.equal(state0.pdfRoot, path.join(h.root, 'plugin-data', 'dsh-paper-management', 'pdfs'))

  // Add: inserted, deduplicated by normalized title, then by sourceRef.
  const a1 = await h.service.addPaper({
    title: 'Robust Estimation', direction: '不确定性量化', algorithmName: 'MCMC',
    source: 'monitor', sourceRef: 'watch:item-1', link: 'https://a',
  })
  assert.equal(a1.status, 'added')
  const dupTitle = await h.service.addPaper({ title: 'robust, estimation!' })
  assert.equal(dupTitle.status, 'duplicated')
  assert.equal(dupTitle.field, 'title')
  assert.equal(dupTitle.existing.id, a1.paper.id)
  const dupRef = await h.service.addPaper({ title: 'Different Title', sourceRef: 'watch:item-1' })
  assert.equal(dupRef.status, 'duplicated')
  assert.equal(dupRef.field, 'sourceRef')
  const forced = await h.service.addPaper({ title: 'robust estimation' }, { force: true })
  assert.equal(forced.status, 'added')
  assert.equal((await h.service.addPaper({})).error, 'title-required')

  // A-track dictionary entries grew from the paper fields.
  const dicts = h.service.listDicts('')
  assert.ok(dicts.some((e) => e.kind === 'direction' && e.name === '不确定性量化'))
  assert.ok(dicts.some((e) => e.kind === 'algorithm' && e.name === 'MCMC'))

  // List: totals, newest-change order, word search, filters, paging.
  const all = h.service.listPapers({})
  assert.equal(all.total, 2)
  assert.equal(all.papers[0].id, forced.paper.id)
  assert.equal(h.service.listPapers({ query: 'robust' }).total, 2)
  assert.equal(h.service.listPapers({ query: 'nothing matches this' }).total, 0)
  assert.equal(h.service.listPapers({ direction: '不确定性量化' }).total, 1)
  assert.equal(h.service.listPapers({ source: 'manual' }).total, 1)
  const page = h.service.listPapers({ limit: 1, offset: 1 })
  assert.equal(page.papers.length, 1)
  assert.equal(page.total, 2)

  // Update: merges fields, reports collisions, never takes sourceRef.
  // A separate paper carries the update: a1 and forced share a normalized
  // title (that is what the force pass covered), so they collide with each
  // other by design.
  const third = await h.service.addPaper({ title: 'Third Distinct Paper', source: 'search', sourceRef: 'search:third' })
  assert.equal(third.status, 'added')
  assert.equal((await h.service.updatePaper('pm_none_none', { title: 'X' })).status, 'not-found')
  const updated = await h.service.updatePaper(third.paper.id, { notes: 'hello', taxonomyRef: 'uq/method' })
  assert.equal(updated.status, 'updated')
  assert.equal(updated.paper.notes, 'hello')
  assert.equal(updated.paper.taxonomyRef, 'uq/method')
  assert.equal(updated.paper.link, '')
  assert.equal((await h.service.updatePaper(a1.paper.id, { title: forced.paper.title })).status, 'duplicated')
  const refPatch = await h.service.updatePaper(third.paper.id, { sourceRef: 'hacked' })
  assert.equal(refPatch.status, 'updated')
  assert.equal(refPatch.paper.sourceRef, 'search:third')
  const noted = await h.service.setPaperNote(third.paper.id, 'new note')
  assert.equal(noted.paper.notes, 'new note')

  // Dictionaries: explicit adds dedupe and validate; removes are exact.
  assert.equal((await h.service.addDict('direction', '数据同化')).status, 'added')
  assert.equal((await h.service.addDict('direction', '数据同化')).status, 'duplicated')
  assert.notEqual((await h.service.addDict('kind', 'x')).error, undefined)
  assert.equal(await h.service.removeDict('direction', '数据同化'), true)
  assert.equal(await h.service.removeDict('direction', '数据同化'), false)

  // Remove: true once, then false.
  assert.equal(await h.service.removePaper(forced.paper.id), true)
  assert.equal(await h.service.removePaper(forced.paper.id), false)

  // PDF-root settings: user override, then reset, then input validation.
  const saved = await h.service.setPdfRoot('  E:/Lib2  ')
  assert.equal(saved.pdfRootSource, 'user')
  assert.equal(path.resolve(saved.pdfRoot), path.resolve('E:/Lib2'))
  assert.equal((await h.service.resetPdfRoot()).pdfRootSource, 'default')
  assert.notEqual((await h.service.setPdfRoot('')).error, undefined)

  // The shared taxonomy passes through unchanged.
  const taxonomy = h.service.taxonomy()
  assert.equal(taxonomy.directions.length, 5)
  assert.equal(taxonomy.categories.length, 29)

  // The tool: every action reports usable Chinese Markdown.
  assert.match(await tool.execute({ action: 'list' }), /文献库共/)
  assert.match(await tool.execute({ action: 'add', title: 'Tool Added', keywords: ['k1'] }), /已添加/)
  assert.match(await tool.execute({ action: 'add', title: 'Tool Added' }), /重复/)
  assert.match(await tool.execute({ action: 'add', title: 'Tool Added', force: true }), /已添加/)
  assert.match(await tool.execute({ action: 'get', id: 'pm_none_none' }), /没有找到/)
  assert.match(await tool.execute({ action: 'search', query: 'robust' }), /匹配/)
  assert.match(await tool.execute({ action: 'search', query: '' }), /请提供/)
  assert.match(await tool.execute({ action: 'remove', id: 'pm_none_none' }), /没有找到/)
  assert.match(await tool.execute({ action: 'taxonomy' }), /不确定性分析/)
  assert.match(await tool.execute({ action: 'wat' }), /未知 action/)

  // Routes: state, list, add (added / duplicated / 400), one paper CRUD.
  const routeState = await h.web.dispatch('GET', '/paper-management/state')
  assert.equal(routeState.status, 200)
  assert.ok(routeState.json.paperCount > 0)
  const routeList = await h.web.dispatch('GET', '/paper-management/papers?q=robust&limit=10')
  assert.equal(routeList.status, 200)
  assert.ok(Array.isArray(routeList.json.papers))
  const routeAdd = await h.web.dispatch('POST', '/paper-management/papers', { title: 'From Route', direction: '数据同化' })
  assert.equal(routeAdd.status, 200)
  assert.equal(routeAdd.json.status, 'added')
  const routeDup = await h.web.dispatch('POST', '/paper-management/papers', { title: 'From Route' })
  assert.equal(routeDup.status, 200)
  assert.equal(routeDup.json.status, 'duplicated')
  assert.equal((await h.web.dispatch('POST', '/paper-management/papers', {})).status, 400)
  const routeId = routeAdd.json.paper.id
  assert.equal((await h.web.dispatch('GET', `/paper-management/paper/${routeId}`)).json.paper.title, 'From Route')
  assert.equal((await h.web.dispatch('GET', '/paper-management/paper/pm_none_none')).status, 404)
  assert.equal((await h.web.dispatch('PUT', `/paper-management/paper/${routeId}`, { notes: 'r' })).status, 200)
  assert.equal((await h.web.dispatch('DELETE', `/paper-management/paper/${routeId}`)).json.status, 'removed')
  assert.equal((await h.web.dispatch('DELETE', `/paper-management/paper/${routeId}`)).json.status, 'not-found')

  // Dictionary routes, including a percent-encoded Chinese name.
  assert.equal((await h.web.dispatch('POST', '/paper-management/dicts', { kind: 'algorithm', name: '子空间方法' })).json.status, 'added')
  const dictList = await h.web.dispatch('GET', '/paper-management/dicts?kind=algorithm')
  assert.ok(dictList.json.entries.some((e) => e.name === '子空间方法'))
  const encoded = encodeURIComponent('子空间方法')
  assert.equal((await h.web.dispatch('DELETE', `/paper-management/dicts/algorithm/${encoded}`)).json.status, 'removed')
  assert.equal((await h.web.dispatch('DELETE', '/paper-management/dicts/algorithm/none')).json.status, 'not-found')

  // PDF lifecycle: uploads stream into the root in effect, reads serve the
  // exact bytes back, and every failure has a specific reason.
  const pdfPaper = await h.service.addPaper({ title: 'With PDF', sourceRef: 'pdf-1' })
  assert.equal(pdfPaper.status, 'added')
  assert.equal((await h.web.dispatch('GET', `/paper-management/pdf/${pdfPaper.paper.id}`)).json.error, 'paper-has-no-pdf')
  assert.equal((await h.web.dispatch('GET', '/paper-management/pdf/pm_none_none')).json.error, 'paper-not-found')
  assert.equal((await h.web.dispatch('POST', '/paper-management/pdf', Buffer.alloc(1), { 'content-type': 'application/pdf' })).json.error, 'paper-id-missing')
  const wrongType = await h.web.dispatch('POST', `/paper-management/pdf?paper=${pdfPaper.paper.id}`, Buffer.alloc(1), { 'content-type': 'text/plain' })
  assert.equal(wrongType.status, 415)
  h.service.pdfMaxBytes = 16
  const oversize = await h.web.dispatch('POST', `/paper-management/pdf?paper=${pdfPaper.paper.id}`, Buffer.alloc(17, 7), { 'content-type': 'application/pdf' })
  assert.equal(oversize.status, 413)
  h.service.pdfMaxBytes = 64 * 1024 * 1024
  const pdfBytes = Buffer.from('%PDF-1.4 test bytes')
  const upload = await h.web.dispatch('POST', `/paper-management/pdf?paper=${pdfPaper.paper.id}`, pdfBytes, { 'content-type': 'application/pdf' })
  assert.equal(upload.status, 200)
  assert.equal(upload.json.status, 'saved')
  assert.equal(upload.json.paper.pdfPath, `${pdfPaper.paper.id}.pdf`)
  const open = await h.web.dispatch('GET', `/paper-management/pdf/${pdfPaper.paper.id}`)
  assert.equal(open.status, 200)
  assert.equal(open.headers['content-type'], 'application/pdf')
  assert.ok(open.bytes.equals(pdfBytes), 'read-back bytes match the upload')
  const defaultRoot = path.join(h.root, 'plugin-data', 'dsh-paper-management', 'pdfs')
  const pdfName = `${pdfPaper.paper.id}.pdf`

  // Root migration: with no recorded previous root there is nothing to copy
  // from; after a root change the referenced files copy over additively.
  // (The service-level settings exercise above left a previous root, so the
  // empty case is built here explicitly.)
  await saveUserSettings({})
  assert.equal((await h.service.migratePdfs({})).error, 'no-previous-root')
  const nextRoot = path.join(h.root, 'pdfs-2')
  await h.service.setPdfRoot(nextRoot)
  const report = await h.service.migratePdfs({})
  assert.equal(report.from, defaultRoot)
  assert.equal(report.to, path.resolve(nextRoot))
  assert.deepEqual(report.moved, [pdfName])
  const openMigrated = await h.web.dispatch('GET', `/paper-management/pdf/${pdfPaper.paper.id}`)
  assert.ok(openMigrated.bytes.equals(pdfBytes), 'migrated file serves from the new root')
  assert.ok(existsSync(path.join(defaultRoot, pdfName)), 'the old file stays put')
  const rerun = await h.service.migratePdfs({})
  assert.deepEqual(rerun.moved, [])
  assert.deepEqual(rerun.skipped, [pdfName])

  // Missing files are reported, never guessed: a path with no file behind
  // it lands in the migration report, and an open then 404s with a reason.
  await h.service.updatePaper(pdfPaper.paper.id, { pdfPath: 'ghost.pdf' })
  const ghost = await h.service.migratePdfs({})
  assert.deepEqual(ghost.moved, [])
  assert.deepEqual(ghost.missing, ['ghost.pdf'])
  await h.service.updatePaper(pdfPaper.paper.id, { pdfPath: pdfName })
  await rm(path.join(path.resolve(nextRoot), pdfName))
  assert.equal((await h.web.dispatch('GET', `/paper-management/pdf/${pdfPaper.paper.id}`)).json.error, 'pdf-file-missing')

  // Settings and taxonomy routes.
  assert.equal((await h.web.dispatch('POST', '/paper-management/settings', { pdfRoot: 'F:/X' })).json.pdfRootSource, 'user')
  assert.equal((await h.web.dispatch('DELETE', '/paper-management/settings')).json.pdfRootSource, 'default')
  assert.equal((await h.web.dispatch('GET', '/paper-management/taxonomy')).json.categories.length, 29)

  // Method guard.
  assert.equal((await h.web.dispatch('PATCH', '/paper-management/state')).status, 405)

  // The event stream: registration frame, then a pushed broadcast.
  const stream = await h.web.dispatch('GET', '/paper-management/events')
  assert.equal(stream.status, 200)
  assert.match(stream.raw, /retry:/)
  h.service.broadcast({ kind: 'papers' })
  assert.match(h.web.streams.at(-1).body, /"kind":"papers"/)

  console.log('service.test: ok')
} finally {
  await h.dispose()
}
