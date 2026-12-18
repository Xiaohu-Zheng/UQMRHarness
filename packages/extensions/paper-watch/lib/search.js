/**
 * Keyword search over the indexed papers.
 *
 * The index is the whole corpus the watch has read, so a query works offline and
 * never hits a site. Ranking is deliberately simple and explainable: every query
 * word must appear (AND), a title hit outweighs an author hit, an author hit
 * outweighs an abstract hit, and a whole-phrase title hit wins outright.
 */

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
 * @returns `{ score, matched }`; `matched` false means the paper is excluded.
 */
export function scorePaper(paper, words, phrase) {
  const title = paper.title.toLowerCase()
  const authors = paper.authors.toLowerCase()
  const abstract = paper.abstract.toLowerCase()
  let score = 0

  if (phrase.length > 0 && title.includes(phrase)) score += WEIGHT.phraseTitle

  for (const word of words) {
    let hit = 0
    if (title.includes(word)) hit = Math.max(hit, WEIGHT.title)
    if (authors.includes(word)) hit = Math.max(hit, WEIGHT.authors)
    if (hit === 0 && abstract.includes(word)) hit = WEIGHT.abstract
    // Every word must appear somewhere, which keeps a two-word query from
    // returning every paper that happens to contain the common word.
    if (hit === 0) return { score: 0, matched: false }
    score += hit
  }
  return { score, matched: true }
}

/**
 * Search the index.
 * @param papers - indexed papers (a keyed object).
 * @param query - raw query text.
 * @param options - `limit` per page, one-based `page`, `sourceId` filter, `volume` filter, `since` (YYYY-MM-DD)
 *   filter, and `container` (a substring matched against a paper's container label).
 * @returns matched papers, best first.
 */
export function searchPapers(papers, query, options = {}) {
  const { words, content } = queryWords(query)
  // The phrase bonus uses the content words too, so dropping a stopword does not
  // silently disable it for a natural-language query.
  const phrase = content.join(' ')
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
    if (words.length === 0) {
      // An empty query lists the newest indexed papers instead of everything.
      scored.push({ paper, score: 0 })
      continue
    }
    const result = scorePaper(paper, content, phrase)
    if (result.matched) scored.push({ paper, score: result.score })
  }

  scored.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score
    const leftDate = left.paper.publishedAt ?? left.paper.firstSeenAt ?? ''
    const rightDate = right.paper.publishedAt ?? right.paper.firstSeenAt ?? ''
    if (leftDate !== rightDate) return leftDate < rightDate ? 1 : -1
    return left.paper.title.localeCompare(right.paper.title)
  })

  const pages = Math.max(1, Math.ceil(scored.length / limit))
  const page = Number.isFinite(options.page) ? Math.max(1, Math.min(pages, Math.trunc(options.page))) : 1
  const start = (page - 1) * limit
  return { total: scored.length, page, pages, limit, items: scored.slice(start, start + limit).map(entry => entry.paper) }
}
