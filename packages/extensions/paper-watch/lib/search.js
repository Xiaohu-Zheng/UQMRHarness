/**
 * Keyword search over the indexed papers.
 *
 * The index is the whole corpus the watch has read, so a query works offline and
 * never hits a site. Filters apply before matching and pagination follows ranking.
 */

import { CATEGORIES } from './archive-taxonomy.js'

/** Field weights used by the scorer. */
const WEIGHT = { phraseTitle: 8, title: 4, authors: 2, abstract: 1 }

/**
 * Words that carry no topic and would otherwise make an ordinary phrase
 * unmatchable: a paper titled "… with Human Feedback" does not contain "from".
 * They are dropped from a query only when it has a real word left, so a query
 * that is nothing but stopwords still searches for what was typed.
 */
const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'for', 'from',
  'how', 'in', 'into', 'is', 'it', 'its', 'may', 'of', 'on', 'or', 'our', 'over', 'that',
  'the', 'their', 'then', 'there', 'these', 'this', 'to', 'was', 'we', 'were', 'what',
  'when', 'where', 'which', 'who', 'why', 'will', 'with', 'vs', 'via', 'than', 'using',
])

/**
 * Split a query into its words.
 *
 * Common English function words are removed when the query keeps at least one
 * content word, so a natural-language phrase such as "reinforcement learning from
 * human feedback" searches for its topic instead of failing on "from".
 * @param query - raw query text.
 * @returns lowercase words.
 */
export function queryWords(query) {
  const words = String(query ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}+#.-]+/u)
    .map((word) => word.trim())
    .filter((word) => word.length > 0)
  const content = words.filter((word) => !STOPWORDS.has(word))
  return { words, content: content.length > 0 ? content : words }
}

/**
 * Score one paper against a query.
 * @param paper - indexed paper.
 * @param words - lowercase query words.
 * @param phrase - the lowercase query as one string.
 * @param any - allow partial coverage and prefer more distinct hits.
 * @returns `{ score, matched }`; `matched` false means the paper is excluded.
 */
export function scorePaper(paper, words, phrase, any = false) {
  const title = paper.title.toLowerCase()
  const authors = paper.authors.toLowerCase()
  const abstract = paper.abstract.toLowerCase()
  let score = 0
  let coverage = 0

  if (phrase.length > 0 && title.includes(phrase)) score += WEIGHT.phraseTitle

  for (const word of words) {
    let hit = 0
    if (title.includes(word)) hit = Math.max(hit, WEIGHT.title)
    if (authors.includes(word)) hit = Math.max(hit, WEIGHT.authors)
    if (hit === 0 && abstract.includes(word)) hit = WEIGHT.abstract
    if (hit === 0 && !any) return { score: 0, matched: false }
    if (hit) coverage++
    score += hit
  }
  return { score, matched: coverage > 0, coverage }
}

// Keep related terms explicit. A taxonomy keyword alone can be too general
// (e.g. "entropy" does not imply a paper is about data analysis).
const related = [
  ['anomaly detection', 'outlier detection', 'novelty detection', '异常检测', '离群点检测', '新颖性检测'],
  ['uncertainty quantification', 'uq', '不确定性量化'],
  ['remaining useful life prediction', 'rul prediction', '剩余寿命预测'],
  ['remaining useful life', 'rul', '剩余寿命'],
  ['large language model', 'llm', '大语言模型', '大模型'],
  ['deep learning', '深度学习'],
  ['machine learning', '机器学习'],
  ['neural network', '神经网络'],
  ['graph neural network', 'gnn', '图神经网络'],
  ['time series', '时间序列'],
  ['reinforcement learning', '强化学习'],
  ['physics informed neural network', 'pinn', '物理信息神经网络'],
  ['gaussian process', '高斯过程'],
  ['fault detection', '故障检测'],
  ...CATEGORIES.map(({ zh, en }) => [zh, en]),
]

const forms = [
  ['anomaly', 'anomalies', 'anomalous'],
  ['detect', 'detects', 'detecting', 'detected', 'detection', 'detector', 'detectors'],
  ['predict', 'predicting', 'prediction', 'predictions', 'predictive'],
  ['forecast', 'forecasts', 'forecasting'],
  ['diagnosis', 'diagnoses', 'diagnostic', 'diagnostics', 'diagnosing'],
  ['analysis', 'analyses', 'analyze', 'analyse', 'analyzing', 'analysing'],
  ['modeling', 'modelling'],
  ['optimization', 'optimisation', 'optimizing', 'optimising', 'optimize', 'optimise'],
  ['classification', 'classifying', 'classifier', 'classifiers'],
  ['visualization', 'visualisation'],
]

function variants(word) {
  const group = forms.find(row => row.includes(word))
  if (group) return [word, ...group.filter(other => other !== word)]
  if (!/^[a-z]{3,}$/.test(word) || /(?:ss|us|is|ics|series|ous)$/.test(word)) return [word]
  if (word.endsWith('ies')) return [word, word.slice(0, -3) + 'y']
  if (word.endsWith('s')) return [word, word.slice(0, -1)]
  return [word, word.endsWith('y') && !/[aeiou]y$/.test(word) ? word.slice(0, -1) + 'ies' : word + 's']
}

// Most index fields already use plain spaces. Avoid rebuilding long abstracts
// for every query unless a field actually needs separator normalization.
function fold(value) {
  const lower = value.normalize('NFKC').toLowerCase()
  return /[^\S ]|  /u.test(lower) ? lower.replace(/\s+/gu, ' ').trim() : lower.trim()
}

function smartText(value) {
  const text = fold(value)
  return /[_‐‑‒–—−-]/u.test(text) ? text.replace(/[\s_‐‑‒–—−-]+/gu, ' ').trim() : text
}
const terms = value => queryWords(smartText(value)).content
const vocabulary = related.map(group => group.map(terms))

// Compile only query-side variants. Longest concepts take precedence, while
// extra qualifiers such as "industrial" must still match independently.
function concepts(words) {
  const groups = []
  const choices = words.map(variants)
  for (let i = 0; i < words.length;) {
    let length = 0
    let alternatives = []
    for (const group of vocabulary) {
      for (const name of group) {
        if (name.length <= length || !name.every((word, j) => choices[i + j]?.includes(word))) continue
        length = name.length
        alternatives = group.filter(other => other !== name)
      }
    }
    const original = choices.slice(i, i + (length || 1))
    groups.push([original, ...alternatives.map(name => name.map(variants))])
    i += original.length
  }
  return groups
}

// English acronyms should not match inside longer words. Chinese terms can
// appear inside an unsegmented sentence.
function contains(text, term) {
  let at = text.indexOf(term)
  while (at >= 0) {
    const left = /[a-z0-9]/.test(term[0]) && at > 0 && /[a-z0-9]/.test(text[at - 1])
    const right = /[a-z0-9]/.test(term.at(-1)) && /[a-z0-9]/.test(text.charAt(at + term.length))
    if (!left && !right) return true
    at = text.indexOf(term, at + 1)
  }
  return false
}

function fieldScore(fields, word) {
  for (const [text, weight] of fields) {
    if (contains(text, word)) return weight
  }
  return 0
}

function matchConcept(fields, alternatives) {
  for (let index = 0; index < alternatives.length; index++) {
    const words = alternatives[index]
    let score = 0
    let expanded = index > 0
    const hits = []
    for (const variants of words) {
      let term
      for (const word of variants) {
        const weight = fieldScore(fields, word)
        if (weight) {
          score += weight
          term = word
          break
        }
      }
      if (!term) break
      hits.push(term)
      if (term !== variants[0]) expanded = true
    }
    if (hits.length === words.length) return { score: score / words.length, expansion: expanded ? hits.join(' · ') : null }
  }
  return null
}

export function searchMode(value) {
  return ['all', 'any', 'phrase'].includes(value) ? value : 'smart'
}

function compileSearch(query, mode) {
  const raw = String(query ?? '')
  const normalize = mode === 'smart' ? smartText : fold
  const phrase = normalize(raw)
  const { content } = queryWords(mode === 'smart' ? phrase : raw)
  const literalPhrase = content.join(' ')
  const words = [...new Set(content)]
  const groups = mode === 'smart' ? concepts(content) : []
  if (mode !== 'phrase' && !words.length) return () => null
  if (mode === 'all' || mode === 'any') {
    return paper => {
      const result = scorePaper(paper, words, literalPhrase, mode === 'any')
      return result.matched ? result : null
    }
  }
  return paper => {
    const fields = [[normalize(paper.title), WEIGHT.title], [normalize(paper.authors), WEIGHT.authors],
      [normalize(paper.abstract), WEIGHT.abstract]]
    if (mode === 'phrase') {
      const score = fieldScore(fields, phrase)
      return score ? { score } : null
    }
    const expansions = []
    let score = 0
    for (const group of groups) {
      const hit = matchConcept(fields, group)
      if (!hit) return null
      if (hit.expansion) expansions.push(hit.expansion)
      score += hit.score
    }
    if (contains(fields[0][0], phrase)) score += WEIGHT.phraseTitle
    return { score, expansions }
  }
}

/**
 * Search the index.
 * @param papers - indexed papers (a keyed object).
 * @param query - raw query text.
 * @param options - `mode`, `limit` per page, one-based `page`, `sourceId` filter, `volume` filter, `since` (YYYY-MM-DD)
 *   filter, and `container` (a substring matched against a paper's container label).
 * @returns matched papers, best first.
 */
export function searchPapers(papers, query, options = {}) {
  const mode = searchMode(options.mode)
  const match = String(query ?? '').trim() ? compileSearch(query, mode) : null
  const limit = Number.isFinite(options.limit) ? Math.max(1, Math.min(100, Math.trunc(options.limit))) : 20
  const sourceId = typeof options.sourceId === 'string' && options.sourceId.length > 0 ? options.sourceId : null
  const since = typeof options.since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(options.since) ? options.since : null
  const volume = typeof options.volume === 'string' && options.volume.trim().length > 0
    ? options.volume.trim().toLowerCase()
    : null
  const container = typeof options.container === 'string' && options.container.trim().length > 0
    ? options.container.trim().toLowerCase()
    : null

  const scored = []
  for (const paper of Object.values(papers)) {
    if (sourceId !== null && paper.sourceId !== sourceId) continue
    // A volume id names one proceedings; a container substring matches a venue
    // label, which is how a reader reaches "the ICML volume" by name.
    if (volume !== null && String(paper.volume ?? '').toLowerCase() !== volume) continue
    if (container !== null && !String(paper.container ?? '').toLowerCase().includes(container)) continue
    if (since !== null && (paper.publishedAt === null || paper.publishedAt < since)) continue
    const result = match ? match(paper) : { score: 0 }
    if (result) scored.push({ paper, ...result })
  }

  scored.sort((left, right) => {
    const coverage = (right.coverage ?? 0) - (left.coverage ?? 0)
    if (coverage) return coverage
    const expanded = Number(!!left.expansions?.length) - Number(!!right.expansions?.length)
    if (expanded) return expanded
    if (right.score !== left.score) return right.score - left.score
    const leftDate = left.paper.publishedAt ?? left.paper.firstSeenAt ?? ''
    const rightDate = right.paper.publishedAt ?? right.paper.firstSeenAt ?? ''
    if (leftDate !== rightDate) return leftDate < rightDate ? 1 : -1
    return left.paper.title.localeCompare(right.paper.title)
  })

  const pages = Math.max(1, Math.ceil(scored.length / limit))
  const page = Number.isFinite(options.page) ? Math.max(1, Math.min(pages, Math.trunc(options.page))) : 1
  const start = (page - 1) * limit
  const items = scored.slice(start, start + limit).map(({ paper, expansions }) =>
    expansions?.length ? { ...paper, expansions } : paper)
  return { total: scored.length, page, pages, limit, items }
}
