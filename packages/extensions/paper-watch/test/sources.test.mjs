/**
 * Unit tests for source configuration: the update-reminder keyword match and
 * the entry normalizer the panel and the paper_sources tool share.
 */
import assert from 'node:assert/strict'
import { matchesKeywords, normalizeSource } from '../lib/sources.js'

let passed = 0
function test(name, body) {
  body()
  passed += 1
  console.log(`ok ${name}`)
}

/** One parsed item as the sweep feeds it to the match. */
const item = (overrides = {}) => ({
  title: 'A paper about fairness in ranking',
  authors: 'Ada Lovelace',
  abstract: 'We study robustness under distribution shift.',
  ...overrides,
})

test('an empty keyword list matches everything', () => {
  assert.equal(matchesKeywords(item(), []), true)
})

test('any keyword hit reports the paper (OR semantics)', () => {
  assert.equal(matchesKeywords(item(), ['fairness']), true)
  assert.equal(matchesKeywords(item(), ['robustness']), true)
  assert.equal(matchesKeywords(item(), ['fairness', 'robustness']), true)
  assert.equal(matchesKeywords(item(), ['fairness', 'quantum']), true)
})

test('a paper without any keyword is out of scope', () => {
  assert.equal(matchesKeywords(item(), ['quantum']), false)
})

test('matching is case-insensitive across title, authors, and abstract', () => {
  assert.equal(matchesKeywords(item(), ['ADA']), true)
  assert.equal(matchesKeywords(item({ abstract: '' }), ['DISTRIBUTION']), false)
  assert.equal(matchesKeywords(item({ abstract: 'We study Robustness.' }), ['ROBUSTNESS']), true)
})

test('one keyword is a substring, not a word list', () => {
  assert.equal(matchesKeywords(item(), ['fairness in']), true)
  assert.equal(matchesKeywords(item(), ['fairness robustness']), false)
})

test('normalizeSource parses comma separated keywords', () => {
  const normalized = normalizeSource(
    { kind: 'feed', url: 'https://example.org/feed.xml', keywords: 'a, b c,,d' },
    { recentVolumes: -1 }, 0,
  )
  assert.deepEqual(normalized.source.keywords, ['a', 'b', 'c', 'd'])
})

test('normalizeSource keeps a keyword array as given', () => {
  const normalized = normalizeSource(
    { kind: 'feed', url: 'https://example.org/feed.xml', keywords: ['fairness', ''] },
    { recentVolumes: -1 }, 0,
  )
  assert.deepEqual(normalized.source.keywords, ['fairness'])
})

console.log(`sources unit: ${passed} test(s) passed`)
