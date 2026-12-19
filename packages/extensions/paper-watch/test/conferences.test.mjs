import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import https from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import { readConference } from '../lib/conferences.js'
import { CONFERENCES } from '../lib/source-presets.js'
import { normalizeSource } from '../lib/sources.js'
import { loadIndex, loadState } from '../lib/store.js'
import { rawSources } from '../lib/user-sources.js'
import { sweep } from '../lib/watch.js'

const preset = id => {
  const { title, url } = CONFERENCES.find(p => p.id === id)
  return { id, title, url, kind: 'conference', keywords: [] }
}
const ok = data => ({ status: 200, body: typeof data === 'string' ? data : JSON.stringify(data) })

test('upgrading CVPR preserves the old baseline and indexes undated editions without false alerts', async t => {
  const old = {
    id: 'cvpr-2026', kind: 'listing', title: 'CVPR 2026 · Open Access',
    url: 'https://openaccess.thecvf.com/CVPR2026?day=all',
    hrefPattern: '/content/CVPR2026/html/[^/?]+_paper\\.html$', keywords: ['Example'],
  }
  const { source } = normalizeSource(old, {}, 0)
  assert.deepEqual(rawSources([source]), [{ ...preset('cvpr'), id: old.id, keywords: old.keywords }])
  const custom = normalizeSource({ ...old, titlePattern: 'Example' }, {}, 0).source
  assert.equal(custom.kind, 'listing')

  const dir = await mkdtemp(join(tmpdir(), 'uqmr-cvpr-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const statePath = join(dir, 'state.json')
  const scan = entry => sweep({}, { statePath, sources: [entry], intervalMinutes: 1440, maxEvents: 400 })
  let catalog = '<a href="/CVPR2026">Main</a><a href="/CVPR2027_workshops">Workshops</a>'
    + '<a href="https://example.org/CVPR2029">Ignored</a>'
  let failed = false
  t.mock.method(https, 'get', (url, { headers }, callback) => {
    const req = new EventEmitter()
    req.setTimeout = () => {}
    const year = /^\/CVPR(20\d\d)\?day=all$/.exec(url.pathname + url.search)?.[1]
    const html = year ? '<dt><a href="/content/CVPR' + year + '/html/Test_paper.html">Example ' + year + '</a></dt>'
      + '<a href="/content/CVPR' + year + '/html/Test_supplemental.html">Example supplement</a>' : catalog
    const res = Readable.from([Buffer.from(html)])
    res.statusCode = failed && year === '2027' ? 503 : headers['if-none-match'] ? 304 : 200
    res.headers = { etag: 'same' }
    queueMicrotask(() => callback(res))
    return req
  })
  assert.equal((await scan(custom)).indexed, 1)
  assert.equal((await scan(source)).newPapers, 0)
  assert.equal((await loadState(statePath)).state.sources[old.id].volumes[0].id, '2026')
  catalog += '<a href="CVPR2027">Main</a>'
  failed = true
  assert.match((await scan(source)).errors[0], /503/)
  assert.equal((await loadState(statePath)).state.sources[old.id].volumes[0].id, '2026')
  failed = false
  assert.equal((await scan(source)).newPapers, 0)
  const repeated = await scan(source)
  assert.equal(repeated.newPapers, 0)
  assert.equal(repeated.sources[0].items, 2)
  assert.equal((await loadState(statePath)).state.events.length, 0)
  const papers = Object.values((await loadIndex(statePath)).papers)
  assert.deepEqual(papers.map(p => p.volume).sort(), ['2026', '2027'])
  assert.ok(papers.every(p => p.pdf.endsWith('/papers/Test_paper.pdf')))
})

test('NeurIPS reads every track of the latest edition and retries partial failures', async () => {
  const source = preset('neurips')
  let fail = true
  const get = url => {
    if (url === source.url) return ok('<a href="/paper/2024">Past</a>'
      + '<a href="/paper_files/paper/2025/vol38-main">Main</a><a href="/paper_files/paper/2025/vol38-ai">AI</a>')
    if (fail && url.endsWith('-ai')) return { status: 502 }
    const track = url.split('-').at(-1)
    return ok('<li><a href="/paper_files/paper/2025/hash/' + track
      + '-Abstract-Conference.html">Paper</a><span class="paper-authors">Ada</span></li>')
  }
  const broken = await readConference(source, {}, {}, get)
  assert.equal(broken.items, null)
  assert.deepEqual(broken.documents, {})
  assert.match(broken.errors[0], /502/)
  fail = false
  const result = await readConference(source, {}, {}, get)
  assert.equal(result.items.length, 2)
  assert.equal(result.items[0].authors, 'Ada')
  assert.ok(result.items[0].pdf.endsWith('/file/main-Paper-Conference.pdf'))
  assert.deepEqual(result.tracks.map(t => t.id), ['2025'])
})

const venue = 'ICLR.cc/2026/Conference'
const catalog = ok({ groups: [{ id: 'venues', members: [venue, 'ICLR.cc/2027/Conference', venue + '/Workshop'] }] })

test('OpenReview pages through public acceptances and skips a future group without decisions', async () => {
  const get = url => {
    const { pathname, searchParams } = new URL(url)
    if (pathname === '/groups') return catalog
    if (searchParams.get('content.venueid') !== venue) return ok({ notes: [], count: 0 })
    const id = 'forum' + searchParams.get('offset')
    const content = { title: { value: 'Title' }, authors: { value: ['Ada'] }, venueid: { value: venue } }
    return ok({ notes: [{ id, content, pdate: Date.UTC(2026, 1, 15) }], count: 2 })
  }
  const result = await readConference(preset('openreview-iclr'), {}, {}, get)
  assert.deepEqual(result.items.map(item => item.id), ['forum0', 'forum1'])
  assert.equal(result.tracks[0].id, '2026')
  assert.equal(result.items[1].publishedAt, '2026-02-15')
  assert.equal(result.items[1].pdf, 'https://openreview.net/pdf?id=forum1')
})

test('OpenReview fallback uses only official main conference links and the same forum ids', async () => {
  const source = preset('openreview-iclr')
  const row = { name: 'Title', paper_url: 'https://openreview.net/forum?id=forum0',
    sourceurl: 'https://openreview.net/group?id=' + venue }
  const get = url => {
    if (url.includes('/groups?')) return catalog
    if (url.includes('/notes?')) return { status: 403 }
    if (url.endsWith('2027-orals-posters.json')) return { status: 404 }
    return ok({ count: 3, results: [row, row, { ...row, sourceurl: 'blog', paper_url: row.paper_url + 'x' }] })
  }
  const result = await readConference(source, {}, {}, get)
  assert.deepEqual(result.items.map(item => item.id), ['forum0'])
  assert.equal(result.items[0].url, row.paper_url)
  assert.equal(result.tracks[0].id, '2026')
})
