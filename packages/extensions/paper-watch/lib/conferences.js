/** Rolling conference sources. Discover editions from official catalogs, never from the system clock. */
import { fetchFollowing } from './http.js'
import { plainText, resolveLink } from './parse.js'
import { CONFERENCES } from './source-presets.js'
import { reviewUrl } from './catalog.js'

const api = 'https://api2.openreview.net'
const venueCatalog = api + '/groups?id=venues'

function json(response) {
  try {
    return JSON.parse(response.body)
  } catch {
    throw new Error('invalid JSON')
  }
}

function check(response) {
  if (response.status === 403 && response.body?.includes('ChallengeRequiredError')) {
    throw new Error('OpenReview requires browser verification (HTTP 403)')
  }
  if (response.status !== 200) throw new Error('HTTP ' + response.status + (response.error ? ' ' + response.error : ''))
}

function editions(series, response) {
  check(response)
  const years = new Map()
  const add = (year, url) => {
    if (!years.has(year)) years.set(year, new Set())
    years.get(year).add(url)
  }
  if (series.venueTemplate) {
    const members = json(response).groups?.find(group => group.id === 'venues')?.members ?? []
    const escaped = series.venueTemplate.split('{year}')
    for (const member of members) {
      const year = member.slice(escaped[0].length, escaped[0].length + 4)
      if (/^20\d\d$/.test(year) && member === series.venueTemplate.replace('{year}', year)) add(year, member)
    }
  } else if (series.venue) {
    const members = json(response).groups?.find(group => group.id === 'venues')?.members ?? []
    for (const member of members) {
      const [host, year, name, extra] = member.split('/')
      if (host === series.venue + '.cc' && /^20\d\d$/.test(year) && name === 'Conference' && !extra) add(year, member)
    }
  } else {
    for (const [, href] of response.body.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["']/gi)) {
      const url = resolveLink(href, series.url)
      if (!url?.startsWith(series.url)) continue
      const path = new URL(url).pathname
      if (series.id === 'cvpr') {
        const year = /^\/CVPR(20\d\d)\/?$/.exec(path)?.[1]
        if (year) add(year, series.url + 'CVPR' + year + '?day=all')
      } else {
        const year = /^\/(?:paper_files\/)?paper\/(20\d\d)(?:\/vol[\w-]+)?\/?$/.exec(path)?.[1]
        if (year) add(year, url)
      }
    }
  }
  if (!years.size) throw new Error('no conference editions found')
  return years
}

function proceedings(html, series, year) {
  const cvpr = series.id === 'cvpr'
  const items = []
  const pattern = cvpr
    ? /^\/content\/CVPR(\d{4})\/html\/[^/]+_paper\.html$/
    : /^\/(?:paper_files\/)?paper\/(\d{4})\/hash\/[\w-]+-Abstract[\w-]*\.html$/
  const blocks = html.split(cvpr ? /<dt\b/i : /<li\b/i)
  for (const block of blocks) {
    for (const [, href, text] of block.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const url = resolveLink(href, series.url)
      if (!url?.startsWith(series.url) || pattern.exec(new URL(url).pathname)?.[1] !== year) continue
      const title = plainText(text)
      if (!title) continue
      const authors = cvpr
        ? [...block.matchAll(/name=["']query_author["']\s+value=["']([^"]+)"/gi)].map(m => plainText(m[1])).join(', ')
        : plainText(/<span class="paper-authors">([^<]*)/i.exec(block)?.[1])
      const pdf = cvpr
        ? url.replace('/html/', '/papers/').replace(/\.html$/, '.pdf')
        : url.replace('/hash/', '/file/').replace('-Abstract', '-Paper').replace(/\.html$/, '.pdf')
      items.push({ id: url, title, authors, url, pdf })
    }
  }
  if (!items.length) throw new Error('no papers found in proceedings')
  return items
}

function forumPaper(id, title, authors, abstract) {
  if (!/^[\w-]+$/.test(id ?? '') || !title?.trim()) throw new Error('invalid OpenReview paper')
  return {
    id, title: title.trim(), authors: authors.join(', '), abstract,
    url: 'https://openreview.net/forum?id=' + id, pdf: 'https://openreview.net/pdf?id=' + id,
  }
}

// A venue can be listed months before decisions. Only accepted public notes have
// the main venueid. An empty result must not advance the monitored edition.
async function openReview(venue, get, report) {
  const items = new Map()
  let offset = 0
  while (true) {
    const params = new URLSearchParams({ 'content.venueid': venue, limit: '500', offset: String(offset) })
    const response = await get(api + '/notes?' + params)
    check(response)
    const { notes, count } = json(response)
    if (!Array.isArray(notes) || !Number.isInteger(count) || count < 0) throw new Error('invalid OpenReview page')
    const before = items.size
    for (const note of notes) {
      const { title, authors, abstract, venueid } = note.content
      if (venueid?.value !== venue || note.ddate) continue
      const paper = forumPaper(note.forum ?? note.id, title.value, authors?.value ?? [], abstract?.value)
      // OpenReview pdate is the venue's acceptance date, unlike mdate or cdate.
      if (Number.isFinite(note.pdate) && note.pdate > 0) paper.publishedAt = new Date(note.pdate).toISOString().slice(0, 10)
      items.set(paper.id, paper)
    }
    offset += notes.length
    if (count && (!notes.length || items.size === before)) throw new Error('incomplete OpenReview page')
    if (offset >= count) return [...items.values()]
    report({ phase: 'papers', done: offset, total: count })
  }
}

/** Read public accepted papers from every conference and workshop venue. */
export async function readReviewCatalog(source, documents, options = {}, request = fetchFollowing) {
  const get = (url, cache) => request(url, { signal: options.signal, cache })
  const response = await get(reviewUrl, {})
  check(response)
  const members = json(response).groups?.find(group => group.id === 'venues')?.members
  if (!Array.isArray(members)) throw new Error('invalid OpenReview catalog')
  const venues = [...new Set(members.filter(member => typeof member === 'string'
    && /^[\w.-]+(?:\/[\w.-]+)*\/20\d\d\/[\w./-]+$/.test(member)
    && !/proposal|blogpost|reviewer|recruit|volunteer|registration|test|submission/i.test(member.split(/\/20\d\d\//)[1])
    && !/^(Workshop|Workshops|Conference\/Workshop)$/i.test(member.split(/\/20\d\d\//)[1])))]
  if (!venues.length) throw new Error('empty OpenReview catalog')
  const queue = [...venues]
  const items = new Map()
  const errors = []
  const tracks = []
  let done = 0
  let blocked = false
  options.onProgress?.({ phase: 'volumes', done, total: venues.length })
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length && !blocked) {
      if (options.signal?.aborted) throw options.signal.reason ?? new Error('aborted')
      const venue = queue.shift()
      try {
        const papers = await openReview(venue, get, () => {})
        const year = /\/(20\d\d)\//.exec(venue)[1]
        for (const paper of papers) items.set(paper.id, { ...paper, volume: venue, volumeTitle: venue, container: year })
        tracks.push({ id: venue, title: venue, count: papers.length })
      } catch (error) {
        if (options.signal?.aborted) throw error
        if (/HTTP (403|429)\b/.test(error.message)) {
          if (!blocked) errors.push('OpenReview stopped after ' + error.message)
          blocked = true
        } else errors.push(venue + ': ' + error.message)
      }
      options.onProgress?.({ phase: 'volumes', done: ++done, total: venues.length })
    }
  }))
  return { items: items.size ? [...items.values()] : null, errors, documents, siteChanged: items.size > 0, tracks }
}

// Public conference programs also publish OpenReview links. Keep the same
// forum identity when the notes API becomes available again.
function programPapers(response, venue) {
  const { results, count } = json(response)
  if (!Array.isArray(results) || results.length !== count) throw new Error('incomplete conference program')
  const items = []
  for (const row of results) {
    // These programs also list workshops, journal presentations and blog posts.
    if (row.sourceurl !== 'https://openreview.net/group?id=' + venue) continue
    const links = [row.paper_url, ...(row.eventmedia ?? []).map(media => media.uri)]
    const forum = links.find(url => url?.startsWith('https://openreview.net/forum?'))
    if (!forum) continue
    const id = new URL(forum).searchParams.get('id')
    items.push(forumPaper(id, row.name, (row.authors ?? []).map(author => author.fullname), row.abstract))
  }
  if (count && !items.length) throw new Error('no OpenReview links in program')
  return items
}

/** Read the latest published edition initially, then refresh it and discover later editions. */
export async function readConference(source, documents, options = {}, request = fetchFollowing) {
  const series = source.venueTemplate
    ? { venueTemplate: source.venueTemplate, venue: source.title, title: source.title }
    : CONFERENCES.find(entry => entry.url === source.url)
  const get = (url, cache) => request(url, { signal: options.signal, cache })
  const next = { ...documents }
  const previous = options.knownVolumes ?? []
  const latest = previous.at(-1)?.id
  const papers = new Map()
  let active = latest
  let unchanged = false
  const errors = []
  const tracks = []

  async function readPage(url, parse, allowUnpublished = false) {
    // A legacy single-page listing may have validators but no edition or PDF metadata.
    const cache = latest ? documents[url] : undefined
    const response = await get(url, cache)
    // A future OpenReview group can exist before the venue posts its program.
    if (allowUnpublished && response.status === 404) return []
    if (response.status === 304 && cache) {
      unchanged = true
      return []
    }
    check(response)
    const items = parse(response)
    if (items.length) next[url] = { etag: response.etag, lastModified: response.lastModified }
    return items
  }

  try {
    const catalog = await get(series.venueTemplate ? reviewUrl : series.venue ? venueCatalog : series.url)
    const years = editions(series, catalog)
    const targets = [...years.keys()].sort().reverse()
    if (latest && targets[0] < latest) throw new Error('outdated conference catalog')
    for (const year of targets) {
      // Once a later edition is published, don't let an unavailable archive
      // block the rollover. Still collect intervening editions after a gap.
      if (!source.allVolumes && latest && (year < latest || (year === latest && active > latest))) break
      const container = (series.venue ?? series.title) + ' ' + year
      const report = update => options.onProgress?.({ year, ...update })
      report({ phase: 'edition' })
      const before = papers.size
      for (const url of years.get(year)) {
        let items
        if (series.venue) {
          try {
            items = await openReview(url, get, report)
          } catch (error) {
            if (options.signal?.aborted || series.venueTemplate) throw error
            report({ phase: 'program' })
            const name = series.venue.toLowerCase()
            const program = 'https://' + name + '.cc/static/virtual/data/' + name + '-' + year + '-orals-posters.json'
            try {
              const upcoming = latest ? year > latest : year === targets[0] && targets.length > 1
              items = await readPage(program, response => programPapers(response, url), upcoming)
            } catch (fallback) {
              throw new Error(container + ' OpenReview: ' + error.message + ', program: ' + fallback.message)
            }
          }
        } else {
          items = await readPage(url, response => proceedings(response.body, series, year))
        }
        for (const item of items) {
          papers.set(item.id, { ...item, volume: year, volumeTitle: container, container })
        }
      }
      if (papers.size > before) {
        if (!active || year > active) active = year
        tracks.push({ id: year, title: container, url: source.url, count: papers.size - before })
        if (!latest && !source.allVolumes) break
      }
      if (unchanged && !latest && !source.allVolumes) break
    }
    if (!papers.size && !unchanged && !series.venueTemplate) throw new Error('no published papers found')
    return {
      items: papers.size ? [...papers.values()] : null,
      errors, documents: next, siteChanged: papers.size > 0,
      tracks: source.allVolumes ? tracks : active ? [{ id: active, title: (series.venue ?? series.title) + ' ' + active, url: source.url }] : previous,
    }
  } catch (error) {
    if (options.signal?.aborted) throw error
    // Commit no validators on partial failure. Retry the complete edition next time.
    return { items: null, errors: [source.id + ': ' + error.message], documents, siteChanged: false }
  }
}
