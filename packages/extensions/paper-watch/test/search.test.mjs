/**
 * Unit tests for keyword search: query parsing, scoring order, and the filters.
 * Fixtures are inline so the suite runs offline.
 */
import assert from 'node:assert/strict'
import { queryWords, scorePaper, searchPapers } from '../lib/search.js'

let passed = 0
function test(name, body) {
  body()
  passed += 1
  console.log(`ok ${name}`)
}

const papers = {
  'a\u0000one': {
    key: 'a\u0000one', sourceId: 'a', id: 'one',
    title: 'Learning Fairness in Ranking', authors: 'Ada Lovelace', pages: '1-10',
    abstract: 'We study reinforcement learning with human feedback.', url: 'https://example.org/one',
    pdf: null, publishedAt: '2026-11-02', container: 'Vol A', volume: 'v1', firstSeenAt: '2026-11-02T00:00:00.000Z',
  },
  'a\u0000two': {
    key: 'a\u0000two', sourceId: 'a', id: 'two',
    title: 'Robust Estimation', authors: 'Alan Turing', pages: '11-20',
    abstract: 'We analyse fairness metrics under shift.', url: 'https://example.org/two',
    pdf: null, publishedAt: '2026-10-01', container: 'Vol A', volume: 'v1', firstSeenAt: '2026-10-01T00:00:00.000Z',
  },
  'b\u0000three': {
    key: 'b\u0000three', sourceId: 'b', id: 'three',
    title: 'Kernel Methods for Divergence', authors: 'Grace Hopper', pages: '',
    abstract: 'A study of kernels.', url: 'https://example.org/three',
    pdf: null, publishedAt: '2026-11-05', container: '', volume: '', firstSeenAt: '2026-11-05T00:00:00.000Z',
  },
}

test('queryWords lowercases and splits', () => {
  const parsed = queryWords('Fairness, LLM!')
  assert.deepEqual(parsed.all ?? parsed.words, ['fairness', 'llm'])
})

test('queryWords drops function words when content remains', () => {
  const parsed = queryWords('reinforcement learning from human feedback')
  assert.deepEqual(parsed.words, ['reinforcement', 'learning', 'from', 'human', 'feedback'])
  assert.deepEqual(parsed.content, ['reinforcement', 'learning', 'human', 'feedback'])
})

test('queryWords keeps stopwords when the query is only stopwords', () => {
  const parsed = queryWords('the of a')
  assert.deepEqual(parsed.content, ['the', 'of', 'a'])
})

test('queryWords keeps hyphenated compounds together', () => {
  const parsed = queryWords('in-context learning')
  assert.deepEqual(parsed.content, ['in-context', 'learning'])
})

test('every word must match', () => {
  const words = ['fairness', 'ranking']
  assert.equal(scorePaper(papers['a\u0000one'], words, 'fairness ranking').matched, true)
  // "fairness" is in the abstract of "two", but "ranking" is nowhere in it.
  assert.equal(scorePaper(papers['a\u0000two'], words, 'fairness ranking').matched, false)
})

test('a title hit outranks an abstract hit', () => {
  const titleHit = scorePaper(papers['a\u0000one'], ['fairness'], 'fairness')
  const abstractHit = scorePaper(papers['a\u0000two'], ['fairness'], 'fairness')
  assert.ok(titleHit.score > abstractHit.score, `${titleHit.score} should exceed ${abstractHit.score}`)
})

test('an author hit outranks an abstract hit', () => {
  const authorHit = scorePaper(papers['a\u0000one'], ['lovelace'], 'lovelace')
  const abstractHit = scorePaper(papers['a\u0000two'], ['fairness'], 'fairness')
  assert.equal(authorHit.matched, true)
  assert.ok(authorHit.score > abstractHit.score)
})

test('a whole-phrase title hit wins', () => {
  const phrase = scorePaper(papers['a\u0000one'], ['learning', 'fairness'], 'learning fairness')
  const split = scorePaper(papers['a\u0000one'], ['learning', 'fairness'], 'unrelated phrase')
  assert.ok(phrase.score > split.score)
})

const topics = [
  'Anomaly detection', 'Detecting anomalies', 'Outlier detection', 'Object detection',
  'Anomaly score', 'Anomaly–detection', '工业异常检测', 'Industrial outlier detection',
].map((title, id) => ({ id, title, authors: '', abstract: '' }))

test('smart search ranks literal matches first and explains only expanded hits', () => {
  const { items } = searchPapers(topics, 'anomaly detection')
  assert.deepEqual(items.map(p => p.id).sort(), [0, 1, 2, 5, 6, 7])
  assert.deepEqual(items.slice(0, 2).map(p => p.id).sort(), [0, 5])
  assert.ok(items.slice(0, 2).every(p => !p.expansions))
  assert.deepEqual(items.find(p => p.id === 1).expansions, ['anomalies · detecting'])
  assert.deepEqual(items.find(p => p.id === 2).expansions, ['outlier · detection'])
  assert.ok(topics.every(p => !p.expansions))
})

test('smart search translates known concepts and keeps extra qualifiers mandatory', () => {
  assert.equal(searchPapers(topics, '异常检测').total, 6)
  assert.deepEqual(searchPapers(topics, 'industrial anomaly detection').items.map(p => p.id), [7])
  const corpus = [{ title: 'RUL prediction in training', authors: '', abstract: '' }]
  assert.equal(searchPapers(corpus, '剩余寿命预测').total, 1)
  assert.equal(searchPapers(corpus, 'AI').total, 0)
})

test('literal modes distinguish all words, coverage-ranked alternatives and contiguous phrases', () => {
  assert.deepEqual(searchPapers(topics, 'anomaly detection', { mode: 'all' }).items.map(p => p.id).sort(), [0, 5])
  const any = searchPapers(topics, 'detection anomaly anomaly', { mode: 'any' })
  assert.equal(any.total, 6)
  assert.deepEqual(any.items.slice(0, 2).map(p => p.id).sort(), [0, 5])
  assert.deepEqual(searchPapers(topics, 'ANOMALY detection', { mode: 'phrase' }).items, [topics[0]])
  assert.equal(searchPapers(papers, 'ranking Ada', { mode: 'phrase' }).total, 0)
  assert.equal(searchPapers(papers, 'fairness ranking', { mode: 'phrase' }).total, 0)
  assert.equal(searchPapers(papers, 'fairness in ranking', { mode: 'phrase' }).total, 1)
})

test('searchPapers ranks and limits', () => {
  const result = searchPapers(papers, 'fairness', { limit: 1 })
  assert.equal(result.total, 2)
  assert.equal(result.items.length, 1)
  assert.equal(result.items[0].title, 'Learning Fairness in Ranking')
})

test('searchPapers paginates after ranking and clamps page requests', () => {
  const first = searchPapers(papers, 'fairness', { limit: 1, page: -1 })
  const last = searchPapers(papers, 'fairness', { limit: 1, page: 99 })
  assert.equal(first.page, 1)
  assert.equal(last.page, 2)
  assert.equal(last.pages, 2)
  assert.equal(last.total, 2)
  assert.deepEqual([...first.items, ...last.items], searchPapers(papers, 'fairness').items)
  const empty = searchPapers(papers, 'zzzznotaword', { page: 9 })
  assert.equal(empty.page, 1)
  assert.deepEqual(empty.items, [])
})

test('searchPapers filters by source', () => {
  assert.equal(searchPapers(papers, 'fairness', { sourceId: 'b' }).total, 0)
  assert.equal(searchPapers(papers, 'divergence', { sourceId: 'b' }).total, 1)
})

test('searchPapers filters by since date, excluding undated papers', () => {
  const result = searchPapers(papers, 'fairness', { since: '2026-11-01' })
  assert.equal(result.total, 1)
  assert.equal(result.items[0].publishedAt, '2026-11-02')
})

test('searchPapers with an empty query lists newest first', () => {
  const result = searchPapers(papers, '', { limit: 5 })
  assert.equal(result.total, 3)
  assert.deepEqual(result.items.map((paper) => paper.publishedAt), ['2026-11-05', '2026-11-02', '2026-10-01'])
})

test('searchPapers returns nothing for an unmatched query', () => {
  assert.equal(searchPapers(papers, 'zzzznotaword').total, 0)
})

test('searchPapers applies the phrase only to content words', () => {
  // The abstract says "reinforcement learning with human feedback": dropping
  // "from" must let this query match instead of failing on a missing word.
  const result = searchPapers(papers, 'reinforcement learning from human feedback')
  assert.equal(result.total, 1)
  assert.equal(result.items[0].id, 'one')
})

test('searchPapers filters by container volume id', () => {
  assert.equal(searchPapers(papers, '', { volume: 'v1' }).total, 2)
  assert.equal(searchPapers(papers, '', { volume: 'v9' }).total, 0)
  // The match is exact on the id, so a prefix does not select the volume.
  assert.equal(searchPapers(papers, '', { volume: 'v' }).total, 0)
})

test('searchPapers filters by a venue substring', () => {
  // "Vol A" labels the two source-a papers; source b has no container.
  assert.equal(searchPapers(papers, '', { container: 'vol a' }).total, 2)
  assert.equal(searchPapers(papers, '', { container: 'VOL' }).total, 2)
  assert.equal(searchPapers(papers, '', { container: 'neurips' }).total, 0)
})

test('searchPapers combines a keyword with a container filter', () => {
  assert.equal(searchPapers(papers, 'fairness', { container: 'vol a' }).total, 2)
  assert.equal(searchPapers(papers, 'divergence', { container: 'vol a' }).total, 0)
})

console.log(`\n${passed} search tests passed`)