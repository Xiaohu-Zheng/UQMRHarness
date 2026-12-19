/** Read public metadata only from fixed API hosts. Never return a request URL on failure. */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { pluginDataDir } from './store.js'
import { webUrl } from './pdf.js'

const contact = () => path.join(pluginDataDir(), 'unpaywall-contact.txt')
const validContact = email => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)

export async function readContact() {
  const email = await fs.readFile(contact(), 'utf8').catch(() => '')
  return validContact(email) ? email : ''
}

export async function setContact(email) {
  if (email === '') {
    await fs.rm(contact(), { force: true })
    return true
  }
  if (!validContact(email)) return false
  await fs.mkdir(pluginDataDir(), { recursive: true })
  const temp = contact() + '.' + randomUUID()
  await fs.writeFile(temp, email, { flag: 'wx', mode: 0o600 })
  try { await fs.rename(temp, contact()) } finally { await fs.rm(temp, { force: true }) }
  return true
}

export function paperDoi(doc) {
  for (const value of [doc.doi, doc.link, doc.sourceRef?.split('\0').at(-1)]) {
    if (typeof value !== 'string') continue
    const doi = /(?:^|doi:|doi\.org\/|\/doi\/(?:abs\/|full\/)?|\/(?:article|chapter)\/)(10\.\d{4,9}\/[^\s?#]+)/i.exec(value)?.[1]
    if (doi && doi.length <= 512) return doi.toLowerCase()
  }
  return ''
}

async function metadata(url, signal) {
  const deadline = AbortSignal.timeout(12000)
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    headers: { accept: 'application/json', 'user-agent': 'UQMRHarness/1.0' }, redirect: 'error', credentials: 'omit' })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > 4 * 1024 * 1024) throw new Error('Metadata too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}

export async function openCopies(doc, signal, get = metadata) {
  const doi = paperDoi(doc)
  if (!doi) return []
  const email = await readContact()
  if (!email) return []
  try {
    const data = await get('https://api.unpaywall.org/v2/' + doi.split('/').map(encodeURIComponent).join('/') + '?' + new URLSearchParams({ email }), signal)
    if (!data.is_oa || data.doi?.toLowerCase() !== doi) return []
    const urls = [data.best_oa_location, ...(data.oa_locations ?? [])].map(x => webUrl(x?.url_for_pdf))
    return [...new Set(urls.filter(url => url.startsWith('https://')))]
  } catch {
    // A failed public lookup must not break direct downloads or expose the contact address.
    return []
  }
}

const workId = url => /^https:\/\/openalex\.org\/(W\d+)$/i.exec(url)?.[1]
const titleKey = text => String(text).normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
const fields = 'id,title,doi,publication_year,cited_by_count,primary_location,authorships'
const api = 'https://api.openalex.org/works'
const brief = work => ({
  id: workId(work.id), title: work.title, year: work.publication_year, count: work.cited_by_count ?? 0,
  venue: work.primary_location?.source?.display_name ?? '',
  authors: (work.authorships ?? []).map(a => a.author?.display_name).filter(Boolean),
  url: webUrl(work.doi) || webUrl(work.id),
})

/** Resolve only an exact DOI, or a single exact title when no identifier exists. */
export async function literature(doc, get = metadata) {
  const doi = paperDoi(doc)
  const select = fields + ',counts_by_year,referenced_works,related_works'
  const params = doi ? { filter: 'doi:' + doi } : { 'filter': 'title.search:' + doc.title, per_page: 10 }
  const result = await get(api + '?' + new URLSearchParams({ ...params, select }))
  const matches = result.results.filter(row => workId(row.id) && (doi
    ? paperDoi(row) === doi : titleKey(row.title) === titleKey(doc.title)))
  if (matches.length !== 1) return { missing: true }
  const work = matches[0]
  const id = workId(work.id)
  const references = (work.referenced_works ?? []).map(workId).filter(Boolean)
  const related = (work.related_works ?? []).map(workId).filter(Boolean).slice(0, 20)
  const ids = [...new Set([...references.slice(0, 20), ...related])].filter(n => n !== id)
  const failed = []
  const list = async (filter, extra) => {
    const data = await get(api + '?' + new URLSearchParams({ filter, select: fields, per_page: 50, ...extra }))
    return data.results.filter(row => workId(row.id) && row.title).map(brief)
  }
  const [nodes, citing] = await Promise.all([
    ids.length ? list('openalex:' + ids.join('|')).catch(() => { failed.push('nodes'); return [] }) : [],
    work.cited_by_count ? list('cites:' + id, { sort: 'cited_by_count:desc', per_page: 20 })
      .catch(() => { failed.push('citing'); return [] }) : [],
  ])
  const byId = new Map(nodes.map(row => [row.id, row]))
  const rows = keys => keys.map(key => byId.get(key)).filter(Boolean)
  const known = new Set([...references, ...citing.map(p => p.id), id])
  return {
    paper: brief(work), referenceCount: references.length, failed,
    years: (work.counts_by_year ?? []).map(r => ({ year: r.year, count: r.cited_by_count })).sort((a, b) => a.year - b.year),
    references: rows(references.slice(0, 20)), citing, related: rows(related.filter(key => !known.has(key))),
  }
}
