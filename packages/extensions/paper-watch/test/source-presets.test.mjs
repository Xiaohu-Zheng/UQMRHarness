import assert from 'node:assert/strict'
import test from 'node:test'
import { SOURCE_PRESETS } from '../lib/source-presets.js'
import { normalizeSource } from '../lib/sources.js'
import { parseFeed } from '../lib/parse.js'

test('every preset is a valid, unique source configuration', () => {
  const ids = new Set()
  const urls = new Set()
  for (const [i, preset] of SOURCE_PRESETS.entries()) {
    const { entry } = preset
    const result = normalizeSource(entry, { recentVolumes: -1, volumes: [] }, i)
    assert.ok(result.source, result.error)
    assert.ok(!ids.has(entry.id))
    assert.ok(!urls.has(entry.url))
    ids.add(entry.id)
    urls.add(entry.url)
    assert.equal(new URL(entry.url).protocol, 'https:')
    if (preset.group === 'journals') assert.equal(result.source.issns.length, 2)
  }
  assert.equal(SOURCE_PRESETS.filter(p => p.entry.kind === 'journal').length, 3)
})

test('conference readers are restricted to known catalogs', () => {
  assert.match(normalizeSource({ kind: 'conference', url: 'https://example.org/' }, {}, 0).error, /unknown conference/)
})

test('RSS creator metadata is available to search', () => {
  const feed = '<rss><channel><item><title>Model</title><link>https://example.org/p</link>'
    + '<dc:creator><![CDATA[Ada Smith]]></dc:creator><description>Summary</description></item></channel></rss>'
  assert.equal(parseFeed(feed, 'https://example.org/')[0].authors, 'Ada Smith')
})
