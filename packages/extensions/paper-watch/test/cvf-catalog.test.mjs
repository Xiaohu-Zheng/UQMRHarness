import assert from 'node:assert/strict'
import test from 'node:test'
import { cvfIndex, cvfPapers, cvfPresets, cvfWorkshops, readCvf, verifiedCvfCatalog } from '../lib/cvf.js'
import { readReviewCatalog } from '../lib/conferences.js'
import { normalizeSource } from '../lib/sources.js'
import { rawSources } from '../lib/user-sources.js'
import { PROVIDER_PRESETS } from '../lib/source-presets.js'

const ok = body => ({ status: 200, body })
const index = '<a href="CVPR2025">Main</a><a href="CVPR2026">Main</a>'
  + '<a href="/CVPR2026_workshops/menu">Workshops</a><a href="CVPR2026_findings">Findings</a>'
const menu = '<a href="/CVPR2026_workshops/Graphs">Graph workshop</a>'
const paper = (edition, name) => '<dt><a href="/content/' + edition + '/html/' + name
  + '_paper.html">A &amp; B</a></dt><input name="query_author" value="Ada">'

test('CVF catalogs distinguish main, other and workshop series and retain all editions', async () => {
  const editions = cvfIndex(index)
  assert.equal(editions.length, 4)
  const rows = [...editions, ...cvfWorkshops(menu, editions.find(row => row.track === 'workshops'))]
  assert.ok(!cvfPresets(rows).some(p => p.category === 'other'))
  const verified = await verifiedCvfCatalog(rows, async () => ok(paper('CVPR2026F', 'Findings')))
  const presets = cvfPresets(verified)
  assert.deepEqual(presets.map(p => p.category).sort(), ['main', 'other', 'workshop'])
  for (const { entry } of [...presets, ...PROVIDER_PRESETS]) {
    const { source } = normalizeSource(entry, {}, 0)
    assert.ok(source, entry.id)
    assert.deepEqual(normalizeSource(rawSources([source])[0], {}, 0).source, source)
  }
  assert.equal(cvfPapers(paper('CVPR2026', 'Test'), editions[0])[0].authors, 'Ada')
})

test('CVF hides event listings without paper links', async () => {
  const rows = [...cvfIndex(index), { series: 'CVPR', year: '2026', track: 'workshop',
    key: 'CVPR:workshop:tutorial', label: 'Tutorial', url: 'https://openaccess.thecvf.com/tutorial' }]
  const verified = await verifiedCvfCatalog(rows, async url => ok(url.includes('findings')
    ? paper('CVPR2026F', 'Findings') : '<h1>Tutorial slides</h1>'))
  assert.ok(cvfPresets(verified).some(p => p.category === 'other'))
  assert.ok(!cvfPresets(verified).some(p => p.label.includes('Tutorial')))
})

test('CVF full source reads all editions and workshops, revalidates and reports failures', async () => {
  const get = url => {
    if (url === 'https://openaccess.thecvf.com/') return ok(index)
    if (url.endsWith('/menu')) return ok(menu)
    if (url.includes('findings')) return { status: 503 }
    if (url.includes('_workshops/')) return ok(paper('CVPR2026W/Graphs', 'Workshop'))
    return ok(paper(url.includes('2025') ? 'CVPR2025' : 'CVPR2026', 'Main'))
  }
  const result = await readCvf({}, {}, {}, get)
  assert.equal(result.items.length, 3)
  assert.equal(result.errors.length, 1)
  const selected = await readCvf({ cvfSeries: 'CVPR:main' }, {}, {}, get)
  assert.equal(selected.items.length, 2)
  assert.deepEqual(selected.errors, [])
})

test('CVF reads legacy daily proceedings and workshop menus', async () => {
  const root = 'https://openaccess.thecvf.com/'
  const legacyIndex = '<a href="CVPR2020.py">Main</a><a href="CVPR2020_workshops/menu.py">Workshops</a>'
  const legacyMenu = '<a href="CVPR2020_w34.py">Graph workshop</a>'
  const day = '<dt><a href="content_CVPR_2020/html/Test_paper.html">Paper</a></dt>'
  const workshop = '<dt><a href="../content_CVPRW_2020/html/w34/Other_paper.html">Other</a></dt>'
  const get = url => {
    if (url === root) return ok(legacyIndex)
    if (url.endsWith('/menu.py')) return ok(legacyMenu)
    if (url.endsWith('CVPR2020.py')) return ok('<a href="CVPR2020.py?day=2020-06-16">Day</a>')
    if (url.includes('?day=')) return ok(day)
    if (url.endsWith('_w34.py')) return ok(workshop)
    throw new Error(url)
  }
  const result = await readCvf({}, {}, {}, get)
  assert.deepEqual(result.errors, [])
  assert.equal(result.items.length, 2)
})

test('a failed legacy day does not commit validators for earlier days', async () => {
  const root = 'https://openaccess.thecvf.com/'
  const get = url => {
    if (url === root) return ok('<a href="CVPR2020.py">Main</a>')
    if (url.endsWith('CVPR2020.py')) return ok('<a href="CVPR2020.py?day=2020-06-16">Day</a>'
      + '<a href="CVPR2020.py?day=2020-06-17">Day</a>')
    if (url.endsWith('17')) return { status: 503 }
    return { ...ok('<dt><a href="content_CVPR_2020/html/Test_paper.html">Paper</a></dt>'), etag: 'one' }
  }
  const result = await readCvf({}, {}, {}, get)
  assert.equal(result.errors.length, 1)
  assert.deepEqual(result.documents, {})
  assert.equal(result.items, null)
})

test('OpenReview full source reads main and workshop venues across years', async () => {
  const venues = ['A.cc/2025/Conference', 'A.cc/2026/Conference', 'A.cc/2026/Workshop/Graphs', 'A.cc/2026/Blogpost']
  const get = url => {
    if (url.includes('/groups?')) return ok(JSON.stringify({ groups: [{ id: 'venues', members: venues }] }))
    const venue = new URL(url).searchParams.get('content.venueid')
    const id = String(venues.indexOf(venue))
    return ok(JSON.stringify({ count: 1, notes: [{ id, content: {
      title: { value: 'Paper ' + id }, authors: { value: ['Ada'] }, venueid: { value: venue },
    } }] }))
  }
  const result = await readReviewCatalog({}, {}, {}, get)
  assert.equal(result.items.length, 3)
  assert.deepEqual(result.errors, [])
})

test('OpenReview full source stops requesting venues after rate limiting', async () => {
  const venues = Array.from({ length: 20 }, (_, i) => 'Venue' + i + '.cc/2026/Conference')
  let requests = 0
  const get = url => {
    if (url.includes('/groups?')) return ok(JSON.stringify({ groups: [{ id: 'venues', members: venues }] }))
    requests += 1
    return { status: 429 }
  }
  const result = await readReviewCatalog({}, {}, {}, get)
  assert.equal(requests, 4)
  assert.match(result.errors[0], /429/)
})
