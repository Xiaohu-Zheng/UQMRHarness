/**
 * Unit tests for the abstract backfill's merge step.
 */
import assert from 'node:assert/strict'
import { mergeAbstracts, volumesMissingAbstracts } from '../lib/abstracts.js'

let passed = 0
function test(name, body) {
  body()
  passed += 1
  console.log(`ok ${name}`)
}

const paper = (volume, bare, abstract = '') => ({
  key: `pmlr\u0000${volume}/${bare}`,
  sourceId: 'pmlr',
  id: `${volume}/${bare}`,
  title: `Title ${bare}`,
  authors: '',
  pages: '',
  abstract,
  url: null,
  pdf: null,
  publishedAt: null,
  container: '',
  volume,
  firstSeenAt: null,
})

test('mergeAbstracts fills only the papers that lack one', () => {
  const papers = {
    'pmlr\u0000v1/a': paper('v1', 'a'),
    'pmlr\u0000v1/b': paper('v1', 'b', 'Already present'),
    'pmlr\u0000v2/c': paper('v2', 'c'),
  }
  const filled = mergeAbstracts(papers, 'v1', new Map([['a', 'New abstract'], ['b', 'Replacement']]))
  assert.equal(filled, 1)
  assert.equal(papers['pmlr\u0000v1/a'].abstract, 'New abstract')
  // A paper that already had text is not overwritten.
  assert.equal(papers['pmlr\u0000v1/b'].abstract, 'Already present')
  // Another volume is untouched.
  assert.equal(papers['pmlr\u0000v2/c'].abstract, '')
})

test('mergeAbstracts tolerates a volume with no matching papers', () => {
  const papers = { 'pmlr\u0000v1/a': paper('v1', 'a') }
  assert.equal(mergeAbstracts(papers, 'v9', new Map([['a', 'x']])), 0)
})

test('mergeAbstracts truncates a very long abstract', () => {
  const papers = { 'pmlr\u0000v1/a': paper('v1', 'a') }
  mergeAbstracts(papers, 'v1', new Map([['a', 'x'.repeat(5000)]]))
  assert.equal(papers['pmlr\u0000v1/a'].abstract.length, 480)
})

test('volumesMissingAbstracts selects only flagged volumes', () => {
  const tracks = [
    { id: 'v1', abstractsMissing: true, count: 10 },
    { id: 'v2', count: 5 },
    { id: 'v3', abstractsMissing: false, count: 1 },
  ]
  assert.deepEqual(volumesMissingAbstracts(tracks).map((volume) => volume.id), ['v1'])
})

console.log(`\n${passed} abstract tests passed`)