/** Discover CVF proceedings from its public index and workshop menus. */
import { createHash } from 'node:crypto'
import { fetchFollowing } from './http.js'
import { plainText, resolveLink } from './parse.js'

export const cvfUrl = 'https://openaccess.thecvf.com/'
const links = html => [...html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]

/** Read public edition and workshop descriptors from the CVF index. */
export function cvfIndex(html) {
  const rows = new Map()
  for (const [, href] of links(html)) {
    const url = resolveLink(href, cvfUrl)
    if (!url?.startsWith(cvfUrl)) continue
    const path = new URL(url).pathname
    const match = /^\/(CVPR|ICCV|WACV|ACCV)(20\d{2})(?:_(findings|demos|workshops)(?:\/menu)?)?(\.py)?\/?$/.exec(path)
    if (!match) continue
    const [, series, year, track = 'main', legacy] = match
    const key = series + ':' + track
    rows.set(key + ':' + year, { series, year, track, key, url: cvfUrl + series + year
      + (track === 'main' ? (legacy || '?day=all')
        : track === 'workshops' ? '_workshops/menu' + (legacy || '') : '_' + track + '?day=all') })
  }
  return [...rows.values()]
}

/** Extract individual workshop links from one edition's menu. */
export function cvfWorkshops(html, edition) {
  const rows = new Map()
  const prefix = '/' + edition.series + edition.year + '_workshops/'
  for (const [, href, text] of links(html)) {
    const url = resolveLink(href, edition.url)
    if (!url || !url.startsWith(cvfUrl)) continue
    const path = new URL(url).pathname
    if (!path.startsWith(prefix)) continue
    const slug = path.slice(prefix.length)
    const legacy = new RegExp('^' + edition.series + edition.year + '_(w\\d+)\\.py$').exec(slug)
    if (legacy) {
      const name = plainText(text) || slug
      const identity = createHash('sha256').update(name.toLowerCase()).digest('hex').slice(0, 16)
      const key = edition.series + ':workshop:legacy-' + identity
      rows.set(key, { ...edition, track: 'workshop', key, label: name, url })
      continue
    }
    if (!/^[\w+@.-]+$/.test(slug) || /^(menu|index)$/i.test(slug)) continue
    const key = edition.series + ':workshop:' + slug.toLowerCase()
    rows.set(key, { ...edition, track: 'workshop', key, label: plainText(text) || slug, url })
  }
  return [...rows.values()]
}

/** Build selectable series entries from discovered editions. */
export function cvfPresets(rows) {
  const unique = new Map()
  for (const row of rows) {
    if (row.track === 'workshops' || (cvfNeedsEvidence(row) && !row.paperVerified)) continue
    const previous = unique.get(row.key)
    if (!previous || row.year > previous.year) unique.set(row.key, row)
  }
  return [...unique.values()].map(row => {
    const label = row.series + (row.track === 'main' ? '' : ' · ' + (row.label || row.track))
    const id = 'cvf-' + createHash('sha256').update(row.key).digest('hex').slice(0, 20)
    return { group: 'cvfCatalog', provider: 'CVF Open Access', label, category: row.track === 'workshop' ? 'workshop' : row.track === 'main' ? 'main' : 'other',
      entry: { id, kind: 'cvf', title: label, url: cvfUrl, cvfSeries: row.key, keywords: [] } }
  })
}

const cvfNeedsEvidence = row => ['findings', 'demos'].includes(row.track)
  || /tutorial|keynote|invited[ -]*talk|panel|demo|competition|challenge|doctoral|opening|closing|welcome|award|registration|orientation|exhibition/i.test(row.label ?? '')

/** Confirm that event listings contain actual paper links before displaying them. */
export async function verifiedCvfCatalog(rows, get = fetchFollowing, previous = []) {
  const verified = new Set(previous.filter(row => row.paperVerified).map(row => row.key))
  const candidates = new Map()
  for (const row of rows) {
    if (!cvfNeedsEvidence(row) || verified.has(row.key)) continue
    if (!candidates.has(row.key)) candidates.set(row.key, [])
    candidates.get(row.key).push(row)
  }
  const queue = [...candidates]
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const [key, editions] = queue.shift()
      for (const row of editions.sort((a, b) => b.year.localeCompare(a.year))) {
        try {
          const response = await get(row.url, { timeoutMs: 10_000 })
          if (response.status === 200 && cvfPapers(response.body, row).length) {
            verified.add(key)
            break
          }
        } catch {
          // Unavailable pages do not establish that the event published papers.
        }
      }
    }
  }))
  return rows.map(row => verified.has(row.key) ? { ...row, paperVerified: true } : row)
}

/** Expand workshop menus with bounded requests, preserving failures for the caller. */
export async function discoverCvf(get, signal) {
  const index = await get(cvfUrl, {})
  if (index.status !== 200) throw new Error('CVF index HTTP ' + index.status)
  const editions = cvfIndex(index.body)
  if (!editions.length) throw new Error('empty CVF index')
  const rows = editions.filter(row => row.track !== 'workshops')
  const queue = editions.filter(row => row.track === 'workshops')
  const errors = []
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      if (signal?.aborted) throw signal.reason ?? new Error('aborted')
      const edition = queue.shift()
      try {
        const response = await get(edition.url, {})
        if (response.status !== 200) throw new Error('HTTP ' + response.status)
        const workshops = cvfWorkshops(response.body, edition)
        if (!workshops.length) throw new Error('empty workshop menu')
        rows.push(...workshops)
      } catch (error) {
        if (signal?.aborted) throw error
        errors.push(edition.series + edition.year + ': ' + error.message)
      }
    }
  }))
  return { rows, errors }
}

/** Parse paper links and authors from a CVF proceedings page. */
export function cvfPapers(html, edition) {
  const papers = new Map()
  for (const block of html.split(/<dt\b/i).slice(1)) {
    const match = links(block).find(([, href]) => {
      const url = resolveLink(href, edition.url || cvfUrl)
      return url?.startsWith(cvfUrl) && /^\/content(?:\/|_)[^?#]+\/html\/(?:[^/]+\/)?[^/]+_paper\.html$/i.test(new URL(url).pathname)
    })
    if (!match) continue
    const url = resolveLink(match[1], edition.url || cvfUrl)
    if (!url?.startsWith(cvfUrl)) continue
    const title = plainText(match[2])
    if (!title) continue
    const authors = [...block.matchAll(/name=["']query(?:_author)?["']\s+value=["']([^"]+)"/gi)].map(m => plainText(m[1])).join(', ')
    const pdfLink = links(block).find(([, href]) => /_paper\.pdf$/i.test(href))
    const pdf = pdfLink ? resolveLink(pdfLink[1], edition.url || cvfUrl) : url.replace('/html/', '/papers/').replace(/\.html$/, '.pdf')
    papers.set(url, { id: url, title, authors, url, pdf,
      volume: edition.series + edition.year, volumeTitle: edition.series + ' ' + edition.year + (edition.label ? ' · ' + edition.label : '') })
  }
  return [...papers.values()]
}

/** Read every public edition of a selected CVF series or the entire platform. */
export async function readCvf(source, documents, options = {}, request = fetchFollowing) {
  const get = (url, cache) => request(url, { signal: options.signal, cache })
  const { rows, errors } = await discoverCvf(get, options.signal)
  const targets = rows.filter(row => !source.cvfSeries || row.key === source.cvfSeries)
  if (!targets.length) throw new Error('CVF series not found')
  const next = { ...documents }
  const items = []
  const counts = new Map((options.knownVolumes ?? []).map(row => [row.id, row]))
  const queue = [...targets]
  let done = 0
  options.onProgress?.({ phase: 'volumes', done, total: targets.length })
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      if (options.signal?.aborted) throw options.signal.reason ?? new Error('aborted')
      const row = queue.shift()
      try {
        let pages = [row.url]
        if (row.track === 'main' && row.url.endsWith('.py')) {
          const menu = await get(row.url, {})
          if (menu.status !== 200) throw new Error('HTTP ' + menu.status)
          pages = [...new Set(links(menu.body).map(([, href]) => resolveLink(href, row.url))
            .filter(url => url?.startsWith(row.url + '?day=') && /\?day=\d{4}-\d{2}-\d{2}$/.test(url)))]
          if (!pages.length) throw new Error('no conference days found')
        }
        const found = new Map()
        const validators = {}
        let changed = false
        for (const url of pages) {
          const response = await get(url, documents[url] ?? {})
          if (response.status === 304) continue
          if (response.status !== 200) throw new Error('HTTP ' + response.status)
          const papers = cvfPapers(response.body, row)
          if (!papers.length) throw new Error('no papers found at ' + url)
          for (const paper of papers) found.set(paper.id, paper)
          validators[url] = { etag: response.etag, lastModified: response.lastModified }
          changed = true
        }
        if (changed) {
          Object.assign(next, validators)
          items.push(...found.values())
          const count = pages.every(url => validators[url])
            ? found.size : Math.max(found.size, counts.get(row.url)?.count ?? 0)
          counts.set(row.url, { id: row.url, title: row.label || row.series + ' ' + row.year, count })
        }
      } catch (error) {
        if (options.signal?.aborted) throw error
        errors.push(row.url + ': ' + error.message)
      }
      options.onProgress?.({ phase: 'volumes', done: ++done, total: targets.length })
    }
  }))
  return { items: items.length ? items : null, errors, documents: next, siteChanged: items.length > 0, tracks: [...counts.values()] }
}
