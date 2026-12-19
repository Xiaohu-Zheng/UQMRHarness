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
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import https from 'node:https'
import { Readable } from 'node:stream'
import { downloadPdf, pdfCandidates, webUrl } from '../src/pdf.js'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import * as StorageSqlite from '@deepseek-ai/dsh-storage-sqlite'
import PaperLibraryService from '../index.js'
import { CATEGORY_MAX_DEPTH, categoryKey, dictKey } from '../src/spec.js'
import { saveUserSettings } from '../src/store.js'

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
async function setup(existingRoot) {
  const root = existingRoot ?? await mkdtemp(path.join(tmpdir(), 'dsh-paper-mgmt-svc-'))
  process.env.UQMR_HOME = root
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
    delete process.env.UQMR_HOME
    await rm(root, { recursive: true, force: true })
    throw error
  }
  return {
    root, ctx, tools: tools.registered, web: web.server,
    service: ctx.paperLibrary,
    async dispose() {
      await ctx.fiber.dispose()
      delete process.env.UQMR_HOME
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
  assert.equal(state0.pdfRoot, path.join(h.root, 'plugin-data', 'uqmr-paper-management', 'pdfs'))

  // Add: inserted, deduplicated by normalized title, then by sourceRef.
  const a1 = await h.service.addPaper({
    title: 'Robust Estimation', direction: '不确定性量化',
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

  // A-track dictionary entry grew from the paper field.
  const dicts = h.service.listDicts('')
  assert.ok(dicts.some((e) => e.kind === 'direction' && e.name === '不确定性量化'))
  assert.ok(dicts.every((e) => e.kind === 'direction'))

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

  // Dictionary routes, including a percent-encoded Chinese name. The
  // retired kind is rejected.
  assert.equal((await h.web.dispatch('POST', '/paper-management/dicts', { kind: 'algorithm', name: '子空间方法' })).json.error,
    'kind must be direction')
  assert.equal((await h.web.dispatch('POST', '/paper-management/dicts', { kind: 'direction', name: '子空间方法' })).json.status, 'added')
  const dictList = await h.web.dispatch('GET', '/paper-management/dicts?kind=direction')
  assert.ok(dictList.json.entries.some((e) => e.name === '子空间方法'))
  const encoded = encodeURIComponent('子空间方法')
  assert.equal((await h.web.dispatch('DELETE', `/paper-management/dicts/direction/${encoded}`)).json.status, 'removed')
  assert.equal((await h.web.dispatch('DELETE', '/paper-management/dicts/direction/none')).json.status, 'not-found')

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
  const defaultRoot = path.join(h.root, 'plugin-data', 'uqmr-paper-management', 'pdfs')
  const pdfName = `${pdfPaper.paper.id}.pdf`
  const sent = []
  const session = {
    header: { executionWorld: 'ssh:test', cwd: '/work' },
    executionContext: () => ({
      fs: { sandboxMode: 'workspace-write' }, executionLifetime: new AbortController().signal,
      uploads: {
        destination: name => name === 'UQMRHernessTest' ? '/work/' + name : undefined,
        send: async ({ source }) => { sent.push(...source); return 'saved' },
      },
    }),
  }
  const exec = { agent: { session }, signal: new AbortController().signal, callId: 'test' }
  const getPdf = { action: 'get', id: pdfPaper.paper.id }
  assert.ok((await tool.execute(getPdf)).includes(defaultRoot))
  const remoteDetail = await tool.execute(getPdf, exec)
  assert.ok(!remoteDetail.includes(defaultRoot))
  assert.match(remoteDetail, /export_pdf/)
  assert.match(await tool.execute({ action: 'list' }, exec), /all=true/)
  const transfer = { action: 'export_pdf', directory: 'UQMRHernessTest', all: true }
  assert.match(await tool.execute(transfer), /SSH/)
  assert.match(await tool.execute({ ...transfer, id: getPdf.id }, exec), /指定单篇/)
  assert.match(await tool.execute(transfer, exec), /未获上传授权/)
  for (const directory of ['../outside', '/work2', 'C:\\papers', '/work/a/../b', 'bad\nname']) {
    assert.match(await tool.execute({ ...transfer, directory }, exec), /当前远程工作区内/)
  }

  const requests = []
  await h.ctx.plugin({ name: 'approval', apply(ctx) {
    ctx.provide('approval', { request: async input => {
      requests.push(input)
      return 'allowed-once'
    } })
  } })
  const result = await tool.execute({ ...getPdf, action: 'export_pdf', directory: 'UQMRHernessTest' }, exec)
  assert.match(result, /已上传 1/)
  assert.ok(!result.includes(defaultRoot))
  assert.equal(requests.length, 1)
  assert.equal(requests[0].callId, exec.callId)
  assert.ok(requests[0].reason.includes('/work/UQMRHernessTest'))
  assert.deepEqual(Buffer.concat(sent), pdfBytes)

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

  // A missing current copy falls back to the previous root without another download.
  const action = data => h.web.dispatch('POST', '/paper-management/actions', data)
  const previous = await action({ action: 'pdf', id: pdfPaper.paper.id })
  assert.equal(previous.json.local, path.join(defaultRoot, pdfName))
  assert.ok((await h.web.dispatch('GET', '/paper-management/pdf/' + pdfPaper.paper.id + '?resolved=1')).bytes.equals(pdfBytes))

  // Exercise the downloader, real file store, tool and routes without depending on a publisher.
  for (const url of ['http://127.1', 'http://[::1]', 'http://169.254.169.254/', 'file:///test', 'https://a:b@host/']) {
    assert.equal(webUrl(url), '')
  }
  assert.deepEqual(pdfCandidates({ link: 'https://proceedings.mlr.press/v306/qiao26a.html' }),
    ['https://raw.githubusercontent.com/mlresearch/v306/main/assets/qiao26a/qiao26a.pdf',
      'https://cdn.jsdelivr.net/gh/mlresearch/v306@main/assets/qiao26a/qiao26a.pdf',
      'https://gcore.jsdelivr.net/gh/mlresearch/v306@main/assets/qiao26a/qiao26a.pdf',
      'https://proceedings.mlr.press/v306/qiao26a/qiao26a.pdf'])
  const get = https.get
  const calls = []
  const valid = Buffer.from('%PDF-1.7\nTest\n%%EOF\n')
  let response = valid
  const url = 'https://example.org/paper.pdf'
  const input = { title: 'From Watch', source: 'monitor', sourceRef: 'watch:sample', link: 'https://example.org/paper' }
  const options = { cachePdf: true, pdfUrl: url, planFile: 'Shared plan.md' }
  https.get = (target, opts, respond) => {
    calls.push(target)
    assert.equal(opts.agent, false)
    const stream = Readable.from([response])
    stream.statusCode = response.length ? 200 : 302
    stream.headers = response.length ? {} : { location: 'https://127.0.0.1/private' }
    respond(stream)
    return Object.assign(new EventEmitter(), { setTimeout() {} })
  }
  try {
    const saved = await h.service.addPaper(input, options)
    const id = saved.paper.id
    assert.equal(saved.pdfStatus, 'saved')
    const local = path.join(nextRoot, id + '.pdf')
    assert.ok(existsSync(local))
    assert.ok((await tool.execute({ action: 'get', id })).includes(local))
    assert.equal((await action({ action: 'source', sourceRef: input.sourceRef })).json.local, local)
    assert.equal((await action({ action: 'pdf', id })).json.local, local)
    assert.equal((await h.service.addPaper(input, options)).status, 'duplicated')
    const preview = await h.service.previewPdf({ key: 'sample', url: input.link, pdf: url })
    assert.deepEqual(preview.bytes, valid)
    assert.deepEqual(calls, [url])
    const forced = await h.service.addPaper(input, { ...options, force: true })
    assert.equal(forced.pdfStatus, 'saved')
    assert.notEqual(saved.paper.pdfPath, forced.paper.pdfPath)
    await rm(local)
    response = Buffer.from('<html>Not a PDF</html>')
    const missing = await action({ action: 'pdf', id })
    assert.equal(missing.json.local, null)
    assert.equal(missing.json.pdfError, 'invalid')
    assert.equal(missing.json.remote, url)
    assert.equal(missing.json.link, input.link)
    assert.equal(existsSync(local), false)
    response = Buffer.alloc(0)
    const failed = await h.service.addPaper({ title: 'Bad redirect' }, options)
    assert.equal(failed.status, 'added')
    assert.equal(failed.pdfStatus, 'unavailable')
    assert.equal(failed.pdfError, 'network')
    assert.equal((await h.service.addPaper({ title: 'No URL' }, { cachePdf: true })).pdfError, 'noSource')
    assert.equal(failed.paper.pdfPath, '')
    assert.ok(calls.every(target => target === url))
    response = valid
    assert.equal((await action({ action: 'pdf', id })).json.local, local)
    const planRequest = { action: 'plan', id, cwd: h.root }
    const empty = await action(planRequest)
    assert.equal(empty.json.file, 'ArchReproPlan/Shared plan.md')
    assert.equal(empty.json.approved, false)
    const plan = path.join(h.root, empty.json.file)
    await mkdir(path.dirname(plan), { recursive: true })
    await writeFile(plan, 'Review me')
    const review = await action(planRequest)
    assert.equal(review.json.content, 'Review me')
    const approve = { ...planRequest, action: 'approve', revision: review.json.revision }
    assert.equal((await action(approve)).json.approved, true)
    assert.equal((await action(planRequest)).json.approved, true)
    const edit = { ...approve, action: 'savePlan', content: '# Updated' }
    assert.equal((await action({ ...edit, content: '  ' })).status, 400)
    assert.equal((await action({ ...edit, cwd: path.dirname(h.root) })).status, 409)
    assert.equal((await action({ ...edit, content: 'x'.repeat(1024 * 1024) })).status, 413)
    const edited = await action(edit)
    assert.equal(edited.status, 200)
    assert.equal(edited.json.approved, false)
    assert.notEqual(edited.json.revision, review.json.revision)
    assert.equal((await action(planRequest)).json.content, edit.content)
    assert.equal((await action(edit)).status, 409)
    assert.equal((await action(approve)).status, 409)
    await writeFile(plan, 'Review me')
    assert.equal((await action(planRequest)).json.approved, false)
    await writeFile(plan, 'Edited')
    assert.equal((await action(approve)).status, 409)
    assert.equal((await action(planRequest)).json.approved, false)

    // A filesystem failure must leave the record usable and must not be
    // reported as a missing URL or trigger a navigation to the failed source.
    const blockedRoot = path.join(h.root, 'not-a-directory')
    await writeFile(blockedRoot, 'file')
    await h.service.setPdfRoot(blockedRoot)
    const unwritable = await h.service.addPaper({ title: 'Cannot write' }, options)
    assert.equal(unwritable.status, 'added')
    assert.equal(unwritable.pdfError, 'storage')
    assert.equal(unwritable.paper.pdfPath, '')
    await h.service.setPdfRoot(nextRoot)
    assert.ok((await action({ action: 'pdf', id: unwritable.paper.id })).json.local)

    // Watch saves, manual downloads and read-only previews share retry and
    // mirror selection. Permanent errors stop without repeated requests.
    let outcomes = []
    const attempts = []
    https.get = (target, opts, respond) => {
      attempts.push(target)
      const request = Object.assign(new EventEmitter(), { setTimeout() {} })
      const status = outcomes.shift()
      if (!status) {
        queueMicrotask(() => request.emit('error', new Error('connection reset')))
        return request
      }
      const stream = Readable.from([valid])
      stream.statusCode = status
      stream.headers = {}
      respond(stream)
      return request
    }
    const contactRoute = '/paper-management/unpaywall'
    const email = 'fixture@example.invalid'
    assert.equal((await h.web.dispatch('POST', contactRoute, { email: 'bad' })).status, 400)
    assert.deepEqual((await h.web.dispatch('POST', contactRoute, { email })).json, { enabled: true })
    assert.deepEqual((await h.web.dispatch('GET', contactRoute)).json, { enabled: true })
    const originalFetch = globalThis.fetch
    const copy = 'https://example.org/open.pdf'
    let lookups = 0
    try {
      globalThis.fetch = async endpoint => {
        lookups++
        const request = new URL(endpoint)
        assert.equal(request.host, 'api.unpaywall.org')
        assert.equal(request.searchParams.get('email'), email)
        return Response.json({ is_oa: true, doi: '10.1234/study', best_oa_location: { url_for_pdf: copy },
          oa_locations: [{ url_for_pdf: 'https://127.0.0.1/test.pdf' }, { url_for_pdf: copy }] })
      }
      outcomes = [404, 200]
      const doc = { link: 'https://doi.org/10.1234/STUDY', pdfUrl: url }
      assert.deepEqual((await h.service.fetchRemotePdf(doc)).bytes, valid)
      assert.deepEqual(attempts.splice(0), [url, copy])
      assert.equal(lookups, 1)
      assert.deepEqual((await h.web.dispatch('DELETE', contactRoute)).json, { enabled: false })
      assert.equal((await h.service.fetchRemotePdf({ link: doc.link })).pdfError, 'noSource')
      assert.equal(lookups, 1)
      const upload = '/paper-management/pdf?automatic=1&paper=' + a1.paper.id
      assert.equal((await h.web.dispatch('POST', upload, Buffer.from('<html>Login</html>'), { 'content-type': 'application/pdf' })).status, 400)
    } finally {
      globalThis.fetch = originalFetch
    }
    outcomes = [null, 503, 200]
    const recovered = await h.service.addPaper({ title: 'Retry watch' }, options)
    assert.equal(recovered.pdfStatus, 'saved')
    assert.deepEqual(attempts.splice(0), [url, url, url])
    await rm(path.join(nextRoot, recovered.paper.pdfPath))
    outcomes = [502, 200]
    const retry = await action({ action: 'pdf', id: recovered.paper.id })
    assert.equal(retry.json.local, path.join(nextRoot, recovered.paper.pdfPath))
    assert.deepEqual(attempts.splice(0), [url, url])
    outcomes = [404]
    assert.equal((await h.service.fetchRemotePdf({ pdfUrl: url })).pdfError, 'network')
    assert.deepEqual(attempts.splice(0), [url])
    outcomes = [503, 503, 503]
    assert.equal((await h.service.fetchRemotePdf({ pdfUrl: url })).pdfError, 'network')
    assert.deepEqual(attempts.splice(0), [url, url, url])
    const before = h.service.paperDocs().length
    const remote = 'https://raw.githubusercontent.com/mlresearch/v335/main/assets/sample/sample.pdf'
    outcomes = [503, 200]
    const unsaved = await h.service.previewPdf({ key: 'new-paper', pdf: remote })
    assert.deepEqual(unsaved.bytes, valid)
    assert.deepEqual(attempts, [remote, 'https://cdn.jsdelivr.net/gh/mlresearch/v335@main/assets/sample/sample.pdf'])
    assert.equal(h.service.paperDocs().length, before)

    // Raw GitHub serves PDFs as octet streams. A reset in one range
    // should retry only that range. Never join bytes from two revisions.
    const buffer = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(820000), Buffer.from('%%EOF')])
    const raw = 'https://raw.githubusercontent.com/mlresearch/v335/main/assets/wang26c/wang26c.pdf'
    const ranges = []
    let changed = false
    let whole = 0
    https.get = (target, opts, respond) => {
      assert.equal(target, raw)
      const range = opts.headers.range
      const request = Object.assign(new EventEmitter(), { setTimeout() {} })
      if (!range) {
        whole++
        const stream = Readable.from([buffer])
        stream.statusCode = 200
        stream.headers = {}
        respond(stream)
        return request
      }
      const [, start, end] = /bytes=(\d+)-(\d+)/.exec(range).map(Number)
      const last = Math.min(end, buffer.length - 1)
      ranges.push(start)
      if (start === 262144 && ranges.length === 2) {
        queueMicrotask(() => request.emit('error', new Error('reset')))
        return request
      }
      if (start) assert.equal(opts.headers['if-range'], '"original"')
      const stream = Readable.from([buffer.subarray(start, last + 1)])
      stream.statusCode = 206
      stream.headers = {
        'content-range': 'bytes ' + start + '-' + last + '/' + buffer.length,
        etag: changed && start ? '"replacement"' : '"original"',
      }
      respond(stream)
      return request
    }
    const fetchAsset = () => downloadPdf(raw, buffer.length, AbortSignal.timeout(2000))
    assert.deepEqual(await fetchAsset(), buffer)
    assert.deepEqual(ranges.sort((a, b) => a - b), [0, 262144, 262144, 524288, 786432])
    assert.equal(whole, 0)
    changed = true
    assert.deepEqual(await fetchAsset(), buffer)
    assert.equal(whole, 1)
    await assert.rejects(downloadPdf(raw, buffer.length - 1, AbortSignal.timeout(2000)), /pdf-too-large/)
  } finally {
    https.get = get
  }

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

  // ── Category trees ──
  // A fresh database seeds the UQMR skeleton once: five direction roots,
  // the 29 sub-categories under them, nothing on the mine tree.
  const treeRoot = await mkdtemp(path.join(tmpdir(), 'dsh-paper-mgmt-tree-'))
  process.env.UQMR_HOME = treeRoot
  const ht1 = await setup(treeRoot)
  try {
    const t = ht1.service
    const seeded = t.tree('uqmr')
    assert.equal(seeded.nodes.length, 34)
    assert.equal(seeded.nodes.filter((node) => node.parentId === '').length, 5)
    assert.equal(seeded.uncategorized, 0)
    assert.equal(t.tree('mine').nodes.length, 0)
    assert.notEqual(t.tree('other').error, undefined)
    const seededLeaf = seeded.nodes.find((node) => node.sourcePath === 'data_tools/data_analysis')
    const seededRoot = seeded.nodes.find((node) => node.sourcePath === 'data_tools')

    // addPaper derives the initial attachments: the B-track path names a
    // seeded node; the direction matches a same-named mine-tree node.
    // Unknown explicit ids are dropped; unmatched fields attach nothing.
    const b1 = await t.addPaper({ title: 'Seed Match', taxonomyRef: 'data_tools/data_analysis' })
    assert.deepEqual(b1.paper.categoryIds, [seededLeaf.id])
    const dirNode = await t.createCategory({ tree: 'mine', name: '不确定性量化' })
    assert.equal(dirNode.status, 'created')
    const algNode = await t.createCategory({ tree: 'mine', parentId: dirNode.category.id, name: 'MCMC' })
    const b3 = await t.addPaper({ title: 'Direction Only', direction: '不确定性量化' })
    assert.deepEqual(b3.paper.categoryIds, [dirNode.category.id])
    const b4 = await t.addPaper({ title: 'Unmatched', direction: '无此方向' })
    assert.deepEqual(b4.paper.categoryIds, [])
    const b5 = await t.addPaper({ title: 'Explicit', categoryIds: [dirNode.category.id, 'cat_unknown'] })
    assert.deepEqual(b5.paper.categoryIds, [dirNode.category.id])

    // Tree views: direct-attachment counts and the uncategorized fallback.
    const mineView = t.tree('mine')
    assert.equal(mineView.nodes.length, 2)
    assert.equal(mineView.counts[dirNode.category.id], 2)
    assert.equal(mineView.uncategorized, 2)
    assert.equal(mineView.mounted, 2)
    assert.equal(t.tree('uqmr').uncategorized, 3)
    assert.equal(t.tree('uqmr').mounted, 1)

    // Paper filters: a node id aggregates its subtree; uncategorized names
    // a tree; an unknown node answers an empty page.
    const underDir = t.listPapers({ category: dirNode.category.id })
    assert.equal(underDir.total, 2)
    assert.deepEqual(underDir.papers.map((paper) => paper.title).sort(),
      ['Direction Only', 'Explicit'])
    assert.equal(t.listPapers({ category: algNode.category.id }).total, 0)
    assert.equal(t.listPapers({ uncategorized: 'mine' }).total, 2)
    assert.equal(t.listPapers({ uncategorized: 'uqmr' }).total, 3)
    assert.equal(t.listPapers({ category: 'cat_none' }).total, 0)
    // A bare tree name lists everything attached anywhere in that tree.
    const inMine = t.listPapers({ tree: 'mine' })
    assert.equal(inMine.total, 2)
    assert.deepEqual(inMine.papers.map((paper) => paper.title).sort(),
      ['Direction Only', 'Explicit'])
    assert.equal(t.listPapers({ tree: 'uqmr' }).total, 1)
    assert.equal(t.listPapers({ tree: 'other' }).total, 0)

    // Node CRUD validation: existence, name, sibling uniqueness, cycle,
    // cross-tree parents, and the depth cap.
    assert.equal((await t.createCategory({ tree: 'other', name: 'X' })).error,
      'tree must be one of mine|uqmr')
    assert.equal((await t.createCategory({ tree: 'mine', name: '  ' })).error, 'name-required')
    assert.equal((await t.renameCategory('cat_none', 'X')).error, 'not-found')
    assert.equal((await t.renameCategory(dirNode.category.id, '')).error, 'name-required')
    const group = await t.createCategory({ tree: 'mine', name: '组' })
    const twin = await t.createCategory({ tree: 'mine', parentId: group.category.id, name: 'MCMC' })
    // Sibling names stay unique; same-name nodes at different levels are fine.
    assert.equal((await t.renameCategory(dirNode.category.id, '组')).error, 'duplicate-name')
    assert.equal((await t.renameCategory(dirNode.category.id, '不确定性量化二')).status, 'renamed')
    assert.equal((await t.moveCategory(algNode.category.id, group.category.id)).error, 'duplicate-name')
    assert.equal((await t.moveCategory(dirNode.category.id, algNode.category.id)).error, 'category-cycle')
    assert.equal((await t.moveCategory(dirNode.category.id, dirNode.category.id)).error, 'category-cycle')
    assert.equal((await t.moveCategory(dirNode.category.id, seededRoot.id)).error, 'parent-tree-mismatch')
    assert.equal((await t.createCategory({ tree: 'mine', parentId: seededRoot.id, name: 'X' })).error,
      'parent-tree-mismatch')
    assert.equal((await t.moveCategory(dirNode.category.id, 'cat_none')).error, 'parent-not-found')
    let deepId = dirNode.category.id
    for (let depth = 2; depth <= CATEGORY_MAX_DEPTH; depth += 1) {
      deepId = (await t.createCategory({ tree: 'mine', parentId: deepId, name: `层${depth}` })).category.id
    }
    assert.equal((await t.createCategory({ tree: 'mine', parentId: deepId, name: '层9' })).error, 'too-deep')

    // Attach/detach: idempotent on both sides, both endpoints validated.
    const attach = await t.attachCategory(b1.paper.id, dirNode.category.id)
    assert.equal(attach.status, 'attached')
    assert.deepEqual(attach.paper.categoryIds, [seededLeaf.id, dirNode.category.id])
    assert.equal((await t.attachCategory(b1.paper.id, dirNode.category.id)).status, 'attached')
    assert.equal((await t.attachCategory('pm_none_none', dirNode.category.id)).error, 'not-found')
    assert.equal((await t.attachCategory(b1.paper.id, 'cat_none')).error, 'category-not-found')
    const detach = await t.detachCategory(b1.paper.id, dirNode.category.id)
    assert.deepEqual(detach.paper.categoryIds, [seededLeaf.id])
    assert.equal((await t.detachCategory(b1.paper.id, dirNode.category.id)).status, 'detached')

    // A drop selects an exact node, even if another branch has the same name.
    const dragged = await t.addPaper({ title: 'Drag fixture', categoryIds: [dirNode.category.id, algNode.category.id, seededLeaf.id] })
    const drop = categoryId => ht1.web.dispatch('PUT', '/paper-management/paper-category',
      { paperId: dragged.paper.id, categoryId })
    const moved = await drop(twin.category.id)
    assert.equal(moved.status, 200)
    assert.equal(moved.json.paper.direction, 'MCMC')
    assert.deepEqual(moved.json.paper.categoryIds, [seededLeaf.id, twin.category.id])
    assert.deepEqual((await drop(twin.category.id)).json.paper, moved.json.paper)
    assert.equal((await drop('cat_missing')).status, 400)
    assert.deepEqual(t.getPaper(dragged.paper.id), moved.json.paper)
    const movedAgain = await drop(seededRoot.id)
    assert.equal(movedAgain.json.paper.taxonomyRef, seededRoot.sourcePath)
    assert.deepEqual(movedAgain.json.paper.categoryIds, [twin.category.id, seededRoot.id])
    assert.equal(t.tree('mine').counts[twin.category.id], 1)
    const changedTrack = await t.updatePaper(dragged.paper.id, { taxonomyRef: seededLeaf.sourcePath })
    assert.deepEqual(changedTrack.paper.categoryIds, [twin.category.id, seededLeaf.id])
    const custom = await t.createCategory({ tree: 'uqmr', name: '自建分组' })
    const movedCustom = await drop(custom.category.id)
    assert.equal(movedCustom.json.paper.taxonomyRef, '')
    assert.deepEqual(movedCustom.json.paper.categoryIds, [twin.category.id, custom.category.id])
    assert.equal((await drop(group.category.id)).json.paper.categoryIds.includes(custom.category.id), true)
    await t.removePaper(dragged.paper.id)
    await t.removeCategory(custom.category.id)

    // Removing a node unbinds its whole subtree from every paper and keeps
    // their updatedAt: attachment bookkeeping is not a content edit.
    const beforeRemove = t.getPaper(b3.paper.id).updatedAt
    const removed = await t.removeCategory(dirNode.category.id)
    assert.equal(removed.status, 'removed')
    assert.equal(removed.removed, 9) // dir + algorithm + the depth chain
    assert.equal(removed.unbound, 2) // b3, b5
    assert.equal(t.getPaper(b3.paper.id).updatedAt, beforeRemove)
    assert.deepEqual(t.getPaper(b3.paper.id).categoryIds, [])
    assert.equal(t.tree('mine').nodes.length, 2) // the group and its twin

    // Tree routes: create, composed rename+move, method and error paths.
    const routeCreate = await ht1.web.dispatch('POST', '/paper-management/tree',
      { tree: 'uqmr', name: '路由子类', parentId: seeded.nodes[0].id })
    assert.equal(routeCreate.status, 200)
    assert.equal(routeCreate.json.status, 'created')
    assert.equal((await ht1.web.dispatch('GET', '/paper-management/tree?which=uqmr')).json.nodes.length, 35)
    assert.equal((await ht1.web.dispatch('GET', '/paper-management/tree?which=other')).status, 400)
    const routeUpdate = await ht1.web.dispatch('PUT', `/paper-management/tree/${routeCreate.json.category.id}`,
      { name: '路由改名', parentId: seeded.nodes[1].id })
    assert.equal(routeUpdate.json.status, 'updated')
    assert.equal(routeUpdate.json.category.name, '路由改名')
    assert.equal(routeUpdate.json.category.parentId, seeded.nodes[1].id)
    assert.equal((await ht1.web.dispatch('PUT', `/paper-management/tree/${routeCreate.json.category.id}`, {})).status, 400)
    assert.equal((await ht1.web.dispatch('DELETE', '/paper-management/tree/cat_none')).status, 404)
    assert.equal((await ht1.web.dispatch('DELETE', `/paper-management/tree/${routeCreate.json.category.id}`)).json.status,
      'removed')
    const routeAttach = await ht1.web.dispatch('POST', '/paper-management/paper-category',
      { paperId: b1.paper.id, categoryId: group.category.id })
    assert.equal(routeAttach.json.status, 'attached')
    assert.equal((await ht1.web.dispatch('POST', '/paper-management/paper-category',
      { paperId: 'pm_none_none', categoryId: group.category.id })).status, 404)
    const routeDetach = await ht1.web.dispatch('DELETE',
      `/paper-management/paper-category/${b1.paper.id}/${group.category.id}`)
    assert.equal(routeDetach.json.status, 'detached')
    const routeUncategorized = await ht1.web.dispatch('GET', '/paper-management/papers?uncategorized=mine')
    assert.equal(routeUncategorized.json.total, 4)
    const routeCategory = await ht1.web.dispatch('GET', `/paper-management/papers?category=${group.category.id}`)
    assert.equal(routeCategory.json.total, 0)

    // Editing a track field without touching the picker re-derives the
    // name-based attachments; unrelated edits keep them; an explicit list
    // wins over the derivation. The helper node is removed again so the
    // reopen checks below still see the exact surviving tree.
    const editTarget = await t.createCategory({ tree: 'mine', name: '重挂目标' })
    const rederived = await t.updatePaper(b4.paper.id, { direction: '重挂目标' })
    assert.deepEqual(rederived.paper.categoryIds, [editTarget.category.id])
    const untouched = await t.updatePaper(b4.paper.id, { notes: 'kept' })
    assert.deepEqual(untouched.paper.categoryIds, [editTarget.category.id])
    await t.removeCategory(editTarget.category.id)
    const explicit = await t.updatePaper(b4.paper.id,
      { direction: '重挂目标', categoryIds: [group.category.id] })
    assert.deepEqual(explicit.paper.categoryIds, [group.category.id])

    // Reopening a seeded database never re-runs the seed: node count and
    // user edits survive.
    assert.equal((await t.renameCategory(group.category.id, '我的方向组')).status, 'renamed')
    await ht1.ctx.fiber.dispose()
    delete process.env.UQMR_HOME
    const ht2 = await setup(treeRoot)
    try {
      const t2 = ht2.service
      assert.equal(t2.tree('uqmr').nodes.length, 34)
      assert.deepEqual(t2.tree('mine').nodes.map((node) => node.name), ['MCMC', '我的方向组'])
      assert.deepEqual(t2.getPaper(b1.paper.id).categoryIds, [seededLeaf.id])

      // Wipe the categories table to stage the legacy-upgrade shape (papers
      // exist, no node does). The next open reseeds and backfills by name.
      for (const node of t2.categoryDocs()) {
        await t2.requireCategories().delete(categoryKey(node.id))
      }
      await ht2.ctx.fiber.dispose()
      delete process.env.UQMR_HOME
      const ht3 = await setup(treeRoot)
      try {
        const t3 = ht3.service
        const reseeded = t3.tree('uqmr')
        assert.equal(reseeded.nodes.length, 34)
        assert.equal(t3.tree('mine').nodes.length, 0)
        const freshLeaf = reseeded.nodes.find((node) => node.sourcePath === 'data_tools/data_analysis')
        assert.notEqual(freshLeaf.id, seededLeaf.id)
        assert.deepEqual(t3.getPaper(b1.paper.id).categoryIds, [freshLeaf.id])
        assert.deepEqual(t3.getPaper(b3.paper.id).categoryIds, [])
        assert.equal(t3.getPaper(b3.paper.id).updatedAt, beforeRemove)
      } finally {
        await ht3.dispose()
      }
    } finally {
      await ht2.dispose()
    }
  } finally {
    await ht1.dispose()
  }

  // Reopening a library carrying the retired algorithm dictionary kind
  // drops those entries; papers keep parsing (the retired field strips on
  // read) and the live direction dictionary survives.
  const legacyRoot = await mkdtemp(path.join(tmpdir(), 'dsh-paper-mgmt-legacy-'))
  const hl1 = await setup(legacyRoot)
  try {
    await hl1.service.addPaper({ title: 'Legacy Paper', direction: '旧方向' })
    const now = Date.now()
    await hl1.service.requireDicts().put(dictKey('algorithm', '旧算法'),
      { kind: 'algorithm', name: '旧算法', createdAt: now, updatedAt: now })
    await hl1.ctx.fiber.dispose()
    delete process.env.UQMR_HOME
    const hl2 = await setup(legacyRoot)
    try {
      const entries = hl2.service.listDicts('')
      assert.ok(entries.some((e) => e.kind === 'direction' && e.name === '旧方向'))
      assert.ok(entries.every((e) => e.kind === 'direction'))
    } finally {
      await hl2.dispose()
    }
  } finally {
    await hl1.dispose()
  }

  console.log('service.test: ok')
} finally {
  await h.dispose()
}
