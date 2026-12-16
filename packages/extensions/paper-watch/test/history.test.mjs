import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { historyPaper, readHistory, recordEvents, updateHistory } from '../lib/history.js'

const dir = await mkdtemp(join(tmpdir(), 'uqmr-watch-history-'))
try {
  const file = join(dir, 'state.json')
  const now = new Date(2026, 11, 17, 12)
  const event = (n, age) => ({
    key: 'pmlr\0v335/' + n, title: 'Paper ' + n, authors: 'Alex', sourceTitle: 'PMLR',
    url: 'https://example.org/' + n, publishedAt: '2023-01-01',
    at: new Date(2026, 11, 17 - age, 0).toISOString(),
  })
  const papers = [event(1, 0), event(2, 29), event(3, 30), event(4, 500)]
  const docs = [
    { id: 'a', sourceRef: 'watch:' + papers[0].key, title: 'Renamed', pdfPath: 'paper.pdf' },
    { id: 'b', title: 'Paper-2' },
  ]
  const library = { paperDocs: () => docs, localPdf: async doc => doc.pdfPath }
  const read = (query = '') => readHistory(file, new URLSearchParams(query), library, now)
  recordEvents(file, papers, true)
  recordEvents(file, papers, true)
  const feed = await read()
  assert.equal(feed.days, 30)
  assert.equal(feed.total, 2)
  assert.deepEqual(feed.events.map(e => e.library), [{ id: 'a', local: true }, { id: 'b', local: false }])
  assert.equal((await read('view=history')).total, 2)
  assert.equal((await read('view=history&q=paper+4')).events[0].key, papers[3].key)
  assert.equal((await read('view=history&from=2026-11-17&to=2026-11-17&q=pmlr')).total, 1)
  assert.deepEqual(historyPaper(file, papers[3].key), papers[3])
  const key = papers[0].key
  assert.ok(updateHistory(file, { key, ignored: true }))
  recordEvents(file, papers)
  assert.equal((await read('filter=ignored')).events[0].key, key)
  assert.equal((await read('filter=saved')).total, 1)
  assert.equal((await read()).watchTotal, 1)
  assert.ok(updateHistory(file, { key, ignored: false }))
  docs.shift()
  assert.equal((await read('filter=new')).events[0].key, key)
  assert.ok(!updateHistory(file, { days: 0 }))
  assert.ok(updateHistory(file, { days: 7 }))
  assert.equal((await read()).total, 1)
  assert.equal((await read('view=history')).total, 3)
  recordEvents(file, Array.from({ length: 450 }, (_, i) => event(i + 100, 1)))
  const first = await read()
  assert.equal(first.total, 451)
  assert.equal(first.events.length, 30)
  assert.equal(first.pages, 16)
  assert.equal((await read('page=100')).events.length, 1)
  assert.equal((await read('sort=oldest')).events[0].title, 'Paper 549')
  assert.equal((await read('page=2')).events[0].title, 'Paper 129')
  console.log('Monitor history, paging, detection dates and membership OK')
} finally {
  await rm(dir, { recursive: true, force: true })
}
