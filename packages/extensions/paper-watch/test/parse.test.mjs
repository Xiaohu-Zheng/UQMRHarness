/**
 * Unit tests for the document parsers. Fixtures are inline so the suite runs
 * offline and pins every shape the watch depends on.
 */
import assert from 'node:assert/strict'
import {
  parseCiteproc, parseCompiledAt, parseDate, parseFeed, parseListing, parseVolumeIndex, parseVolumePage, plainText, resolveLink,
} from '../lib/parse.js'

let passed = 0
function test(name, body) {
  body()
  passed += 1
  console.log(`ok ${name}`)
}

test('plainText decodes entities and strips tags', () => {
  assert.equal(plainText('<p>Fair &amp; Balanced</p>'), 'Fair & Balanced')
  assert.equal(plainText('Caf&#233; &#x2014; na&#239;ve'), 'Café — naïve')
  assert.equal(plainText('  spaced\n\n  out  '), 'spaced out')
  assert.equal(plainText(''), '')
})

test('resolveLink resolves relative hrefs and rejects non-http schemes', () => {
  assert.equal(resolveLink('v350/', 'https://proceedings.mlr.press/'), 'https://proceedings.mlr.press/v350/')
  assert.equal(resolveLink('./a.html', 'https://example.org/x/y/'), 'https://example.org/x/y/a.html')
  assert.equal(resolveLink('javascript:void(0)', 'https://example.org/'), null)
  assert.equal(resolveLink('', 'https://example.org/'), null)
  assert.equal(resolveLink('#frag', 'https://example.org/page'), 'https://example.org/page')
})

test('parseVolumeIndex reads the PMLR index list', () => {
  const html = `<ul>
  <li><a href="v350"><b>Volume 350</b></a> Proceedings of ECAF 2026</li>
  <li><a href="v348"><b>Volume 348</b></a> Proceedings of UK AI 2026</li>
  <li><a href="r16"><b>Volume R16</b></a> Proceedings of UAI 2018</li>
</ul>`
  const volumes = parseVolumeIndex(html)
  assert.equal(volumes.length, 3)
  assert.deepEqual(volumes[0], {
    id: 'v350', series: 'volume', number: 350, reissueNumber: null,
    title: 'Proceedings of ECAF 2026', url: 'https://proceedings.mlr.press/v350/',
  })
  // The reissue series has no volume number; a full sweep must still include it.
  assert.deepEqual(volumes[2], {
    id: 'r16', series: 'reissue', number: null, reissueNumber: 16,
    title: 'Proceedings of UAI 2018', url: 'https://proceedings.mlr.press/r16/',
  })
})

test('parseCompiledAt reads the build stamp', () => {
  assert.equal(parseCompiledAt('<p>This site last compiled Mon, 30 Nov 2026 07:02:49 +0000</p>'), 'Mon, 30 Nov 2026 07:02:49 +0000')
  assert.equal(parseCompiledAt('<p>no stamp</p>'), null)
})

test('parseVolumePage reads a volume page into papers', () => {
  const html = `<h3 id="Full paper">Full Papers</h3>
<div class="paper">
  <p class="title">A Fair Paper</p>
  <p class="details">
    <span class="authors">Ada Lovelace,&nbsp;Alan Turing</span>;
    <span class="info"><i>Proceedings of Demo</i>, PMLR 350:8-23</span>
  </p>
  <p class="links">
    [<a href="https://proceedings.mlr.press/v350/lovelace26a.html">abs</a>][<a href="https://example.org/lovelace26a.pdf" target="_blank">Download PDF</a>]</p>
</div>
<footer>end</footer>`
  const papers = parseVolumePage(html, 'https://proceedings.mlr.press/v350/')
  assert.equal(papers.length, 1)
  assert.equal(papers[0].id, 'lovelace26a')
  assert.equal(papers[0].title, 'A Fair Paper')
  assert.equal(papers[0].authors, 'Ada Lovelace, Alan Turing')
  assert.equal(papers[0].pages, '8-23')
  assert.equal(papers[0].url, 'https://proceedings.mlr.press/v350/lovelace26a.html')
  assert.equal(papers[0].pdf, 'https://example.org/lovelace26a.pdf')
  assert.equal(papers[0].abstract, '')
  assert.equal(papers[0].container, 'Full Papers')
})

test('parseCiteproc reads titles, authors, abstracts, and dates', () => {
  const yaml = `
- title: 'Fair &amp; Balanced'
  abstract: 'We study fairness. It''s complicated.'
  volume: 350
  URL: https://proceedings.mlr.press/v350/demo26a.html
  PDF: https://proceedings.mlr.press/v350/demo26a.pdf
  page: 8-23
  author:
  - given: Ada
    family: Lovelace
  - given: Alan
    family: Turing
  editor:
  - given: Tijl
    family: De Bie
  issued:
    date-parts:
      - 2026
  published: 2026-09-30 00:00:00 +0000
- title: 'Second Paper'
  URL: https://proceedings.mlr.press/v350/second26a.html
  id: second26a
  published: 2026-10-01 00:00:00 +0000
`
  const papers = parseCiteproc(yaml, 'https://proceedings.mlr.press/v350/')
  assert.equal(papers.length, 2)
  assert.equal(papers[0].title, 'Fair & Balanced'.replace('&amp;', '&'))
  assert.equal(papers[0].authors, 'Ada Lovelace, Alan Turing')
  assert.equal(papers[0].abstract, "We study fairness. It's complicated.")
  assert.equal(papers[0].pages, '8-23')
  assert.equal(papers[0].id, 'demo26a')
  assert.equal(papers[0].publishedAt, '2026-09-30')
  assert.equal(papers[0].pdf, 'https://proceedings.mlr.press/v350/demo26a.pdf')
  assert.equal(papers[1].id, 'second26a')
  assert.equal(papers[1].authors, '')
  assert.equal(papers[1].publishedAt, '2026-10-01')
})

test('parseCiteproc tolerates a truncated or unrelated document', () => {
  assert.deepEqual(parseCiteproc('', 'https://example.org/'), [])
  assert.deepEqual(parseCiteproc('not yaml at all', 'https://example.org/'), [])
  const partial = parseCiteproc('- title: "Unclosed\n  abstract: no closing quote', 'https://example.org/')
  assert.equal(partial.length, 1)
  assert.equal(partial[0].title, 'Unclosed')
})

test('parseFeed reads RSS 2.0 items', () => {
  const rss = `<?xml version="1.0"?><rss version="2.0"><channel>
  <title>Feed</title>
  <item><title>First &amp; Foremost</title><link>https://example.org/a</link>
    <description>&lt;p&gt;An abstract.&lt;/p&gt;</description><pubDate>Tue, 01 Dec 2026 00:00:00 +0000</pubDate>
    <guid>https://example.org/a</guid></item>
  <item><title>Second</title><link>https://example.org/b</link><guid>b-2</guid></item>
  <item><title>No link</title></item>
</channel></rss>`
  const items = parseFeed(rss, 'https://example.org/feed.xml')
  assert.equal(items.length, 2)
  assert.equal(items[0].title, 'First & Foremost')
  assert.equal(items[0].url, 'https://example.org/a')
  assert.equal(items[0].abstract, 'An abstract.')
  assert.equal(items[0].publishedAt, '2026-12-01')
  assert.equal(items[1].id, 'b-2')
  assert.equal(items[1].publishedAt, null)
})

test('parseFeed reads Atom entries', () => {
  const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
  <entry><title>Atom Paper</title><link rel="alternate" href="https://example.org/atom-1"/>
    <id>urn:atom-1</id><summary>A summary</summary><updated>2026-12-10T10:00:00Z</updated><published>2026-11-30T10:00:00Z</published></entry>
</feed>`
  const items = parseFeed(atom, 'https://example.org/atom.xml')
  assert.equal(items.length, 1)
  assert.equal(items[0].title, 'Atom Paper')
  assert.equal(items[0].url, 'https://example.org/atom-1')
  assert.equal(items[0].id, 'urn:atom-1')
  assert.equal(items[0].publishedAt, '2026-11-30')
  assert.equal(parseFeed(atom.replace(/<published>.*?<\/published>/, ''), 'https://example.org/')[0].publishedAt, null)
})

test('parseFeed returns nothing for a document without records', () => {
  assert.deepEqual(parseFeed('<rss><channel><title>x</title></channel></rss>', 'https://example.org/'), [])
})

test('parseListing keeps only anchors the source accepts', () => {
  const html = `<ul>
  <li><a href="/papers/alpha.html">Alpha Paper</a></li>
  <li><a href="/papers/beta.html">Beta Paper</a></li>
  <li><a href="/about.html">About</a></li>
  <li><a href="/papers/alpha.html">Alpha duplicate</a></li>
</ul>`
  const items = parseListing(html, 'https://example.org/list/', {
    hrefPattern: /\/papers\/[^/]+\.html$/,
  })
  assert.equal(items.length, 2)
  assert.equal(items[0].url, 'https://example.org/papers/alpha.html')
  assert.equal(items[0].title, 'Alpha Paper')
  assert.equal(items[1].title, 'Beta Paper')
})

test('parseListing honours a title pattern', () => {
  const html = '<a href="/a">Paper: One</a><a href="/b">News</a>'
  const items = parseListing(html, 'https://example.org/', { titlePattern: /^Paper:/ })
  assert.equal(items.length, 1)
  assert.equal(items[0].title, 'Paper: One')
})

test('parseDate normalizes the shapes feeds use', () => {
  assert.equal(parseDate('Tue, 01 Dec 2026 00:00:00 +0000'), '2026-12-01')
  assert.equal(parseDate('2026-11-30T10:00:00Z'), '2026-11-30')
  assert.equal(parseDate('2026-09-30'), '2026-09-30')
  assert.equal(parseDate('not a date'), null)
  assert.equal(parseDate(''), null)
})

test('a PMLR paper id is unique only within its volume', () => {
  // v350 and v340 both publish a `banerjee26a`; the sweep must keep both by
  // qualifying each id with its volume, or one silently replaces the other.
  const v350 = parseCiteproc("- title: 'Judicial Analytics'\n  URL: https://proceedings.mlr.press/v350/banerjee26a.html\n  id: banerjee26a", 'https://proceedings.mlr.press/v350/')
  const v340 = parseCiteproc("- title: 'ReXavatars'\n  URL: https://proceedings.mlr.press/v340/banerjee26a.html\n  id: banerjee26a", 'https://proceedings.mlr.press/v340/')
  assert.equal(v350[0].id, v340[0].id)
  assert.notEqual(v350[0].url, v340[0].url)
  // Qualification happens when a volume's items enter the sweep, so the queue
  // the index sees has two distinct ids.
  const qualified = [...v350.map((paper) => `v350/${paper.id}`), ...v340.map((paper) => `v340/${paper.id}`)]
  assert.equal(new Set(qualified).size, 2)
})

test('parseCiteproc drops an entry the site repeats verbatim', () => {
  // v184 lists every paper twice; the index must hold it once.
  const yaml = `
- title: 'Repeated Paper'
  id: yuan22a
  URL: https://proceedings.mlr.press/v184/yuan22a.html
  published: 2022-08-01 00:00:00 +0000
- title: 'Repeated Paper'
  id: yuan22a
  URL: https://proceedings.mlr.press/v184/yuan22a.html
  published: 2022-08-01 00:00:00 +0000
- title: 'Other Paper'
  id: other22a
  URL: https://proceedings.mlr.press/v184/other22a.html
`
  const papers = parseCiteproc(yaml, 'https://proceedings.mlr.press/v184/')
  assert.equal(papers.length, 2)
  assert.deepEqual(papers.map((paper) => paper.id), ['yuan22a', 'other22a'])
})

console.log(`\n${passed} parser tests passed`)
