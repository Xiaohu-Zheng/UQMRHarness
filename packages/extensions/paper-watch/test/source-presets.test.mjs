import assert from 'node:assert/strict'
import test from 'node:test'
import { SOURCE_PRESETS } from '../lib/source-presets.js'
import { normalizeSource } from '../lib/sources.js'
import { parseFeed, parseListing } from '../lib/parse.js'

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
    if (preset.accessUrl) assert.equal(new URL(preset.accessUrl).protocol, 'https:')
  }
  assert.equal(SOURCE_PRESETS.filter(p => p.accessUrl).length, 3)
})

test('the CVPR rule accepts papers and excludes navigation and supplements', () => {
  const entry = SOURCE_PRESETS.find(p => p.entry.id === 'cvpr-2026').entry
  const { source } = normalizeSource(entry, {}, 0)
  const html = '<a href="/content/CVPR2026/html/Test_paper.html">Paper title</a>'
    + '<a href="/content/CVPR2026/html/Test_supplemental.html">Supplement</a>'
    + '<a href="/CVPR2026">Home page</a>'
  assert.deepEqual(parseListing(html, entry.url, source).map(p => p.title), ['Paper title'])
})

test('RSS creator metadata is available to search', () => {
  const feed = '<rss><channel><item><title>Model</title><link>https://example.org/p</link>'
    + '<dc:creator><![CDATA[Ada Smith]]></dc:creator><description>Summary</description></item></channel></rss>'
  assert.equal(parseFeed(feed, 'https://example.org/')[0].authors, 'Ada Smith')
})
