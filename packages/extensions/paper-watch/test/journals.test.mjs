import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findJournals, issn, mergeJournalItems, readJournal } from '../lib/journals.js'
import { SOURCE_PRESETS } from '../lib/source-presets.js'
import { normalizeConfig } from '../lib/config.js'
import { loadUserSources, rawSources, saveUserSources, validateSources } from '../lib/user-sources.js'
import { loadIndex, loadState } from '../lib/store.js'
import { sweep } from '../lib/watch.js'
import { readHistory } from '../lib/history.js'

const title = 'Mechanical Systems and Signal Processing'
const codes = ['0888-3270', '1096-1216']
const source = { kind: 'journal', id: 'custom', title, issn: codes[0], issns: codes, keywords: [] }
const ok = data => ({ status: 200, body: JSON.stringify(data) })
const crossref = (items, count = items.length) => ok({ message: { 'total-results': count, items } })
const openalex = (results, count = results.length) => ok({ meta: { count }, results })
const row = (id, parts = [2026, 12, 12]) => ({
  DOI: '10.1000/' + id, title: ['Vibration analysis and measurement ' + id],
  'published-online': { 'date-parts': [parts] }, author: [{ given: 'Ada', family: 'Smith' }],
})
const oa = id => ({
  doi: 'https://doi.org/10.1000/' + id, title: 'Vibration analysis and measurement ' + id,
  publication_date: '2026-12-12', publication_date_precision: 'day',
  abstract_inverted_index: { vibration: [1], Monitor: [0] },
  best_oa_location: { pdf_url: 'https://example.org/paper.pdf' },
})
const window = { since: '2026-11-20', today: '2026-12-19' }

test('title and electronic ISSN resolve to one editable journal; invalid and duplicate aliases cannot be subscribed', async () => {
  assert.equal(issn('ISSN 2434-561x'), '2434-561X')
  assert.equal((await findJournals('0888-3271')).invalid, true)
  assert.match(validateSources([{ ...source, issn: 'bad' }], {}).error, /ISSN/)
  for (const q of [title, '10961216']) {
    const cr = { ISSN: [...codes].reverse(), title, publisher: 'Elsevier' }
    const alex = { issn: codes, issn_l: codes[0], display_name: title, type: 'journal' }
    const result = await findJournals(q, { fetcher: url => {
      const byId = url.includes('1096-1216')
      if (url.includes('openalex')) return byId ? ok(alex) : ok({ results: [alex] })
      return ok({ message: byId ? cr : { items: [cr] } })
    } })
    assert.equal(result.items.length, 1)
    assert.deepEqual(result.items[0].providers, ['OpenAlex', 'Crossref'])
    const entry = result.items[0].entry
    assert.equal(entry.issn, codes[0])
    assert.match(validateSources([entry, { ...source, issn: codes[1] }], {}).error, /already monitored/)
  }
})

test('legacy subscriptions retain IDs and publisher feeds while acquiring both metadata providers', async () => {
  for (const { entry } of SOURCE_PRESETS.filter(p => p.group === 'journals')) {
    const legacy = { id: entry.id, kind: 'feed', url: entry.url, keywords: ['test'] }
    const { sources } = validateSources([legacy], {})
    assert.equal(sources[0].kind, 'journal')
    assert.equal(sources[0].id, legacy.id)
    assert.deepEqual(sources[0].keywords, ['test'])
    assert.deepEqual(validateSources(rawSources(sources), {}).sources, sources)
    const result = await readJournal(sources[0], {}, { ...window, fetcher: url => {
      if (url === entry.url) return { status: 303 }
      return url.includes('openalex') ? openalex([oa(1)]) : crossref([])
    } })
    assert.equal(result.items.length, 1)
    assert.equal(result.statuses[2].error, 'HTTP 303')
  }
})

test('both providers paginate, and a partial response keeps the pages already read', async () => {
  const first = Array.from({ length: 100 }, (_, i) => i)
  const fetcher = url => {
    const params = new URL(url).searchParams
    if (url.includes('openalex')) return params.get('page') === '1' ? openalex(first.map(oa), 101) : openalex([oa(100)], 101)
    return params.get('offset') === '0' ? crossref(first.map(i => row(i)), 101) : { status: 403 }
  }
  const result = await readJournal(source, {}, { ...window, fetcher })
  assert.deepEqual(result.statuses.map(s => s.count), [100, 101])
  assert.match(result.errors[0], /Crossref.*403/)
  assert.equal(mergeJournalItems([], result.items).length, 101)
})

test('an RSS record can gain a DOI without changing its key; different DOIs remain distinct', () => {
  const old = { id: 'rss-id', title: 'Data-driven signal processing for machines' }
  const merged = mergeJournalItems([old], ['a', 'b'].map(doi => ({ ...old, id: doi, doi })))
  assert.deepEqual(merged.map(p => p.id), ['rss-id', 'b'])
})

test('a saved custom journal produces dated notifications, survives outages and picks up delayed papers once', async t => {
  const root = await mkdtemp(join(tmpdir(), 'uqmr-journal-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const statePath = join(root, 'state.json')
  await saveUserSources(statePath, [source])
  const { entries } = await loadUserSources(statePath, {})
  const { settings } = normalizeConfig({ statePath, sources: entries })
  const rows = [row('A'), row('unknown', [2026, 12]), row('old', [2026, 11, 19])]
  const alex = [oa('a'), { ...oa('unknown'), publication_date: '2026-12-01', publication_date_precision: 'month' }]
  let failed = false
  const scan = day => sweep({}, settings, { now: new Date(2026, 11, day), fetcher: url => {
    if (url.includes('openalex')) return failed ? { status: 403 } : openalex(alex)
    return crossref(rows)
  } })
  const initial = await scan(19)
  assert.equal(initial.newPapers, 1)
  const index = Object.values((await loadIndex(statePath)).papers)
  assert.equal(index.length, 3)
  const paper = index.find(p => p.doi === '10.1000/a')
  assert.equal(paper.abstract, 'Monitor vibration')
  assert.equal(paper.authors, 'Ada Smith')
  assert.equal(paper.pdf, 'https://example.org/paper.pdf')
  assert.equal(index.find(p => p.doi.endsWith('unknown')).publishedAt, null)
  assert.equal((await scan(19)).newPapers, 0)
  rows.push(row('delayed', [2026, 12, 15]))
  failed = true
  assert.equal((await scan(20)).newPapers, 1)
  const status = (await loadState(statePath)).state.sources.custom
  assert.equal(status.statuses[1].error, 'HTTP 403')
  failed = false
  alex[1] = oa('unknown')
  assert.equal((await scan(21)).newPapers, 1)
  assert.equal((await scan(21)).newPapers, 0)
  assert.equal((await readHistory(statePath, new URLSearchParams(), null, new Date(2026, 11, 21))).total, 3)
})

test('a missing print ISSN falls back to the electronic one and retrieves reviews', async () => {
  const result = await readJournal(source, {}, { ...window, fetcher: url => {
    if (url.includes(codes[0])) return { status: 404 }
    if (url.includes('openalex')) {
      assert.match(decodeURIComponent(url), /article\|review/)
      return openalex([oa(2)])
    }
    return crossref([row(2)])
  } })
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.statuses.map(p => p.count), [1, 1])
})
