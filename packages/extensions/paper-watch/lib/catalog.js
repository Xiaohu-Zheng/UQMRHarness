import { CONFERENCES } from './source-presets.js'
import { createHash } from 'node:crypto'
import { fetchFollowing } from './http.js'
import { parseVolumeIndex } from './parse.js'
import { cvfPresets, discoverCvf, verifiedCvfCatalog } from './cvf.js'
import snapshot from './catalog-snapshot.json' with { type: 'json' }

export const pmlrUrl = 'https://proceedings.mlr.press/'
export const reviewUrl = 'https://api2.openreview.net/groups?id=venues'
export const reviewLink = template => 'https://openreview.net/group?id=' + encodeURIComponent(template)
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 20)

// Strip edition numbers only at year boundaries. Retain workshop and track names.
export function pmlrKey(title) {
  return title.toLowerCase().replace(/^proceedings (?:of (?:the )?)?/, '')
    .replace(/\b(?:19|20)\d{2}\b/g, '').replace(/\bproceedings\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function pmlrCatalog(volumes) {
  const groups = new Map()
  for (const volume of volumes) {
    const key = pmlrKey(volume.title)
    if (!key) continue
    const title = volume.title.replace(/\b(?:19|20)\d{2}\b/g, '').replace(/\s+/g, ' ').trim()
    if (!groups.has(key)) groups.set(key, { key, title })
  }
  return [...groups.values()]
}

// These venue names can describe events without proceedings. Require a public
// paper before offering them in the directory.
export const reviewNeedsEvidence = template => /(?:tutorial|keynote|invited[ _/-]*talk|panel|demo|competition|challenge|doctoral|student|round\d|journal|opening|closing|welcome|award|registration|orientation|exhibition)/i
  .test(template)
const reviewNonPaperEvent = template => (template.split('{year}/')[1] ?? '').split('/')
  .some(part => /^(?:tutorials?|keynotes?|invited[ _-]*talks?|panels?|opening|closing|welcome|awards?|registration|orientation|exhibition)(?:[ _-]*(?:track|sessions?))?$/i.test(part))

export function reviewCatalog(members, verified = new Set()) {
  const groups = new Map()
  for (const member of members) {
    if (typeof member !== 'string') continue
    const match = /^([\w.-]+(?:\/[\w.-]+)*)\/(20\d\d)\/([\w./-]+)$/.exec(member)
    if (!match || /(?:proposal|blogpost|reviewer|recruit|volunteer|registration|test|submission)/i.test(match[3])) continue
    // Parent groups without a paper track have no independent submission list.
    if (/^(?:Workshop|Workshops|Conference\/Workshop)$/i.test(match[3])) continue
    const template = match[1] + '/{year}/' + match[3]
    if (reviewNonPaperEvent(template)) continue
    if (reviewNeedsEvidence(template) && !verified.has(template)) continue
    const title = match[1].replace(/\.cc$|\.org$|\.net$/i, '').replaceAll('/', ' · ')
      + (match[3] === 'Conference' ? '' : ' · ' + match[3].replaceAll('_', ' ').replaceAll('/', ' · '))
    if (!groups.has(template)) groups.set(template, { template, title })
  }
  return [...groups.values()]
}

/** Verify ambiguous OpenReview venues against their public accepted notes. */
export async function verifiedReviewCatalog(members, request = fetchFollowing, previous = [], onUnavailable = () => {}) {
  const candidates = new Map()
  for (const member of members) {
    const match = typeof member === 'string' && /^([\w.-]+(?:\/[\w.-]+)*)\/(20\d\d)\/([\w./-]+)$/.exec(member)
    if (!match) continue
    const template = match[1] + '/{year}/' + match[3]
    if (reviewNonPaperEvent(template) || !reviewNeedsEvidence(template)) continue
    if (!candidates.has(template)) candidates.set(template, [])
    candidates.get(template).push(member)
  }
  const verified = new Set(previous.filter(row => row.paperVerified).map(row => row.template))
  const queue = [...candidates].filter(([template]) => !verified.has(template))
  let blocked = false
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length && !blocked) {
      const [template, venues] = queue.shift()
      for (const venue of venues.sort().reverse()) {
        const params = new URLSearchParams({ 'content.venueid': venue, limit: '1' })
        let response
        try {
          response = await request('https://api2.openreview.net/notes?' + params, { timeoutMs: 10_000 })
        } catch {
          blocked = true
          break
        }
        if ([0, 403, 429].includes(response.status)) {
          blocked = true
          break
        }
        if (response.status !== 200) continue
        try {
          const notes = JSON.parse(response.body).notes
          if (notes?.some(note => !note.ddate && note.content?.venueid?.value === venue
            && note.content?.title?.value && note.content?.pdf?.value)) {
            verified.add(template)
            break
          }
        } catch {
          // An unreadable response cannot establish that papers were published.
        }
      }
    }
  }))
  if (blocked) onUnavailable('OpenReview paper verification unavailable; unverified event entries are hidden')
  return reviewCatalog(members, verified).map(row => verified.has(row.template) ? { ...row, paperVerified: true } : row)
}

export function validTemplate(template) {
  return typeof template === 'string' && /^[\w.-]+(?:\/[\w.-]+)*\/\{year\}\/[\w./-]+$/.test(template)
    && !template.includes('..') && template.length <= 240
}

export const catalogCategory = title => /workshop|\bW\b/i.test(title) ? 'workshop'
  : /track|tutorial|findings|demos?|competition|bridge program/i.test(title) ? 'other' : 'main'

export function catalogPresets(pmlr, review, cvf = []) {
  return [
    ...pmlr.map(({ key, title }) => ({
      group: 'pmlrCatalog', provider: 'PMLR', label: title, category: catalogCategory(title),
      entry: { id: 'pmlr-' + hash(key), kind: 'pmlr', title, url: pmlrUrl, seriesKey: key, recentVolumes: -1, keywords: [] },
    })),
    ...review.filter(row => validTemplate(row.template) && !reviewNonPaperEvent(row.template)
      && (!reviewNeedsEvidence(row.template) || row.paperVerified)).map(({ template, title }) => {
      const legacy = CONFERENCES.find(row => row.venue && row.venue + '.cc/{year}/Conference' === template)
      return {
        group: 'reviewCatalog', provider: 'OpenReview', label: title, category: catalogCategory(template.replaceAll('_', ' ')),
        entry: legacy
          ? { id: legacy.id, kind: 'conference', title: legacy.title, url: legacy.url, allVolumes: true, keywords: [] }
          : { id: 'or-' + hash(template), kind: 'conference', title, url: reviewLink(template), venueTemplate: template, allVolumes: true, keywords: [] },
      }
    }),
    ...cvfPresets(cvf),
  ].sort((a, b) => a.label.localeCompare(b.label))
}

let cached
let loading
const datasets = { pmlr: snapshot.pmlr, review: snapshot.review, cvf: snapshot.cvf ?? [] }
export function cachedCatalog() {
  return cached?.value ?? { presets: catalogPresets(datasets.pmlr, datasets.review, datasets.cvf), errors: [], cached: true }
}
export function getCatalog(force = false) {
  if (!force && cached && Date.now() - cached.at < 15 * 60_000) return Promise.resolve(cached.value)
  if (loading) return loading
  loading = (async () => {
    const errors = []
    const read = async (url, parse, fallback, name) => {
      try {
        const response = await fetchFollowing(url, { timeoutMs: 15_000 })
        if (response.status !== 200) throw new Error('HTTP ' + response.status)
        const rows = await parse(response.body)
        if (!rows.length) throw new Error('empty catalog')
        datasets[name === 'PMLR' ? 'pmlr' : 'review'] = rows
        return rows
      } catch (error) {
        errors.push(name + ': ' + error.message)
        return fallback
      }
    }
    const readCvf = async () => {
      try {
        const { rows, errors: failures } = await discoverCvf((url, cache) => fetchFollowing(url, { cache, timeoutMs: 15_000 }))
        if (failures.length) errors.push('CVF: ' + failures.join('; '))
        const verified = await verifiedCvfCatalog(rows, fetchFollowing, datasets.cvf)
        if (!failures.length) datasets.cvf = verified
        return verified
      } catch (error) {
        errors.push('CVF: ' + error.message)
        return datasets.cvf
      }
    }
    const [pmlr, review, cvf] = await Promise.all([
      read(pmlrUrl, body => pmlrCatalog(parseVolumeIndex(body)), datasets.pmlr, 'PMLR'),
      read(reviewUrl, body => verifiedReviewCatalog(JSON.parse(body).groups?.find(g => g.id === 'venues')?.members ?? [],
        fetchFollowing, datasets.review, error => errors.push(error)),
        datasets.review, 'OpenReview'),
      readCvf(),
    ])
    const value = { presets: catalogPresets(pmlr, review, cvf), errors, cached: errors.length > 0 }
    cached = { at: Date.now(), value }
    return value
  })().finally(() => { loading = null })
  return loading
}
