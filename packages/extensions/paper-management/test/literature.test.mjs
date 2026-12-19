import test from 'node:test'
import assert from 'node:assert/strict'
import { literature, paperDoi } from '../src/literature.js'

const work = n => ({ id: 'https://openalex.org/W' + n, doi: 'https://doi.org/10.1234/p' + n, title: 'Study ' + n })

test('graph separates cites from similar works, preserves recommendation order, and omits unrelated data', async () => {
  const result = await literature({ link: work(1).doi }, async url => {
    const filter = new URL(url).searchParams.get('filter')
    if (filter === 'doi:10.1234/p1') return { results: [{ ...work(1), cited_by_count: 1, referenced_works: [work(2).id],
      related_works: [work(5).id, work(3).id, work(4).id, work(2).id] }] }
    if (filter === 'cites:W1') return { results: [work(3)] }
    return { results: [2, 3, 4, 5, 6].map(work) }
  })
  assert.deepEqual(result.references.map(r => r.id), ['W2'])
  assert.deepEqual(result.citing.map(r => r.id), ['W3'])
  assert.deepEqual(result.related.map(r => r.id), ['W5', 'W4'])
  assert.equal(paperDoi({ link: 'https://link.springer.com/article/10.1007/Example?q=foo' }), '10.1007/example')
})

test('ambiguous titles are rejected and partial graph failures keep available metrics', async () => {
  const ambiguous = await literature({ title: 'Study 1' }, () => ({ results: [work(1), { ...work(2), title: 'Study 1' }] }))
  assert.equal(ambiguous.missing, true)
  const result = await literature({ title: 'Study 1' }, async url => {
    if (!url.includes('title.search')) throw new Error('offline')
    return { results: [{ ...work(1), cited_by_count: 2, referenced_works: [], related_works: [] }] }
  })
  assert.equal(result.paper.count, 2)
  assert.deepEqual(result.failed, ['citing'])
})
