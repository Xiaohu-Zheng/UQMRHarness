/** Public journal discovery and article feeds. No browser credentials are used. */
import { setTimeout as wait } from 'node:timers/promises'
import { fetchFollowing } from './http.js'
import { parseFeed, plainText } from './parse.js'
import { publicationDate } from './history.js'
import { SOURCE_PRESETS } from './source-presets.js'

const journals = SOURCE_PRESETS.filter(p => p.group === 'journals').map(p => p.entry)
const crossref = 'https://api.crossref.org/journals'
const alex = 'https://api.openalex.org'
const unique = values => [...new Set(values.filter(Boolean))]

/** Canonical ISSN, including its modulo-11 check digit. */
export function issn(value) {
  const code = String(value ?? '').toUpperCase().replace(/^ISSN\s*:?\s*/, '').replace(/[-\s]/g, '')
  if (!/^\d{7}[\dX]$/.test(code)) return null
  const sum = [...code].reduce((n, c, i) => n + (c === 'X' ? 10 : Number(c)) * (8 - i), 0)
  return sum % 11 ? null : code.slice(0, 4) + '-' + code.slice(4)
}

/** Preserve the ID of existing publisher feeds and derive endpoints only from validated identifiers. */
export function journalSource(entry, id, keywords) {
  const legacy = journals.find(p => p.url === entry.url && p.id === id)
  if (entry.kind !== 'journal') {
    if (!legacy || (entry.kind && entry.kind !== 'feed')) return null
    return { source: { ...legacy, title: entry.title || legacy.title, keywords } }
  }
  const codes = unique([entry.issn, ...(Array.isArray(entry.issns) ? entry.issns : [])].map(issn))
  const preset = journals.find(p => p.issns.includes(codes[0]))
  if (!issn(entry.issn) || typeof entry.title !== 'string' || !entry.title.trim()) return { error: id + ': invalid ISSN or journal title' }
  return { source: {
    kind: 'journal', id, title: entry.title.trim(), keywords,
    issn: preset?.issn ?? codes[0], issns: preset?.issns ?? codes,
    url: preset?.url ?? crossref + '/' + codes[0],
  } }
}

async function request(url, signal, fetcher = fetchFollowing) {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted()
    const r = await fetcher(url, { timeoutMs: 15000, signal })
    signal?.throwIfAborted()
    if (r.status === 200) return r.body
    if (attempt || !(r.status === 0 || r.status === 429 || r.status >= 500)) throw new Error(r.status ? 'HTTP ' + r.status : 'Network error')
    await wait(1200, undefined, { signal })
  }
}

export async function json(url, params, options) {
  const query = new URLSearchParams(params).toString()
  const body = await request(url + (query ? '?' + query : ''), options.signal, options.fetcher)
  try { return JSON.parse(body) } catch { throw new Error('Invalid metadata response') }
}

async function lookup(provider, query, code, options) {
  const oa = provider === 'OpenAlex'
  const path = oa ? alex + '/sources' : crossref
  const url = code ? path + (oa ? '/issn:' : '/') + code : path
  const params = code ? {} : oa ? { search: query, filter: 'type:journal', per_page: 10 } : { query: query.replaceAll('&', ' '), rows: 10 }
  const data = await json(url, params, options)
  const rows = code ? [oa ? data : data.message] : oa ? data.results : data.message?.items
  return rows.flatMap(row => {
    if (oa && row.type !== 'journal') return []
    const codes = unique([row.issn_l, ...(row.issn ?? row.ISSN ?? [])].map(issn))
    const title = plainText(oa ? row.display_name : row.title)
    if (!title || !codes.length || (code && !codes.includes(code))) return []
    return [{ title, issns: codes, publisher: plainText(row.host_organization_name ?? row.publisher), providers: [provider] }]
  })
}

/** Search both directories, collapsing print and electronic variants. */
export async function findJournals(text, options = {}) {
  const query = String(text ?? '').trim()
  const code = issn(query)
  if (query.length < 2 || query.length > 160 || (!code && /^(?:issn\s*:?\s*)?[\d\sX-]+$/i.test(query))) {
    return { items: [], invalid: true, errors: [] }
  }
  const errors = []
  const items = []
  const results = await Promise.all(['OpenAlex', 'Crossref'].map(async provider => {
    try { return await lookup(provider, query, code, options) }
    catch (error) {
      options.signal?.throwIfAborted()
      if (error.message !== 'HTTP 404') errors.push(provider + ' · ' + error.message)
      return []
    }
  }))
  for (const row of results.flat()) {
    const match = items.find(x => row.issns.some(n => x.issns.includes(n)))
    if (match) {
      match.providers = unique([...match.providers, ...row.providers])
      match.issns = unique([...match.issns, ...row.issns])
      match.publisher ||= row.publisher
    } else items.push(row)
  }
  for (const item of items) {
    const code = item.issns[0]
    item.entry = journalSource({ ...item, kind: 'journal', issn: code }, 'journal-' + code, []).source
  }
  return { items, errors }
}

const doiOf = value => {
  const doi = String(value ?? '').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').toLowerCase()
  return /^10\.\d{4,9}\/\S+$/.test(doi) ? doi : ''
}
const safeUrl = url => typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null
function day(parts) {
  return Array.isArray(parts) && parts.length === 3
    ? publicationDate({ publishedAt: parts.map(n => String(n).padStart(2, '0')).join('-') }) : null
}

function abstractText(index) {
  const words = []
  for (const [word, positions] of Object.entries(index ?? {})) {
    for (const i of positions) if (Number.isInteger(i) && i >= 0 && i < 1000) words[i] = word
  }
  return plainText(words.join(' '))
}

function article(row, oa) {
  const doi = doiOf(oa ? row.doi : row.DOI)
  const title = plainText(oa ? row.title : row.title?.[0])
  const url = doi ? 'https://doi.org/' + doi : safeUrl(row.primary_location?.landing_page_url) ?? safeUrl(row.id)
  if (!title || !url || /^(?:front cover|back cover|table of contents|editorial board)$/i.test(title)) return null
  const authors = oa ? (row.authorships ?? []).map(a => a.author?.display_name)
    : (row.author ?? []).map(a => a.name || [a.given, a.family].filter(Boolean).join(' '))
  const publishedAt = oa
    ? row.publication_date_precision === 'day' ? publicationDate({ publishedAt: row.publication_date }) : null
    : day(row['published-online']?.['date-parts']?.[0]) ?? day(row.published?.['date-parts']?.[0]) ?? day(row['published-print']?.['date-parts']?.[0])
  return {
    id: doi || safeUrl(row.id) || url, doi, title, url, publishedAt,
    authors: authors.filter(Boolean).join(', '),
    pages: oa ? unique([row.biblio?.first_page, row.biblio?.last_page]).join('-') : row.page ?? '',
    abstract: oa ? abstractText(row.abstract_inverted_index) : plainText(row.abstract),
    pdf: safeUrl(row.best_oa_location?.pdf_url),
  }
}

const titleKey = value => value.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')

/** Keep stable keys on refresh, including RSS entries indexed before the upgrade. */
export function mergeJournalItems(previous, incoming) {
  const ids = new Map(), dois = new Map(), titles = new Map(), updated = new Map()
  const remember = item => {
    ids.set(item.id, item)
    if (item.doi) dois.set(item.doi, item)
    const key = titleKey(item.title)
    if (key.length >= 20) titles.set(key, item)
  }
  for (const item of previous) remember(item)
  for (const item of incoming) {
    const name = titles.get(titleKey(item.title))
    const sameTitle = name && (!name.doi || !item.doi) && (!name.authors || !item.authors
      || titleKey(name.authors.split(',')[0]) === titleKey(item.authors.split(',')[0]))
    const old = ids.get(item.id) ?? dois.get(item.doi) ?? (sameTitle ? name : null)
    const merged = old ? { ...old } : { ...item }
    if (old) {
      for (const field of ['doi', 'authors', 'pages', 'abstract', 'pdf', 'url', 'publishedAt']) {
        if (!merged[field] && item[field]) merged[field] = item[field]
      }
      if (item.abstract?.length > (old.abstract?.length ?? 0)) merged.abstract = item.abstract
      if (item.publishedAt && item.publishedAt < merged.publishedAt) merged.publishedAt = item.publishedAt
      if (item.doi && !old.doi) merged.url = item.url
    }
    if (!merged.container) merged.container = item.container
    remember(merged)
    ids.set(item.id, merged)
    updated.set(merged.id, merged)
  }
  return [...updated.values()]
}

async function readPages(source, oa, start, end, options, items) {
  const url = oa ? alex + '/works' : crossref + '/' + source.issn + '/works'
  const size = 100
  let offset = 0
  const seen = new Set()
  for (;;) {
    const params = oa ? {
      filter: 'primary_location.source.issn:' + source.issn + ',type:article|review,from_publication_date:' + start + ',to_publication_date:' + end,
      select: 'id,doi,title,authorships,publication_date,publication_date_precision,best_oa_location,abstract_inverted_index,biblio,primary_location',
      per_page: size, page: 1 + offset / size, sort: 'publication_date:desc',
    } : {
      filter: 'type:journal-article,from-pub-date:' + start + ',until-pub-date:' + end,
      rows: size, offset, select: 'DOI,title,author,published-online,published-print,published,abstract,page,ISSN',
      sort: 'published', order: 'desc',
    }
    const data = await json(url, params, options)
    const rows = oa ? data.results : data.message?.items
    const total = oa ? data.meta?.count : data.message?.['total-results']
    if (!Array.isArray(rows) || !Number.isInteger(total)) throw new Error('Invalid result page')
    if (!offset && total > 10000 && start < end) {
      const mid = Math.floor((Date.parse(start) + Date.parse(end)) / 172800000) * 86400000
      await readPages(source, oa, start, new Date(mid).toISOString().slice(0, 10), options, items)
      await readPages(source, oa, new Date(mid + 86400000).toISOString().slice(0, 10), end, options, items)
      return
    }
    if (!rows.length && offset < total) throw new Error('Incomplete result page')
    const first = rows[0]?.id ?? rows[0]?.DOI
    if (first && seen.has(first)) throw new Error('Repeated result page')
    seen.add(first)
    for (const row of rows) {
      const paper = article(row, oa)
      if (paper) items.push(paper)
    }
    offset += rows.length
    if (offset >= total) return
    if (oa && offset % size) throw new Error('Incomplete result page')
  }
}

/** A provider failure leaves other providers and completed pages usable. */
export async function readJournal(source, documents, options) {
  const providers = ['Crossref', 'OpenAlex']
  if (journals.some(p => p.url === source.url)) providers.push('RSS')
  const results = await Promise.all(providers.map(async name => {
    const items = []
    const retryFrom = options.previousStatuses?.find(s => s.name === name)?.retryFrom
    const since = retryFrom && retryFrom < options.since ? retryFrom : options.since
    let error = null
    try {
      if (name === 'RSS') {
        const body = await request(source.url, options.signal, options.fetcher)
        if (!/<(?:rss|feed|rdf:RDF)\b/i.test(body)) throw new Error('Invalid feed')
        items.push(...parseFeed(body, source.url).filter(x => !/^(?:front cover|back cover|table of contents|editorial board)$/i.test(x.title)))
      } else {
        // Some registries know only the electronic or only the print ISSN.
        const codes = source.issns ?? [source.issn]
        for (const code of codes) {
          try {
            await readPages({ issn: code }, name === 'OpenAlex', since, options.today, options, items)
          } catch (e) {
            if (e.message !== 'HTTP 404' || items.length || code === codes.at(-1)) throw e
          }
          if (items.length) break
        }
      }
    } catch (e) {
      options.signal?.throwIfAborted()
      error = e.message
    }
    return { name, items, error, retryFrom: error ? since : null }
  }))
  const statuses = results.map(({ name, items, error, retryFrom }) => ({ name, count: items.length, error, retryFrom }))
  const errors = statuses.filter(p => p.error && (p.name !== 'RSS' || statuses.slice(0, 2).every(s => s.error))).map(p => source.id + ' · ' + p.name + ' · ' + p.error)
  const items = results.flatMap(p => p.items)
  return {
    items: items.length || statuses.some(s => !s.error) ? items.map(item => ({ ...item, container: source.title })) : null,
    errors, documents, statuses,
  }
}
