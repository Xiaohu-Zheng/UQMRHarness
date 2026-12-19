import test from 'node:test'
import assert from 'node:assert/strict'
import { findDblp, readDblp } from '../lib/dblp.js'
import { rawSources, validateSources } from '../lib/user-sources.js'

const dblp = (rows, first = 0, total = rows.length) => ({
  status: 200,
  body: JSON.stringify({ result: { hits: { '@total': String(total), '@first': String(first), hit: rows.map(info => ({ info })) } } }),
})
const row = { type: 'Conference and Workshop Papers', title: 'Sample work', key: 'conf/kdd/Test26', doi: '10.1234/kdd', year: '2026' }

test('DBLP accepts only publication streams, follows years, skips volumes and supplements exact dates once', async () => {
  const found = await findDblp('KDD', { fetcher: () => dblp([
    { url: 'https://dblp.org/db/conf/kdd/index.html', venue: 'KDD' },
    { url: 'https://dblp.org/db/journals/pami/index.html', venue: 'TPAMI' },
    { url: 'https://other.invalid/db/conf/kdd/index.html', venue: 'Fake' },
  ]) })
  const { sources } = validateSources(found.items.map(i => i.entry), {})
  assert.deepEqual(sources.map(s => s.stream), ['conf/kdd', 'journals/pami'])
  assert.deepEqual(validateSources(rawSources(sources), {}).sources, sources)
  assert.ok(validateSources([{ ...sources[0], stream: 'conf/..' }], {}).error)
  let calls = 0
  const scan = previousPapers => readDblp(sources[0], {}, {
    since: '2026-12-19', today: '2027-01-05', previousPapers,
    fetcher: url => {
      const params = new URL(url).searchParams
      if (url.includes('openalex')) {
        calls++
        return { status: 200, body: JSON.stringify({ results: [
          { doi: 'https://doi.org/10.1234/KDD', publication_date: '2026-12-22', publication_date_precision: 'day' },
          { doi: 'https://doi.org/10.1234/other', publication_date: '2027-01-01', publication_date_precision: 'year' },
        ] }) }
      }
      if (params.get('q').endsWith('2027:')) return dblp([{ ...row, key: 'conf/kdd/B27', doi: '10.1234/other', title: 'New study' }])
      return params.get('f') === '0' ? dblp([{ ...row, type: 'Editorship' }], 0, 2) : dblp([row], 1, 2)
    },
  })
  const result = await scan([])
  assert.deepEqual(result.items.map(i => i.publishedAt), [null, '2026-12-22'])
  assert.equal(result.errors.length, 0)
  assert.equal((await scan(result.items)).items[1].publishedAt, '2026-12-22')
  assert.equal(calls, 2)
})

test('an OpenAlex outage keeps the DBLP index and reports partial coverage', async () => {
  const result = await readDblp({ id: 'kdd', stream: 'conf/kdd' }, {}, {
    since: '2026-12-01', today: '2026-12-19',
    fetcher: url => url.includes('openalex') ? { status: 403 } : dblp([row]),
  })
  assert.equal(result.items[0].publishedAt, null)
  assert.match(result.errors[0], /OpenAlex.*403/)
})
