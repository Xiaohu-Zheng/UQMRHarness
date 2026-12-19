import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { normalizeConfig } from '../lib/config.js'
import { loadIndex, paperKey } from '../lib/store.js'
import { sweep } from '../lib/watch.js'

test('sweeps retain old identities even with a legacy index limit', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'paper-watch-index-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const items = ['one', 'two']
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/rss+xml' })
    res.end('<?xml version="1.0"?><rss version="2.0"><channel><title>Test</title>'
      + items.map(id => `<item><title>${id}</title><link>https://example.org/${id}</link><guid>${id}</guid><pubDate>${id === 'three' ? '2026-12-19' : '2025-01-01'}</pubDate></item>`).join('')
      + '</channel></rss>')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const file = path.join(root, 'state.json')
  const { settings, errors } = normalizeConfig({
    statePath: file,
    indexLimit: 1,
    sources: [{ id: 'feed', kind: 'feed', url: `http://127.0.0.1:${server.address().port}/feed` }],
  })
  assert.deepEqual(errors, [])
  const scan = () => sweep({}, settings, { now: new Date(2026, 11, 19) })
  assert.equal((await scan()).newPapers, 0)
  items.push('three')
  assert.equal((await scan()).newPapers, 1)
  assert.equal((await scan()).newPapers, 0)
  const { papers } = await loadIndex(file)
  assert.equal(Object.keys(papers).length, 3)
  for (const id of items) assert.ok(papers[paperKey('feed', id)])
})
