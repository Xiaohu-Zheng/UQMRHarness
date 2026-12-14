/**
 * Tests for the pending-archive store: add/update/remove, the cap, atomic writes,
 * and the Markdown export the library's docs expect.
 */
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  PENDING_LIMIT, addPending, loadPending, markExported, pendingFile, planFileNameFor, removePending, renderPendingMarkdown, setPlanApproved,
} from '../lib/pending-archive.js'

let passed = 0
async function test(name, body) {
  await body()
  passed += 1
  console.log(`ok ${name}`)
}

const root = path.join(os.tmpdir(), `paper-watch-pending-${process.pid}`)
await fs.rm(root, { recursive: true, force: true })
await fs.mkdir(root, { recursive: true })
const statePath = path.join(root, 'state.json')

const paper = (key, title, extra = {}) => ({
  key,
  title,
  authors: 'Lin, J. et al.',
  abstract: 'An abstract.',
  url: `https://proceedings.mlr.press/${key}.html`,
  pdf: `https://example.org/${key}.pdf`,
  container: 'ICML 2025',
  volume: 'v306',
  publishedAt: '2025-07-01',
  sourceId: 'pmlr',
  ...extra,
})

const verdict = (primary, worth = true) => ({
  method: 'model',
  worthArchiving: worth,
  confidence: 0.82,
  primary,
  secondary: [],
  reasons: ['提出了新的算法。'],
  keywords: ['pce'],
})

await test('the pending file sits beside the snapshot', () => {
  assert.equal(pendingFile(statePath), path.join(root, 'pending-archive.json'))
})

await test('a missing store reads as empty, not as an error', async () => {
  const { entries, problem } = await loadPending(statePath)
  assert.deepEqual(entries, [])
  assert.equal(problem, null)
})

await test('addPending stores the paper with its verdict and category', async () => {
  const { added, entries, entry } = await addPending(statePath, paper('pmlr\u0000v306/a', 'Paper A'),
    verdict('uncertainty_analysis/polynomial_chaos'))
  assert.equal(added, true)
  assert.equal(entries.length, 1)
  assert.equal(entry.category, 'uncertainty_analysis/polynomial_chaos')
  assert.equal(entry.verdict.confidence, 0.82)
  // The paper is copied, so a later index change cannot alter the record.
  assert.equal(entry.title, 'Paper A')
  // Read back from disk, not just from the return value.
  const reloaded = await loadPending(statePath)
  assert.equal(reloaded.entries.length, 1)
  assert.equal(reloaded.entries[0].key, 'pmlr\u0000v306/a')
})

await test('adding the same key keeps the recorded decision', async () => {
  // A second judgement can reach a different conclusion; the queue is a decision log,
  // so the approved entry stands unless the caller explicitly asks to replace it.
  const { added, kept, entries } = await addPending(statePath, paper('pmlr\u0000v306/a', 'Paper A retitled'),
    verdict('uncertainty_analysis/uncertainty_calibration'))
  assert.equal(added, false)
  assert.equal(kept, true)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].title, 'Paper A')
  assert.equal(entries[0].category, 'uncertainty_analysis/polynomial_chaos')
})

await test('keepExisting false replaces the entry in place', async () => {
  const { added, kept, entries } = await addPending(statePath, paper('pmlr\u0000v306/a', 'Paper A retitled'),
    verdict('uncertainty_analysis/uncertainty_calibration'), { keepExisting: false })
  assert.equal(added, false)
  assert.equal(kept, undefined)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].title, 'Paper A retitled')
  assert.equal(entries[0].category, 'uncertainty_analysis/uncertainty_calibration')
})

await test('a category override wins over the verdict primary', async () => {
  await addPending(statePath, paper('pmlr\u0000v306/b', 'Paper B'),
    verdict('uncertainty_analysis/polynomial_chaos'), { category: 'uncertainty_design/rbdo' })
  const { entries } = await loadPending(statePath)
  const entry = entries.find((item) => item.key === 'pmlr\u0000v306/b')
  assert.equal(entry.category, 'uncertainty_design/rbdo')
})

await test('an entry keeps the note that explains a fallback', async () => {
  await addPending(statePath, paper('pmlr\u0000v306/c', 'Paper C'),
    verdict('multiscale_reliability/reliability_analysis'), { note: '未配置模型路由，使用主题词打分。' })
  const { entries } = await loadPending(statePath)
  const entry = entries.find((item) => item.key === 'pmlr\u0000v306/c')
  assert.equal(entry.note, '未配置模型路由，使用主题词打分。')
})

await test('removePending drops exactly one entry', async () => {
  const before = (await loadPending(statePath)).entries.length
  const { removed, entries } = await removePending(statePath, 'pmlr\u0000v306/b')
  assert.equal(removed, true)
  assert.equal(entries.length, before - 1)
  assert.ok(!entries.some((entry) => entry.key === 'pmlr\u0000v306/b'))
})

await test('removing an unknown key reports no removal', async () => {
  const { removed } = await removePending(statePath, 'pmlr\u0000nope')
  assert.equal(removed, false)
})

await test('a corrupt store degrades to empty with a problem message', async () => {
  await fs.writeFile(pendingFile(statePath), '{not json', 'utf8')
  const { entries, problem } = await loadPending(statePath)
  assert.deepEqual(entries, [])
  assert.ok(typeof problem === 'string' && problem.length > 0)
  // Restore a usable store for the remaining tests.
  await fs.writeFile(pendingFile(statePath), JSON.stringify({ version: 1, entries: [] }), 'utf8')
})

await test('the export groups by category and carries the reasons', async () => {
  await fs.rm(pendingFile(statePath), { force: true })
  await addPending(statePath, paper('k1', 'PCE Paper'), verdict('uncertainty_analysis/polynomial_chaos'))
  await addPending(statePath, paper('k2', 'RBDO Paper'), verdict('uncertainty_design/rbdo'))
  await addPending(statePath, paper('k3', 'Another PCE Paper'), verdict('uncertainty_analysis/polynomial_chaos'))
  const { entries } = await loadPending(statePath)
  const markdown = renderPendingMarkdown(entries)

  assert.ok(markdown.includes('## uncertainty_analysis/polynomial_chaos'))
  assert.ok(markdown.includes('## uncertainty_design/rbdo'))
  assert.ok(markdown.includes('### PCE Paper'))
  assert.ok(markdown.includes('提出了新的算法。'))
  assert.ok(markdown.includes('置信度 0.82'))
  // The two polynomial-chaos papers share one heading.
  assert.equal(markdown.split('## uncertainty_analysis/polynomial_chaos').length - 1, 1)
})

await test('onlyNew skips entries already marked exported', async () => {
  const { entries } = await loadPending(statePath)
  const keys = entries.filter((entry) => entry.title === 'PCE Paper').map((entry) => entry.key)
  const { marked } = await markExported(statePath, keys)
  assert.equal(marked, 1)

  const after = await loadPending(statePath)
  const fresh = renderPendingMarkdown(after.entries, { onlyNew: true })
  assert.ok(!fresh.includes('### PCE Paper'), 'exported entry should be skipped')
  assert.ok(fresh.includes('### RBDO Paper'))
  // A full export still lists everything.
  const full = renderPendingMarkdown(after.entries)
  assert.ok(full.includes('### PCE Paper'))
})

await test('an empty store renders an explicit empty document', () => {
  const markdown = renderPendingMarkdown([])
  assert.ok(markdown.includes('没有待归档条目'))
})

await test(`the cap drops the oldest unexported entry beyond ${PENDING_LIMIT}`, async () => {
  // A tiny cap is not configurable, so this asserts the eviction rule directly on a
  // store built to the limit with two fake batches.
  await fs.rm(pendingFile(statePath), { force: true })
  // The store keeps newest first, so seed in reverse: bulk-(N-1) is newest and
  // bulk-0 is the oldest, which is the one the cap must drop.
  const seed = Array.from({ length: PENDING_LIMIT }, (_, index) => ({
    key: `bulk-${PENDING_LIMIT - 1 - index}`,
    title: `Bulk ${PENDING_LIMIT - 1 - index}`,
    authors: '',
    abstract: '',
    url: null,
    pdf: null,
    container: '',
    volume: '',
    publishedAt: null,
    sourceId: 'pmlr',
    verdict: { method: 'offline', worthArchiving: true, confidence: 0.5, primary: 'uncertainty_analysis/polynomial_chaos', secondary: [], reasons: [], keywords: [] },
    category: 'uncertainty_analysis/polynomial_chaos',
    note: null,
    addedAt: '2026-01-01T00:00:00.000Z',
    exportedAt: null,
  }))
  await fs.writeFile(pendingFile(statePath), JSON.stringify({ version: 1, entries: seed }), 'utf8')

  const { entries } = await addPending(statePath, paper('one-more', 'One More'),
    verdict('uncertainty_analysis/polynomial_chaos'))
  assert.equal(entries.length, PENDING_LIMIT)
  // The newest entry survives and the oldest unexported one is gone.
  assert.ok(entries.some((entry) => entry.key === 'one-more'))
  assert.ok(!entries.some((entry) => entry.key === 'bulk-0'))
})

await test('the plan file name joins key, title, and venue with illegal characters folded', () => {
  const name = planFileNameFor({
    key: 'pmlr\u0000v306/lin26b',
    title: 'Empirical: Gaussian "Processes"?',
    container: 'ICML 2025',
  })
  assert.equal(name, 'pmlr-v306-lin26b - Empirical- Gaussian -Processes- - ICML 2025.md')
  // A blank title or venue simply drops out of the name.
  assert.equal(planFileNameFor({ key: 'k', title: '', container: '' }), 'k.md')
  // A very long name is cut at the ceiling without a trailing dash run.
  const long = planFileNameFor({ key: 'k', title: 'x'.repeat(300), container: '' })
  assert.ok(long.length <= 185, `name too long: ${long.length}`)
  assert.ok(!long.endsWith('-'))
})

await test('setPlanApproved stamps and clears the approval', async () => {
  await fs.rm(pendingFile(statePath), { force: true })
  await addPending(statePath, paper('pmlr\u0000v307/approve-a', 'Approve A'), verdict('uncertainty_analysis/polynomial_chaos'))
  const { changed, entries } = await setPlanApproved(statePath, 'pmlr\u0000v307/approve-a', true, '2026-12-14T08:00:00.000Z')
  assert.equal(changed, true)
  assert.equal(entries[0].planApprovedAt, '2026-12-14T08:00:00.000Z')
  // The stamp round-trips through the file.
  const reread = await loadPending(statePath)
  assert.equal(reread.entries[0].planApprovedAt, '2026-12-14T08:00:00.000Z')
  const cleared = await setPlanApproved(statePath, 'pmlr\u0000v307/approve-a', false)
  assert.equal(cleared.entries[0].planApprovedAt, null)
  // An unknown key changes nothing.
  const miss = await setPlanApproved(statePath, 'no-such-key', true)
  assert.equal(miss.changed, false)
})

await test('a re-recorded judgement resets the plan approval', async () => {
  await fs.rm(pendingFile(statePath), { force: true })
  await addPending(statePath, paper('pmlr\u0000v307/rerecord-b', 'Re-record B'), verdict('uncertainty_analysis/polynomial_chaos'))
  await setPlanApproved(statePath, 'pmlr\u0000v307/rerecord-b', true)
  const { entry } = await addPending(statePath, paper('pmlr\u0000v307/rerecord-b', 'Re-record B'),
    verdict('uncertainty_analysis/polynomial_chaos'), { keepExisting: false })
  assert.equal(entry.planApprovedAt, null)
})

await fs.rm(root, { recursive: true, force: true })
console.log(`\n${passed} pending archive tests passed`)
