import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import http from 'node:http'
import https from 'node:https'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { normalizeConfig } from '../lib/config.js'
import { readHistory, updateHistory, historyPaper } from '../lib/history.js'
import { fetchUrl } from '../lib/http.js'
import { loadIndex, loadState, saveState } from '../lib/store.js'
import { sweep } from '../lib/watch.js'

async function fixture(t, handler) {
  const dir = await mkdtemp(join(tmpdir(), 'uqmr-publications-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const server = http.createServer(handler)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  return { dir, file: join(dir, 'state.json'), url: 'http://127.0.0.1:' + server.address().port }
}

function rss(items) {
  return '<rss><channel>' + items.map(([id, date, title = id, link = 'https://example.org/' + id, doi = '']) =>
    '<item><title>' + title + '</title><guid>' + id + '</guid><link>' + link + '</link>'
    + '<dc:creator>Ada Smith</dc:creator><doi>' + doi + '</doi><pubDate>' + date + '</pubDate></item>'
  ).join('') + '</channel></rss>'
}

test('full initial index, 30 publication days, deduplication, failed source recovery and same-day additions', async t => {
  const a = [
    ['old', '2026-11-19'], ['edge', '2026-11-20'], ['today', '2026-12-19'],
    ['unknown', ''], ['future', '2026-12-20'], ['invalid', '2026-11-31'],
    ['arxiv', '2026-12-18', 'First draft', 'https://arxiv.org/abs/2612.11223v1'],
    ['original', '2026-12-17', 'Paper A', undefined, '10.1234/Example'],
  ]
  const b = [
    ['other', '2026-12-17', 'Paper B', 'https://doi.org/10.1234/example'],
    ['preprint', '2026-12-19', 'Updated draft', 'https://arxiv.org/pdf/2612.11223v2.pdf'],
    ['mirror', '2026-12-19', 'To-day!'],
  ]
  let fail = false
  let unchanged = false
  const { file, url } = await fixture(t, (req, res) => {
    if (fail && req.url === '/b') return res.writeHead(503).end()
    if (unchanged) return res.writeHead(304).end()
    res.end(rss(req.url === '/a' ? a : b))
  })
  const { settings } = normalizeConfig({ statePath: file, sources: ['a', 'b'].map(id =>
    ({ id, title: id, kind: 'feed', url: url + '/' + id })) })
  const progress = []
  const scan = day => sweep({}, settings, { now: new Date(2026, 11, day), onProgress: p => progress.push(p) })
  const feed = day => readHistory(file, new URLSearchParams(), null, new Date(2026, 11, day))

  const initial = await scan(19)
  assert.equal(initial.newPapers, 4)
  assert.deepEqual(initial.sources.map(s => s.new), [4, 0])
  assert.deepEqual(progress.filter(p => p.phase === 'source').map(p => [p.sourceNumber, p.sourceCount]), [[1, 2], [2, 2]])
  assert.equal(progress.at(-1).phase, 'saving')
  assert.equal(Object.keys((await loadIndex(file)).papers).length, a.length + b.length)
  const first = await feed(19)
  assert.equal(first.total, 4)
  assert.deepEqual(first.events.map(e => e.publishedAt), ['2026-12-19', '2026-12-18', '2026-12-17', '2026-11-20'])
  assert.ok(updateHistory(file, { key: first.events[0].key, ignored: true }))
  assert.equal((await scan(19)).newPapers, 0)
  assert.equal((await feed(19)).counts.ignored, 1)
  a.push(['late', '2026-12-19'], ['backdated', '2026-12-18'])
  assert.equal((await scan(19)).newPapers, 1)
  unchanged = true
  assert.equal((await scan(20)).newPapers, 1)
  unchanged = false
  fail = true
  assert.equal((await scan(22)).errors.length, 1)
  assert.equal((await loadState(file)).state.sources.b.publishedThrough, '2026-12-20')
  fail = false
  b.push(['recovered', '2026-12-21'], ['old-extra', '2026-12-19'])
  assert.equal((await scan(23)).newPapers, 1)
  assert.equal((await scan(23)).newPapers, 0)
})

test('an existing installation seeds the publication window on 304 while preserving ignored records', async t => {
  let unchanged = false
  const { file, dir, url } = await fixture(t, (req, res) => {
    if (unchanged) return res.writeHead(304).end()
    res.end(rss([['fresh', '2026-12-01'], ['old', '2020-01-01']]))
  })
  const { settings } = normalizeConfig({ statePath: file, sources: [{ id: 'a', kind: 'feed', url }] })
  const now = new Date(2026, 11, 19)
  await sweep({}, settings, { now })
  const { state } = await loadState(file)
  delete state.sources.a.publishedThrough
  state.events = []
  await saveState(file, state)
  // Recreate the old history schema in this disposable fixture.
  const db = new DatabaseSync(join(dir, 'monitor-history.db'))
  db.exec('DROP TABLE publication_keys; DROP INDEX by_publication; ALTER TABLE updates DROP COLUMN published;'
    + "DELETE FROM updates; DELETE FROM preferences; INSERT INTO preferences VALUES('days',14)")
  const event = { key: 'a\0ignored', title: 'Ignored', publishedAt: '2026-12-18', at: now.toISOString() }
  const insert = db.prepare('INSERT INTO updates(k,at,payload,ignored) VALUES(?,?,?,?)')
  insert.run(JSON.stringify(event.key), now.getTime(), JSON.stringify(event), 1)
  const old = { ...event, key: 'a\0old', title: 'Old', publishedAt: '2020-01-01' }
  insert.run(JSON.stringify(old.key), now.getTime(), JSON.stringify(old), 0)
  db.close()
  unchanged = true
  assert.equal((await sweep({}, settings, { now })).newPapers, 1)
  const feed = await readHistory(file, new URLSearchParams(), null, now)
  assert.equal(feed.days, 30)
  assert.equal(feed.counts.ignored, 1)
  assert.equal(feed.total, 2)
  assert.deepEqual(historyPaper(file, old.key), old)
})

test('351/351 volumes ends only PMLR, all seven sources finish before saving', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'uqmr-progress-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const volumes = Array.from({ length: 351 }, (_, i) =>
    '<li><a href="v' + (i + 1) + '"><b>Volume ' + (i + 1) + '</b></a> Proceedings</li>').join('')
  t.mock.method(https, 'get', (url, _, callback) => {
    const id = url.pathname.split('/')[1]
    const body = url.pathname === '/' ? volumes : id.startsWith('v')
      ? '- title: Paper ' + id + '\n  id: test\n  published: ' + (id === 'v351' ? '2026-12-19' : '2020-01-01')
      : rss([[id, '2026-12-19']])
    const res = Readable.from([Buffer.from(body)])
    res.statusCode = 200
    res.headers = {}
    queueMicrotask(() => callback(res))
    return new EventEmitter()
  })
  const file = join(dir, 'state.json')
  const sources = [{ kind: 'pmlr', id: 'pmlr' }, ...Array.from({ length: 6 }, (_, i) =>
    ({ id: 'feed' + i, kind: 'feed', url: 'https://example.org/feed' + i }))]
  const { settings } = normalizeConfig({ statePath: file, sources })
  const progress = []
  const result = await sweep({}, settings, { now: new Date(2026, 11, 19), onProgress: p => progress.push(p) })
  const lastVolume = progress.find(p => p.done === 351 && p.total === 351)
  assert.equal(lastVolume.sourceNumber, 1)
  assert.equal(lastVolume.sourceCount, 7)
  assert.deepEqual(progress.filter(p => p.phase === 'source').map(p => p.sourceNumber), [1, 2, 3, 4, 5, 6, 7])
  assert.equal(progress.at(-1).phase, 'saving')
  assert.deepEqual(result.errors, [])
  assert.equal(result.indexed, 357)
  assert.equal(result.newPapers, 7)
  assert.equal(Object.keys((await loadIndex(file)).papers).length, 357)
})

test('slow trickle cannot keep a scan waiting indefinitely', async t => {
  const { url } = await fixture(t, (_req, res) => {
    const timer = setInterval(() => res.write('.'), 10)
    res.on('close', () => clearInterval(timer))
    const stop = setTimeout(() => res.end(), 600)
    stop.unref()
  })
  const result = await fetchUrl(url, { timeoutMs: 90 })
  assert.equal(result.status, 0)
  assert.match(result.error, /timed out/)
})
