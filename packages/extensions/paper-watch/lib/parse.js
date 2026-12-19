/**
 * Document parsers for every supported source kind.
 *
 * Each parser is pure: it takes the document text (plus the URL it came from,
 * for resolving relative links) and returns plain records. Nothing here touches
 * the network or the state file, so every shape can be tested from a fixture.
 */

/** Named HTML entities the supported sites use. */
const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–',
  mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  middot: '·', laquo: '«', raquo: '»', copy: '©',
}

/**
 * Decode the entity references a document carries.
 *
 * PMLR's metadata is YAML, not HTML, but its scalar values do carry entity
 * escapes (`&amp;`, `&lt;`), so the same decoder serves both formats.
 * @param text - text with entity references.
 * @returns decoded text.
 */
export function decodeEntities(text) {
  return String(text).replace(/&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/gi, (match, entity) => {
    const key = String(entity).toLowerCase()
    if (key.startsWith('#x')) {
      const code = Number.parseInt(key.slice(2), 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : match
    }
    if (key.startsWith('#')) {
      const code = Number.parseInt(key.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : match
    }
    return Object.hasOwn(ENTITIES, key) ? ENTITIES[key] : match
  })
}

/**
 * Decode entities and strip tags from one HTML/XML fragment.
 *
 * Feeds commonly escape their HTML (`&lt;p&gt;…&lt;/p&gt;`), so the pass runs
 * twice: one decode can reveal markup that the first strip could not see.
 * @param html - fragment text.
 * @returns plain single-line text.
 */
export function plainText(html) {
  if (typeof html !== 'string' || html.length === 0) return ''
  const stripped = decodeEntities(html.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ''))
  // A second round only when the first decode exposed markup.
  const twice = /<[a-z!/]/i.test(stripped)
    ? decodeEntities(stripped.replace(/<[^>]*>/g, ''))
    : stripped
  return twice.replace(/\s+/g, ' ').trim()
}

/**
 * Resolve a possibly-relative link.
 * @param href - the raw href.
 * @param base - the document URL.
 * @returns an absolute URL, or null when it cannot be resolved.
 */
export function resolveLink(href, base) {
  if (typeof href !== 'string' || href.length === 0) return null
  try {
    const url = new URL(href, base)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    url.hash = ''
    return url.href
  } catch {
    return null
  }
}

/**
 * Read one key/value pair out of a citeproc-style YAML line.
 * @param raw - the value text.
 * @returns the decoded value.
 */
function yamlScalar(raw) {
  const value = raw.trim()
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return decodeEntities(value.slice(1, -1).replace(/''/g, "'"))
  }
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return decodeEntities(value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\'))
  }
  // A truncated document can leave one opening quote; drop it rather than
  // indexing a title that starts with punctuation that is not in the source.
  if (value.startsWith("'") || value.startsWith('"')) return decodeEntities(value.slice(1))
  return decodeEntities(value)
}

/**
 * Parse one PMLR volume's `assets/bib/citeproc.yaml`.
 *
 * The file is a YAML list of flat records. Only the fields this plugin indexes
 * are read (title, abstract, links, page range, id, published, authors); nested
 * structures such as `issued` are skipped rather than interpreted. Scalar values
 * are single-line in every volume observed, so a line scanner is sufficient and
 * cannot loop on unusual input.
 * @param text - the YAML document.
 * @param base - the volume URL, used to resolve relative links.
 * @returns paper records.
 */
export function parseCiteproc(text, base) {
  const papers = []
  let current = null
  let listKey = null

  const finish = () => {
    if (current === null) return
    const title = typeof current.title === 'string' ? current.title.trim() : ''
    if (title.length === 0) return
    const authors = Array.isArray(current.author)
      ? current.author
        .map((author) => [author.given, author.family].filter((part) => typeof part === 'string' && part.length > 0).join(' ').trim())
        .filter((name) => name.length > 0)
      : []
    const url = typeof current.URL === 'string' ? resolveLink(current.URL, base) : null
    const pdf = typeof current.PDF === 'string' ? resolveLink(current.PDF, base) : null
    const id = typeof current.id === 'string' && current.id.length > 0
      ? current.id
      : url !== null ? url.split('/').pop().replace(/\.html$/, '') : title
    const published = typeof current.published === 'string' ? current.published.slice(0, 10) : null
    papers.push({
      id,
      ...(current.DOI ? { doi: current.DOI } : {}),
      title,
      authors: authors.join(', '),
      pages: typeof current.page === 'string' ? current.page : '',
      abstract: typeof current.abstract === 'string' ? current.abstract : '',
      url,
      pdf,
      publishedAt: published !== null && /^\d{4}-\d{2}-\d{2}$/.test(published) ? published : null,
      container: typeof current['container-title'] === 'string' ? current['container-title'] : '',
    })
  }

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, '')
    if (line.length === 0 || line === '---' || line.startsWith('#')) continue

    const recordStart = /^-\s+([A-Za-z][\w-]*):\s?(.*)$/.exec(line)
    if (recordStart !== null) {
      finish()
      current = { [recordStart[1]]: yamlScalar(recordStart[2]) }
      listKey = null
      continue
    }
    if (current === null) continue

    const listItem = /^  -\s+([A-Za-z][\w-]*):\s?(.*)$/.exec(line)
    if (listItem !== null) {
      if (listKey !== null && Array.isArray(current[listKey])) {
        current[listKey].push({ [listItem[1]]: yamlScalar(listItem[2]) })
      }
      continue
    }

    const listField = /^    ([A-Za-z][\w-]*):\s?(.*)$/.exec(line)
    if (listField !== null) {
      if (listKey !== null && Array.isArray(current[listKey]) && current[listKey].length > 0) {
        const entry = current[listKey][current[listKey].length - 1]
        entry[listField[1]] = yamlScalar(listField[2])
      }
      continue
    }

    const emptyField = /^  ([A-Za-z][\w-]*):\s*$/.exec(line)
    if (emptyField !== null) {
      current[emptyField[1]] = []
      listKey = emptyField[1]
      continue
    }

    const field = /^  ([A-Za-z][\w-]*):\s?(.*)$/.exec(line)
    if (field !== null) {
      current[field[1]] = yamlScalar(field[2])
      listKey = null
    }
  }
  finish()
  // A few volumes (v184 lists every paper twice) repeat an entry verbatim. The
  // site is the authority on what it publishes, so the repeat is dropped rather
  // than indexed as a second paper with the same identity.
  return dedupeById(papers)
}

/**
 * Drop repeated records that share an item id, keeping the first.
 * @param papers - parsed records.
 * @returns records with unique ids.
 */
export function dedupeById(papers) {
  const seen = new Set()
  const unique = []
  for (const paper of papers) {
    if (seen.has(paper.id)) continue
    seen.add(paper.id)
    unique.push(paper)
  }
  return unique
}

/**
 * Parse one PMLR volume page (the HTML fallback when citeproc is unavailable).
 * @param html - the volume page.
 * @param base - the volume URL.
 * @returns paper records.
 */
export function parseVolumePage(html, base) {
  const marker = '<div class="paper">'
  const headings = []
  const headingPattern = /<h3[^>]*id="[^"]*"[^>]*>([\s\S]*?)<\/h3>/g
  let heading
  while ((heading = headingPattern.exec(html)) !== null) {
    headings.push({ index: heading.index, text: plainText(heading[1]) })
  }
  const footer = html.lastIndexOf('<footer')
  const limit = footer === -1 ? html.length : footer

  const papers = []
  let cursor = 0
  let headingCursor = 0
  let section = ''
  while (cursor < limit) {
    const start = html.indexOf(marker, cursor)
    if (start === -1 || start >= limit) break
    while (headingCursor < headings.length && headings[headingCursor].index < start) {
      section = headings[headingCursor].text
      headingCursor += 1
    }
    const next = html.indexOf(marker, start + marker.length)
    const end = next === -1 || next > limit ? limit : next
    const block = html.slice(start + marker.length, end)

    const title = plainText(matchGroup(block, /<p class="title">([\s\S]*?)<\/p>/))
    if (title.length > 0) {
      const abs = resolveLink(matchGroup(block, /<a href="([^"]+\.html)"[^>]*>abs<\/a>/), base)
      const info = plainText(matchGroup(block, /<span class="info">([\s\S]*?)<\/span>/))
      const pages = /PMLR\s+\d+:([0-9]+(?:[–-][0-9]+)?)/.exec(info)
      papers.push({
        id: abs === null ? `title:${title}` : abs.split('/').pop().replace(/\.html$/, ''),
        title,
        authors: plainText(matchGroup(block, /<span class="authors">([\s\S]*?)<\/span>/)),
        pages: pages === null ? '' : pages[1],
        abstract: '',
        url: abs,
        pdf: resolveLink(matchGroup(block, /<a href="([^"]+\.pdf)"[^>]*>Download PDF<\/a>/), base),
        publishedAt: null,
        container: section,
      })
    }
    cursor = end
  }
  return dedupeById(papers)
}

/**
 * First capture group of a pattern.
 * @param text - subject.
 * @param pattern - global-free regular expression.
 * @returns the captured value, or an empty string.
 */
function matchGroup(text, pattern) {
  const match = pattern.exec(text)
  return match === null ? '' : (match[1] ?? '')
}

/**
 * Parse the PMLR site index into its volume list.
 *
 * The site publishes two series: numbered volumes (`v350`) and the reissue series
 * (`r16`, older proceedings republished). A reissue has no number, so it carries
 * `number: null` and `series: 'reissue'`; a sweep that selects "every volume" must
 * include both, or the reissue papers are silently missing from the index.
 * @param html - the index page.
 * @returns volume records: id, series, number, title, url.
 */
export function parseVolumeIndex(html) {
  const volumes = []
  const seen = new Set()
  const pattern = /<li><a href="(v\d+|r\d+)"><b>Volume\s+([^<]+)<\/b><\/a>([^<]*)<\/li>/g
  let match
  while ((match = pattern.exec(html)) !== null) {
    const id = match[1]
    if (seen.has(id)) continue
    seen.add(id)
    const numbered = /^v(\d+)$/.exec(id)
    const reissue = /^r(\d+)$/.exec(id)
    volumes.push({
      id,
      series: reissue === null ? 'volume' : 'reissue',
      number: numbered === null ? null : Number(numbered[1]),
      // A reissue's own sequence number, used to order that series.
      reissueNumber: reissue === null ? null : Number(reissue[1]),
      title: plainText(match[3]),
      url: `https://proceedings.mlr.press/${id}/`,
    })
  }
  return volumes
}

/**
 * Extract the Jekyll build stamp a PMLR page prints.
 * @param html - a page.
 * @returns the compile time, or null.
 */
export function parseCompiledAt(html) {
  const match = /This site last compiled\s+([^<]+)/.exec(html)
  return match === null ? null : match[1].trim() || null
}

/**
 * Parse one RSS 2.0 or Atom document into item records.
 *
 * Only the element set every feed dialect shares is read: title, a link,
 * description/summary/content, and a date. Unsupported dialects degrade to fewer
 * fields rather than failing, and an item without any link is dropped because it
 * cannot be opened.
 * @param text - the feed document.
 * @param base - the feed URL, used to resolve relative item links.
 * @returns item records.
 */
export function parseFeed(text, base) {
  const items = []
  const records = String(text).match(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>/gi) ?? []
  for (const record of records) {
    const isAtom = /^<entry/i.test(record)
    const title = plainText(matchGroup(record, /<title[^>]*>([\s\S]*?)<\/title>/i))
    // RSS puts the URL in the element text; Atom puts it in a rel-less href.
    const linkHref = isAtom
      ? matchGroup(record, /<link\b[^>]*?href="([^"]+)"[^>]*>/i)
      : plainText(matchGroup(record, /<link[^>]*>([\s\S]*?)<\/link>/i))
    const url = resolveLink(linkHref || matchGroup(record, /<guid[^>]*>([\s\S]*?)<\/guid>/i), base)
    if (url === null) continue
    const summaryHtml = matchGroup(record, isAtom
      ? /<(?:summary|content)[^>]*>([\s\S]*?)<\/(?:summary|content)>/i
      : /<description[^>]*>([\s\S]*?)<\/description>/i)
    // Atom updated is a revision date, even when it precedes published.
    const date = plainText(matchGroup(record, isAtom
      ? /<published\b[^>]*>([\s\S]*?)<\/published>/i
      : /<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i))
    const id = plainText(matchGroup(record, isAtom ? /<id[^>]*>([\s\S]*?)<\/id>/i : /<guid[^>]*>([\s\S]*?)<\/guid>/i)) || url
    const doi = plainText(matchGroup(record, /<(?:prism:|dc:)?doi\b[^>]*>([\s\S]*?)<\/(?:prism:|dc:)?doi>/i))
    items.push({
      id,
      ...(doi ? { doi } : {}),
      title: title.length > 0 ? title : url,
      authors: isAtom
        ? [...record.matchAll(/<author\b[^>]*>[\s\S]*?<name\b[^>]*>([\s\S]*?)<\/name>/gi)].map(m => plainText(m[1])).join(', ')
        : plainText(matchGroup(record, /<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i)),
      pages: '',
      abstract: plainText(summaryHtml).slice(0, 2000),
      url,
      pdf: null,
      publishedAt: parseDate(date),
      container: '',
    })
  }
  return items
}

/**
 * Normalize a feed date into `YYYY-MM-DD`.
 * @param value - RFC 822, ISO 8601, or a bare date.
 * @returns the date, or null.
 */
export function parseDate(value) {
  const text = String(value ?? '').trim()
  if (text.length === 0) return null
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(text)
  if (iso !== null) return iso[1]
  const time = Date.parse(text)
  if (Number.isNaN(time)) return null
  return new Date(time).toISOString().slice(0, 10)
}

/**
 * Extract the links of one listing page, keeping those the source's pattern accepts.
 *
 * This is the adapter for announcement pages that are neither a feed nor a known
 * proceedings layout: the page lists one anchor per item, and the source
 * configures which hrefs count (`hrefPattern`) and optionally which anchor text
 * counts (`titlePattern`).
 * @param html - the listing page.
 * @param base - the page URL, used to resolve relative links and as record base.
 * @param options - `hrefPattern` and `titlePattern` regular expressions.
 * @returns item records.
 */
export function parseListing(html, base, options = {}) {
  const hrefPattern = options.hrefPattern instanceof RegExp ? options.hrefPattern : undefined
  const titlePattern = options.titlePattern instanceof RegExp ? options.titlePattern : undefined
  const seen = new Set()
  const items = []
  const anchors = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi
  let anchor
  while ((anchor = anchors.exec(html)) !== null) {
    const attributes = anchor[1] ?? ''
    const href = matchGroup(attributes, /\bhref\s*=\s*"([^"]*)"/i) || matchGroup(attributes, /\bhref\s*=\s*'([^']*)'/i)
    const url = resolveLink(href, base)
    if (url === null || seen.has(url)) continue
    if (hrefPattern !== undefined && !hrefPattern.test(url)) continue
    const title = plainText(anchor[2] ?? '')
    if (title.length < 3) continue
    if (titlePattern !== undefined && !titlePattern.test(title)) continue
    seen.add(url)
    items.push({
      id: url,
      title,
      authors: '',
      pages: '',
      abstract: '',
      url,
      pdf: null,
      publishedAt: null,
      container: '',
    })
  }
  return items
}
