/**
 * Tests for the archive analysis: taxonomy integrity, offline scoring, model
 * answer normalisation, and the model-call wrapper.
 */
import assert from 'node:assert/strict'
import {
  CATEGORIES, DIRECTIONS, directionOf, findCategory, taxonomyForPrompt,
} from '../lib/archive-taxonomy.js'
import {
  CONFIDENCE_ACCEPT, analyseOffline, analysePaper, normaliseVerdict, scoreTaxonomy,
} from '../lib/archive-analysis.js'

let passed = 0
async function test(name, body) {
  await body()
  passed += 1
  console.log(`ok ${name}`)
}

await test('the taxonomy matches the library: 5 directions, 29 categories', () => {
  assert.equal(DIRECTIONS.length, 5)
  // data_tools 5 + multiscale_modeling 7 + multiscale_reliability 5
  // + uncertainty_analysis 7 + uncertainty_design 5
  assert.equal(CATEGORIES.length, 29)
  // Every category sits under a declared direction.
  for (const category of CATEGORIES) {
    const direction = directionOf(category.path)
    assert.notEqual(direction, null, `${category.path} has no direction`)
  }
  // Paths are unique.
  assert.equal(new Set(CATEGORIES.map((category) => category.path)).size, CATEGORIES.length)
  // Each direction owns at least one category.
  for (const direction of DIRECTIONS) {
    assert.ok(CATEGORIES.some((category) => category.path.startsWith(`${direction.id}/`)), `${direction.id} is empty`)
  }
})

await test('taxonomyForPrompt names every category once', () => {
  const prompt = taxonomyForPrompt()
  for (const category of CATEGORIES) {
    const occurrences = prompt.split(category.path).length - 1
    assert.equal(occurrences, 1, `${category.path} appears ${occurrences} times`)
  }
})

await test('findCategory accepts a real path and rejects an invented one', () => {
  assert.equal(findCategory('uncertainty_analysis/polynomial_chaos')?.zh, '多项式混沌展开')
  assert.equal(findCategory('uncertainty_analysis/does_not_exist'), null)
  assert.equal(findCategory(''), null)
})

await test('scoreTaxonomy prefers a title hit over an abstract hit', () => {
  const titleHit = scoreTaxonomy({
    title: 'Adaptive Sparse Polynomial Chaos Expansion for Reliability Analysis',
    abstract: '',
  })
  const abstractHit = scoreTaxonomy({
    title: 'A study of some method',
    abstract: 'We use polynomial chaos expansion as a baseline only.',
  })
  assert.equal(titleHit[0].path, 'uncertainty_analysis/polynomial_chaos')
  assert.equal(abstractHit[0].path, 'uncertainty_analysis/polynomial_chaos')
  assert.ok(titleHit[0].score > abstractHit[0].score, 'title hit should outrank abstract hit')
})

await test('scoreTaxonomy counts distinct keywords, not repetitions', () => {
  const repeated = scoreTaxonomy({
    title: 'Sobol sensitivity analysis',
    abstract: 'sobol sobol sobol sobol'.repeat(20),
  })
  const varied = scoreTaxonomy({
    title: 'Sobol sensitivity analysis',
    abstract: 'We study sobol and global sensitivity and variance-based indices.',
  })
  // The repeated abstract adds nothing beyond the keywords it already matched.
  assert.equal(repeated[0].path, 'uncertainty_analysis/sensitivity_analysis')
  assert.ok(varied[0].score >= repeated[0].score)
})

await test('an unrelated paper is judged not worth archiving', () => {
  const verdict = analyseOffline({
    title: 'A Randomized Controlled Trial of Dietary Interventions in Type 2 Diabetes',
    abstract: 'We enrolled 400 patients and measured HbA1c over twelve months across four clinics.',
  })
  assert.equal(verdict.worthArchiving, false)
  assert.equal(verdict.confidence, 0)
  assert.equal(verdict.primary, null)
  assert.ok(verdict.reasons.length > 0)
})

await test('an on-topic paper is judged worth archiving with a reason', () => {
  const verdict = analyseOffline({
    title: 'Neural Enhanced Adaptive Polynomial Chaos Expansion for Uncertainty Quantification',
    abstract: 'We propose a semi-supervised polynomial chaos expansion that improves surrogate accuracy for reliability analysis.',
  })
  assert.equal(verdict.worthArchiving, true)
  assert.ok(verdict.confidence >= CONFIDENCE_ACCEPT)
  assert.equal(verdict.primary, 'uncertainty_analysis/polynomial_chaos')
  assert.ok(verdict.reasons.join(' ').includes('多项式混沌'))
  assert.ok(verdict.keywords.length > 0)
})

await test('a short abstract is flagged for review', () => {
  const verdict = analyseOffline({ title: 'Bayesian Neural Network Calibration', abstract: 'Short.' })
  assert.ok(verdict.reasons.some((reason) => reason.includes('复核')))
})

await test('normaliseVerdict rejects an invented category', () => {
  assert.equal(normaliseVerdict({
    worthArchiving: true, confidence: 0.9, primary: 'made_up/category', reasons: ['x'],
  }), null)
  // A rejection may name no category at all.
  const rejected = normaliseVerdict({ worthArchiving: false, confidence: 0.2, primary: null, reasons: ['无关'] })
  assert.equal(rejected.worthArchiving, false)
  assert.equal(rejected.primary, null)
})

await test('normaliseVerdict clamps confidence and drops unknown secondaries', () => {
  const verdict = normaliseVerdict({
    worthArchiving: true,
    confidence: 4.2,
    primary: 'uncertainty_analysis/polynomial_chaos',
    secondary: ['not/a/path', 'uncertainty_analysis/sensitivity_analysis'],
    reasons: ['理由一'],
    keywords: ['pce'],
  })
  assert.equal(verdict.confidence, 1)
  assert.deepEqual(verdict.secondary, ['uncertainty_analysis/sensitivity_analysis'])
  assert.equal(verdict.method, 'model')
})

await test('normaliseVerdict refuses non-objects', () => {
  assert.equal(normaliseVerdict(null), null)
  assert.equal(normaliseVerdict('nope'), null)
  assert.equal(normaliseVerdict([]), null)
})

await test('analyseWithModel reads a JSON answer out of surrounding prose', async () => {
  const answer = 'Here is my judgement:\n'
    + '{"worthArchiving": true, "confidence": 0.8, "primary": "uncertainty_analysis/uncertainty_calibration",'
    + ' "secondary": [], "reasons": ["提出了新的校准方法"], "keywords": ["calibration"]}\n'
    + 'That is all.'
  const stream = async function* stream() {
    yield { type: 'text-delta', text: answer }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  const result = await analysePaper(
    { title: 'A Calibration Method', abstract: 'We calibrate models.' },
    { stream, route: { provider: 'p', model: 'm' } },
  )
  assert.equal(result.verdict.method, 'model')
  assert.equal(result.verdict.primary, 'uncertainty_analysis/uncertainty_calibration')
  assert.equal(result.note, undefined)
})

await test('a failed model call falls back to keyword scoring and says so', async () => {
  const stream = async function* stream() {
    yield { type: 'finish', reason: { kind: 'error', failure: { code: 'boom', message: 'provider down' } } }
  }
  const result = await analysePaper(
    { title: 'Sobol Sensitivity Analysis for Reliability', abstract: '' },
    { stream, route: { provider: 'p', model: 'm' } },
  )
  assert.equal(result.verdict.method, 'offline')
  assert.ok(typeof result.note === 'string' && result.note.includes('provider down'))
})

await test('a model answer with no JSON falls back rather than rejecting silently', async () => {
  const stream = async function* stream() {
    yield { type: 'text-delta', text: 'I think this paper is quite good.' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  const result = await analysePaper(
    { title: 'Gaussian Process Surrogate Modeling', abstract: 'We build a kriging surrogate.' },
    { stream, route: { provider: 'p', model: 'm' } },
  )
  assert.equal(result.verdict.method, 'offline')
  assert.ok(result.verdict.primary === 'multiscale_modeling/surrogate_modeling')
})

await test('offline mode never calls the model', async () => {
  let called = false
  const stream = async function* stream() {
    called = true
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  await analysePaper(
    { title: 'Polynomial Chaos Expansion', abstract: '' },
    { stream, route: { provider: 'p', model: 'm' }, mode: 'offline' },
  )
  assert.equal(called, false)
})

await test('a verdict truncated at the token ceiling is still recovered', async () => {
  // The closing brace and the rest of the reasons are missing, as happens when a
  // reply hits maxTokens. The answer still states a usable verdict.
  const truncated = '{"worthArchiving": true, "confidence": 0.88,'
    + ' "primary": "uncertainty_analysis/polynomial_chaos", "secondary": [],'
    + ' "reasons": ["提出了深度 PCE 方法", "给出正交基与统计量推断流程"'
  const stream = async function* stream() {
    yield { type: 'text-delta', text: truncated }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  const result = await analysePaper(
    { title: 'Deep Polynomial Chaos Expansion', abstract: 'We propose ...' },
    { stream, route: { provider: 'p', model: 'm' } },
  )
  assert.equal(result.verdict.method, 'model', 'a truncated answer should still yield a model verdict')
  assert.equal(result.verdict.worthArchiving, true)
  assert.equal(result.verdict.primary, 'uncertainty_analysis/polynomial_chaos')
})

await test('a fenced JSON block is read even with prose around it', async () => {
  const answer = '判断如下：\n```json\n{"worthArchiving": true, "confidence": 0.7,'
    + ' "primary": "multiscale_reliability/reliability_analysis", "secondary": [],'
    + ' "reasons": ["提出可靠度计算方法"], "keywords": ["reliability"]}\n```\n以上。'
  const stream = async function* stream() {
    yield { type: 'text-delta', text: answer }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  const result = await analysePaper(
    { title: 'A Reliability Method', abstract: 'We compute failure probability.' },
    { stream, route: { provider: 'p', model: 'm' } },
  )
  assert.equal(result.verdict.method, 'model')
  assert.equal(result.verdict.primary, 'multiscale_reliability/reliability_analysis')
})

await test('an unparsable answer is retried once, then falls back', async () => {
  let calls = 0
  const stream = async function* stream() {
    calls += 1
    // First attempt: prose only. Second attempt: a valid verdict.
    if (calls === 1) {
      yield { type: 'text-delta', text: 'This paper looks relevant to me.' }
      yield { type: 'finish', reason: { kind: 'stop' } }
      return
    }
    yield {
      type: 'text-delta',
      text: '{"worthArchiving": true, "confidence": 0.8, "primary": "uncertainty_analysis/sensitivity_analysis",'
        + ' "secondary": [], "reasons": ["提出新的敏感性指标"], "keywords": ["sobol"]}',
    }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  const result = await analysePaper(
    { title: 'A New Sensitivity Index', abstract: 'We study variance-based indices.' },
    { stream, route: { provider: 'p', model: 'm' } },
  )
  assert.equal(calls, 2, 'an unparsable answer should be retried once')
  assert.equal(result.verdict.method, 'model')
})

await test('a transport failure is not retried', async () => {
  let calls = 0
  const stream = async function* stream() {
    calls += 1
    yield { type: 'finish', reason: { kind: 'error', failure: { code: 'down', message: 'provider down' } } }
  }
  const result = await analysePaper(
    { title: 'Sobol Sensitivity Analysis', abstract: '' },
    { stream, route: { provider: 'p', model: 'm' } },
  )
  assert.equal(calls, 1, 'a transport failure should not be retried')
  assert.equal(result.verdict.method, 'offline')
})

console.log(`\n${passed} archive analysis tests passed`)
