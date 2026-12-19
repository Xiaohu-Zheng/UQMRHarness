/** DBLP venue search and year-scoped bibliography, with dated metadata by DOI. */
import { json as metadata, mergeJournalItems } from './journals.js'
import { publicationDate } from './history.js'
import { plainText } from './parse.js'

const api = 'https://api.dblp.org/v1/search/'
const streamPattern = /^(conf|journals)\/[a-z0-9_.-]+$/i

export function dblpSource(stream, title, keywords = []) {
  if (typeof stream !== 'string' || !streamPattern.test(stream) || stream.endsWith('/..') || stream.endsWith('/.')) return null
  return { id: 'dblp-' + stream.replace('/', '-'), kind: 'dblp', stream, keywords,
    title: plainText(title) || stream, url: 'https://dblp.org/db/' + stream + '/index.html' }
}

async function page(kind, q, f, h, options) {
  const data = await metadata(api + kind + '/api', { q, format: 'json', h, f, app: 'UQMRHarness' }, options)
  const hits = data?.result?.hits
  const total = Number(hits?.['@total'])
  if (!Number.isSafeInteger(total) || (total > f && !hits.hit?.length) || Number(hits['@first']) !== f) throw new Error('Incomplete DBLP page')
  return { total, rows: (hits.hit ?? []).map(hit => hit.info) }
}

export async function findDblp(query, options = {}) {
  const q = query?.trim()
  if (!q || q.length > 120) return { items: [], invalid: true }
  try {
    const { rows } = await page('venue', q, 0, 50, options)
    const items = []
    for (const row of rows) {
      const stream = /^https:\/\/dblp\.org\/db\/((?:conf|journals)\/[^/]+)\/(?:index\.html)?$/.exec(row.url)?.[1]
      const entry = stream && dblpSource(stream, row.venue)
      if (entry && !items.some(i => i.entry.id === entry.id)) items.push({ entry, label: row.acronym || stream })
    }
    return { items }
  } catch (error) {
    return { items: [], failed: true, errors: ['DBLP · ' + error.message] }
  }
}

function paper(row, stream) {
  if (!row.key?.startsWith(stream + '/') || !['Conference and Workshop Papers', 'Journal Articles'].includes(row.type)) return null
  const doi = /^10\.\d{4,9}\/\S+$/i.test(row.doi) ? row.doi.toLowerCase() : ''
  const names = row.authors?.author ?? []
  return {
    id: row.key, doi, title: plainText(row.title),
    authors: [names].flat().map(a => plainText(a.text ?? a).replace(/ \d{4}$/, '')).join(', '),
    pages: row.pages ?? '', container: [row.venue, row.year].flat().join(' '),
    url: doi ? 'https://doi.org/' + doi : 'https://dblp.org/rec/' + row.key,
    publishedAt: null, abstract: '', pdf: null,
  }
}

export async function readDblp(source, documents, options) {
  const items = [], errors = []
  const fail = (name, error) => {
    options.signal?.throwIfAborted()
    errors.push(source.id + ' · ' + name + ' · ' + error.message)
  }
  for (let year = Number(options.today.slice(0, 4)); year >= Number(options.since.slice(0, 4)); year--) {
    try {
      let offset = 0
      do {
        const { total, rows } = await page('publ', 'stream:streams/' + source.stream + ': year:' + year + ':', offset, 500, options)
        for (const row of rows) {
          const item = paper(row, source.stream)
          if (item) items.push(item)
        }
        offset += rows.length
        if (offset >= total) break
      } while (true)
    } catch (error) { fail('DBLP', error); break }
  }
  const merged = mergeJournalItems(options.previousPapers ?? [], items)
  const missing = new Map(merged.filter(p => !p.publishedAt && p.doi && !p.doi.includes('|')).map(p => [p.doi, p]))
  const keys = [...missing.keys()]
  for (let i = 0; i < keys.length;) {
    const batch = []
    while (i < keys.length && batch.length < 40) {
      const key = keys[i]
      if (batch.length && encodeURIComponent(batch.join('|') + '|' + key).length > 1700) break
      i++
      if (encodeURIComponent(key).length < 1700) batch.push(key)
    }
    if (!batch.length) continue
    try {
      const data = await metadata('https://api.openalex.org/works', {
        filter: 'doi:' + batch.join('|'), per_page: 100, select: 'doi,publication_date,publication_date_precision,best_oa_location',
      }, options)
      for (const work of data.results) {
        const item = missing.get(work.doi?.toLowerCase().replace(/^https:\/\/doi\.org\//, ''))
        if (!item) continue
        if (work.publication_date_precision === 'day') item.publishedAt = publicationDate({ publishedAt: work.publication_date })
        const pdf = work.best_oa_location?.pdf_url
        if (/^https:\/\//i.test(pdf)) item.pdf = pdf
      }
    } catch (error) { fail('OpenAlex', error); break }
  }
  return { items: errors.length && !merged.length ? null : merged, errors, documents }
}
