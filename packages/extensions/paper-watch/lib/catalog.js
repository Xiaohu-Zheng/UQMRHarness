import { CONFERENCES } from './source-presets.js'
import { createHash } from 'node:crypto'
import { fetchFollowing } from './http.js'
import { parseVolumeIndex } from './parse.js'
import { cvfPresets, discoverCvf } from './cvf.js'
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

export function reviewCatalog(members) {
  const groups = new Map()
  for (const member of members) {
    if (typeof member !== 'string') continue
    const match = /^([\w.-]+(?:\/[\w.-]+)*)\/(20\d\d)\/([\w./-]+)$/.exec(member)
    if (!match || /(?:proposal|blogpost|reviewer|recruit|volunteer|registration|test|submission)/i.test(match[3])) continue
    // Parent groups without a paper track have no independent submission list.
    if (/^(?:Workshop|Workshops|Conference\/Workshop)$/i.test(match[3])) continue
    const template = match[1] + '/{year}/' + match[3]
    const title = match[1].replace(/\.cc$|\.org$|\.net$/i, '').replaceAll('/', ' · ')
      + (match[3] === 'Conference' ? '' : ' · ' + match[3].replaceAll('_', ' ').replaceAll('/', ' · '))
    if (!groups.has(template)) groups.set(template, { template, title })
  }
  return [...groups.values()]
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
    ...review.filter(row => validTemplate(row.template)).map(({ template, title }) => {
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
        const rows = parse(response.body)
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
        if (!failures.length) datasets.cvf = rows
        return rows
      } catch (error) {
        errors.push('CVF: ' + error.message)
        return datasets.cvf
      }
    }
    const [pmlr, review, cvf] = await Promise.all([
      read(pmlrUrl, body => pmlrCatalog(parseVolumeIndex(body)), datasets.pmlr, 'PMLR'),
      read(reviewUrl, body => reviewCatalog(JSON.parse(body).groups?.find(g => g.id === 'venues')?.members ?? []),
        datasets.review, 'OpenReview'),
      readCvf(),
    ])
    const value = { presets: catalogPresets(pmlr, review, cvf), errors, cached: errors.length > 0 }
    cached = { at: Date.now(), value }
    return value
  })().finally(() => { loading = null })
  return loading
}
