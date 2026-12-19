import assert from 'node:assert/strict'
import test from 'node:test'
import { cachedCatalog, catalogPresets, pmlrCatalog, pmlrKey, reviewCatalog, reviewLink, validTemplate, verifiedReviewCatalog } from '../lib/catalog.js'
import { readConference } from '../lib/conferences.js'
import { normalizeSource, selectVolumes } from '../lib/sources.js'
import { rawSources } from '../lib/user-sources.js'

test('catalogs expose conference series and tracks with stable, distinct entries', () => {
  const pmlr = pmlrCatalog([
    { title: 'Proceedings of ICML 2025' }, { title: 'ICML Proceedings 2026' },
    { title: 'Proceedings of ICML Workshop on Graphs 2026' },
  ])
  assert.equal(pmlr.length, 2)
  assert.equal(pmlr[0].key, 'icml')
  assert.equal(pmlrKey('ICML Proceedings 2026'), 'icml')
  const review = reviewCatalog([
    'ICLR.cc/2025/Conference', 'ICLR.cc/2026/Conference',
    'KDD.org/2026/Research_Track', 'KDD.org/2027/Research_Track',
    'ICLR.cc/2026/Workshop/GraphML', 'ICLR.cc/2026/Workshop_Proposals',
  ])
  assert.equal(review.length, 3)
  const presets = catalogPresets(pmlr, review)
  assert.equal(presets.length, 5)
  assert.equal(presets.find(p => p.label === 'ICLR').entry.id, 'openreview-iclr')
  const ids = new Set(cachedCatalog().presets.map(p => p.entry.id))
  assert.ok(ids.size > 100)
  assert.equal(ids.size, cachedCatalog().presets.length)
  for (const { entry } of presets) {
    const { source } = normalizeSource(entry, {}, 0)
    assert.ok(source)
    assert.deepEqual(normalizeSource(rawSources([source])[0], {}, 0).source, source)
  }
})

test('OpenReview exposes ambiguous events only when a public paper is verified', async () => {
  const members = ['A.cc/2026/Conference', 'A.cc/2026/Tutorials', 'A.cc/2026/Track/Demos']
  const checked = []
  const get = async url => {
    const venue = new URL(url).searchParams.get('content.venueid')
    checked.push(venue)
    return { status: 200, body: JSON.stringify({ notes: venue.endsWith('Demos')
      ? [{ content: { venueid: { value: venue }, title: { value: 'System paper' }, pdf: { value: '/pdf/test' } } }] : [] }) }
  }
  const rows = await verifiedReviewCatalog(members, get)
  assert.ok(!checked.some(venue => venue.endsWith('Tutorials')))
  assert.deepEqual(rows.map(row => row.template), ['A.cc/{year}/Conference', 'A.cc/{year}/Track/Demos'])
  assert.equal(catalogPresets([], rows).length, 2)
  const unavailable = await verifiedReviewCatalog(members, async () => ({ status: 403 }))
  assert.equal(unavailable.length, 1)
})

test('PMLR selection follows only matching volumes, including newly published ones', () => {
  const volumes = [
    { id: 'v306', title: 'Proceedings of ICML 2026' },
    { id: 'v267', title: 'Proceedings of ICML 2025' },
    { id: 'v337', title: 'Proceedings of UAI 2026' },
  ]
  const source = normalizeSource({ id: 'icml', kind: 'pmlr', url: 'https://proceedings.mlr.press/', seriesKey: 'icml', recentVolumes: -1 }, {}, 0).source
  assert.deepEqual(selectVolumes(volumes, source, ['v337']).map(v => v.id), ['v306', 'v267'])
  assert.equal(selectVolumes([...volumes, { id: 'v400', title: 'ICML Proceedings 2027' }], source).length, 3)
})

test('OpenReview tracks follow exact public venues across years', async () => {
  const template = 'KDD.org/{year}/Research_Track'
  assert.ok(validTemplate(template))
  assert.ok(!validTemplate('evil/../{year}/Conference'))
  const entry = { id: 'kdd', kind: 'conference', title: 'KDD', url: reviewLink(template), venueTemplate: template }
  const source = normalizeSource(entry, {}, 0).source
  assert.equal(normalizeSource({ ...entry, url: 'https://example.org/' }, {}, 0).error.includes('unknown'), true)
  const get = url => {
    const parsed = new URL(url)
    if (parsed.pathname === '/groups') return { status: 200, body: JSON.stringify({ groups: [{ id: 'venues',
      members: ['KDD.org/2026/Research_Track', 'KDD.org/2027/Research_Track', 'KDD.org/2027/Workshop/Other'] }] }) }
    const venue = parsed.searchParams.get('content.venueid')
    const notes = venue === 'KDD.org/2027/Research_Track'
      ? [{ id: 'abc', content: { title: { value: 'Graph learning' }, authors: { value: ['Ada'] }, venueid: { value: venue } }, pdate: Date.UTC(2026, 11, 19) }]
      : []
    return { status: 200, body: JSON.stringify({ notes, count: notes.length }) }
  }
  const result = await readConference(source, {}, {}, get)
  assert.deepEqual(result.errors, [])
  assert.equal(result.items[0].title, 'Graph learning')
  assert.equal(result.items[0].publishedAt, '2026-12-19')
  assert.equal(result.tracks[0].id, '2027')
})
