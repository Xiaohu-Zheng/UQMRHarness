/**
 * Archive analysis: decide whether a paper belongs in the UQMRLab algorithm
 * library, and say why.
 *
 * Two paths answer the same question. The model path asks the configured LLM with
 * the paper's title and abstract and the library's real taxonomy, and returns a
 * verdict with reasons. The offline path scores the taxonomy keywords, so the
 * feature still works when no model route is configured, and so a model answer can
 * be sanity-checked.
 *
 * Neither path writes to the library. A verdict only unlocks the "add to pending
 * archive" action; the pending store is local to this plugin.
 */

import { CATEGORIES, findCategory, taxonomyForPrompt } from './archive-taxonomy.js'

/** Confidence below this is reported as a maybe rather than a recommendation. */
export const CONFIDENCE_ACCEPT = 0.6

/** Papers shorter than this carry too little text to judge. */
const MIN_ABSTRACT_CHARS = 80

/**
 * Score a paper against the taxonomy using its own words.
 *
 * Title hits weigh more than abstract hits, and a category's score is the count of
 * distinct keywords found rather than raw occurrences, so a long abstract cannot
 * win by repeating one phrase.
 * @param paper - `{ title, abstract, authors, container }`.
 * @returns ranked `{ path, score, hits }` entries, best first.
 */
export function scoreTaxonomy(paper) {
  const title = String(paper.title ?? '').toLowerCase()
  const abstract = String(paper.abstract ?? '').toLowerCase()
  const blob = `${title} ${abstract}`

  const ranked = CATEGORIES.map((category) => {
    const hits = []
    let score = 0
    for (const keyword of category.keywords) {
      const needle = keyword.toLowerCase()
      const inTitle = title.includes(needle)
      const inAbstract = abstract.includes(needle)
      if (!inTitle && !inAbstract) continue
      hits.push(keyword)
      // A title hit is a strong signal; abstract hits accumulate more slowly.
      score += inTitle ? 3 : 1
    }
    return { path: category.path, score, hits }
  })
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score)

  return ranked
}

/**
 * Build an offline verdict for one paper.
 *
 * The mapping from a keyword score to a confidence keeps the two paths
 * comparable: a single abstract-only hit is weak evidence, a title hit is strong.
 * @param paper - `{ title, abstract }`.
 * @returns a verdict shaped like the model's answer.
 */
export function analyseOffline(paper) {
  const ranked = scoreTaxonomy(paper)
  const abstractLength = String(paper.abstract ?? '').length

  if (ranked.length === 0) {
    return {
      method: 'offline',
      worthArchiving: false,
      confidence: 0,
      primary: null,
      secondary: [],
      reasons: ['标题与摘要中没有出现算法库任一子类的主题词，与本库覆盖范围不符。'],
      keywords: [],
    }
  }

  const [best, ...rest] = ranked
  // Saturating confidence: 1 title hit (3) is 0.6, 2 (6) is 0.75, 3+ approaches 1.
  const confidence = Math.min(0.95, 0.3 + best.score * 0.1)
  const category = findCategory(best.path)
  const reasons = [
    `命中子类「${category?.zh ?? best.path}」的主题词：${best.hits.slice(0, 6).join('、')}。`,
  ]
  if (rest.length > 0) {
    reasons.push(`次要相关：${rest.slice(0, 2).map((entry) => findCategory(entry.path)?.zh ?? entry.path).join('、')}。`)
  }
  if (abstractLength < MIN_ABSTRACT_CHARS) {
    reasons.push('摘要较短，判定依据有限，建议人工复核。')
  }

  return {
    method: 'offline',
    worthArchiving: confidence >= CONFIDENCE_ACCEPT,
    confidence,
    primary: best.path,
    secondary: rest.slice(0, 3).map((entry) => entry.path),
    reasons,
    keywords: best.hits.slice(0, 8),
  }
}

/**
 * The system prompt for the analysis call.
 * @returns instruction text, including the library's taxonomy.
 */
function analysisSystem() {
  return [
    '你是「UQMRlab」算法库的论文归档审核员。该库是 Python 实现的不确定性量化与多尺度可靠性算法库，',
    '只收录能对应到库内某一子类方法学贡献的论文。',
    '',
    '库的子类（路径 (中文名): 覆盖内容）：',
    taxonomyForPrompt(),
    '',
    '判断标准：',
    '1. 论文的核心方法必须能被上述某一子类容纳——只是把已有方法应用到某个工程场景，价值有限。',
    '2. 论文应给出可复现的算法（有明确的数学形式、流程或实现细节），而不是纯综述、纯数据集描述或纯实验报告。',
    '3. 与本库五个方向（数据处理、多尺度建模、多尺度可靠性、不确定性分析、不确定性设计）都无关的论文一律不归档。',
    '4. 摘要信息不足以下结论时，判为不值得归档并说明原因，不要猜测。',
    '',
    '只输出一个 JSON 对象，不要输出其他文字。字段：',
    '{"worthArchiving": boolean, "confidence": 0-1 之间的小数, "primary": "子类路径或 null",',
    ' "secondary": ["至多两个其他相关子类路径"], "reasons": ["两到三条中文理由，每条一句话"],',
    ' "keywords": ["论文中最能标识其方法学贡献的术语，至多五个"]}',
    '',
    '再次强调：你的回复必须以下面的 { 开头、以 } 结尾，不得包含任何说明、前缀、代码块标记或后续文字。',
  ].join('\n')
}

/**
 * Extract the first balanced JSON object from model text.
 *
 * A reply cut off at the token ceiling has no closing brace, which would otherwise
 * discard an otherwise usable verdict. The repair tries progressively shorter
 * prefixes at the last complete member, so a truncated `reasons` array still yields
 * a verdict.
 * @param text - the model's text.
 * @returns the parsed object, or null.
 */
function extractJson(text) {
  const start = text.indexOf('{')
  if (start < 0) return null
  const parse = (candidate) => {
    try {
      return JSON.parse(candidate)
    } catch {
      return null
    }
  }
  // A fenced block is common; try its contents first.
  const fence = /```(?:json)?\s*(\{[\s\S]*?)```/.exec(text)
  if (fence !== null) {
    const fromFence = parse(fence[1].trim())
    if (fromFence !== null) return fromFence
  }

  let depth = 0
  let inString = false
  let escaped = false
  for (let index = start; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) {
        const balanced = parse(text.slice(start, index + 1))
        if (balanced !== null) return balanced
        break
      }
    }
  }

  // Truncated: close the structure at the last complete member we can trust.
  const tail = text.slice(start)
  for (let cut = tail.length; cut > 16; cut -= 1) {
    const prefix = tail.slice(0, cut)
    // Drop a trailing partial token, then close any open container.
    const trimmed = prefix.replace(/,\s*$/, '').replace(/:\s*$/, '')
    const closers = []
    let opened = 0
    let quoted = false
    let escape = false
    for (const char of trimmed) {
      if (quoted) {
        if (escape) escape = false
        else if (char === '\\') escape = true
        else if (char === '"') quoted = false
        continue
      }
      if (char === '"') quoted = true
      else if (char === '{' || char === '[') opened += 1
      else if (char === '}' || char === ']') opened -= 1
    }
    if (quoted) continue
    for (let level = 0; level < opened; level += 1) closers.push('}')
    const repaired = parse(trimmed + closers.reverse().join(''))
    if (repaired !== null) return repaired
  }
  return null
}

/**
 * Normalize a model answer into a verdict.
 *
 * The model is asked for a fixed shape, but its output is untrusted: a path outside
 * the taxonomy, a confidence outside 0..1, or a missing field must not reach the
 * store as-is.
 * @param raw - parsed JSON from the model.
 * @returns a verdict, or null when nothing usable came back.
 */
export function normaliseVerdict(raw) {
  // An array is typeof 'object' but carries none of these fields, so it must be
  // refused explicitly rather than silently read as "not worth archiving".
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const worth = raw.worthArchiving === true
  const confidence = Number(raw.confidence)
  const primary = typeof raw.primary === 'string' && findCategory(raw.primary) !== null ? raw.primary : null
  // A verdict that says "archive this" but names no real category cannot be acted on.
  if (worth && primary === null) return null
  const secondary = Array.isArray(raw.secondary)
    ? raw.secondary.filter((path) => typeof path === 'string' && findCategory(path) !== null && path !== primary).slice(0, 3)
    : []
  const reasons = Array.isArray(raw.reasons)
    ? raw.reasons.filter((line) => typeof line === 'string' && line.trim().length > 0).slice(0, 4)
    : []
  const keywords = Array.isArray(raw.keywords)
    ? raw.keywords.filter((word) => typeof word === 'string' && word.trim().length > 0).slice(0, 6)
    : []
  return {
    method: 'model',
    worthArchiving: worth,
    confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : (worth ? CONFIDENCE_ACCEPT : 0),
    primary,
    secondary,
    reasons: reasons.length > 0 ? reasons : ['模型未给出理由。'],
    keywords,
  }
}

/**
 * Ask the model to judge one paper.
 * @param stream - `ctx.llm.stream` bound function.
 * @param route - `{ provider, model, sessionId }`.
 * @param paper - `{ title, abstract, authors, container, url }`.
 * @param options - `signal` for cancellation.
 * @returns a verdict, or `{ error }` when the call or its answer is unusable.
 */
export async function analyseWithModel(stream, route, paper, options = {}) {
  const abstract = String(paper.abstract ?? '').trim()
  const user = [
    `标题：${paper.title}`,
    `作者：${paper.authors || '（未提供）'}`,
    `会议/卷：${paper.container || '（未提供）'}`,
    `摘要：${abstract.length > 0 ? abstract : '（站点未提供摘要）'}`,
  ].join('\n')

  const chunks = []
  const request = {
    provider: route.provider,
    model: route.model,
    system: analysisSystem(),
    messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
    temperature: 0,
    // A verdict is a small JSON object, but Chinese reasons plus reasoning tokens
    // can exceed a tight ceiling, and a truncated answer has no closing brace. This
    // leaves room for the reasons without inviting an essay.
    maxTokens: 1600,
    ...(route.sessionId === undefined ? {} : { sessionId: route.sessionId }),
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  }

  let failure = null
  let finish = 'none'
  try {
    for await (const chunk of stream(request)) {
      if (chunk.type === 'text-delta') chunks.push(chunk.text)
      else if (chunk.type === 'finish') {
        finish = chunk.reason.kind
        if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted') {
          const { code, message } = chunk.reason.failure
          failure = `${chunk.reason.kind} ${code}: ${message}`
        } else if (chunk.reason.kind !== 'stop') {
          failure = `ended with ${chunk.reason.kind}`
        }
      }
    }
  } catch (error) {
    return { error: `model call failed: ${error instanceof Error ? error.message : String(error)}` }
  }

  if (failure !== null) return { error: `model call ${failure}` }
  const text = chunks.join('')
  if (text.trim().length === 0) return { error: 'model returned no text' }
  const verdict = normaliseVerdict(extractJson(text))
  if (verdict === null) {
    // Report the finish reason alongside the text: a `length` stop means the answer
    // was cut off, which is a different fix from the model ignoring the format.
    return { error: 'model answer had no usable verdict', raw: text.slice(0, 400), finish }
  }
  return { verdict }
}

/**
 * Judge one paper, preferring the model and falling back to the offline scorer.
 *
 * A model answer that cannot be parsed is retried once: the failure is
 * intermittent — an answer truncated at the token ceiling, or prose wrapped around
 * the JSON — and a second attempt usually succeeds. A transport failure is not
 * retried here, because the stream service already reports that distinctly.
 * @param paper - paper record.
 * @param options - `stream`, `route`, `signal`, `mode` ('auto' | 'offline').
 * @returns `{ verdict }` or `{ verdict, note }` when the fallback was used.
 */
export async function analysePaper(paper, options = {}) {
  const mode = options.mode ?? 'auto'
  if (typeof options.stream !== 'function' || mode === 'offline' || options.route === undefined) {
    const verdict = analyseOffline(paper)
    return options.mode === 'offline'
      ? { verdict }
      : { verdict, note: '未配置模型路由，使用主题词打分。' }
  }

  let lastError = ''
  let lastRaw = ''
  let lastFinish = ''
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    if (options.signal?.aborted) break
    const result = await analyseWithModel(options.stream, options.route, paper, { signal: options.signal })
    if (result.verdict !== undefined) return { verdict: result.verdict }
    lastError = result.error
    if (typeof result.raw === 'string') lastRaw = result.raw
    if (typeof result.finish === 'string') lastFinish = result.finish
    // Only an unparsable answer is worth another try; a transport failure is not.
    if (!lastError.includes('no usable verdict') && !lastError.includes('no text')) break
  }

  // A failed model call must not look like a rejection: fall back and say so. The
  // excerpt is included because an unparsable answer is otherwise invisible.
  const excerpt = lastRaw.length > 0 ? `；原始输出：${lastRaw.slice(0, 160)}` : ''
  const finishNote = lastFinish.length > 0 ? `；结束原因：${lastFinish}` : ''
  return {
    verdict: analyseOffline(paper),
    note: `模型分析不可用（${lastError}${finishNote}${excerpt}），已改用主题词打分。`,
  }
}