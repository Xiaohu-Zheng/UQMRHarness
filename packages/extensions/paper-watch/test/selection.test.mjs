/**
 * Unit tests for PMLR volume selection: which volumes a sweep reads, per series.
 */
import assert from 'node:assert/strict'
import { selectVolumes } from '../lib/sources.js'

let passed = 0
function test(name, body) {
  body()
  passed += 1
  console.log(`ok ${name}`)
}

/** Volume descriptors as `parseVolumeIndex` produces them. */
const volumes = [
  { id: 'v350', series: 'volume', number: 350, reissueNumber: null, title: 'ECAF', url: 'https://proceedings.mlr.press/v350/' },
  { id: 'v348', series: 'volume', number: 348, reissueNumber: null, title: 'UKAI', url: 'https://proceedings.mlr.press/v348/' },
  { id: 'v340', series: 'volume', number: 340, reissueNumber: null, title: 'MLHC', url: 'https://proceedings.mlr.press/v340/' },
  { id: 'r16', series: 'reissue', number: null, reissueNumber: 16, title: 'UAI 2018', url: 'https://proceedings.mlr.press/r16/' },
  { id: 'r1', series: 'reissue', number: null, reissueNumber: 1, title: 'AISTATS 1997', url: 'https://proceedings.mlr.press/r1/' },
  { id: 'r0', series: 'reissue', number: null, reissueNumber: 0, title: 'AISTATS 1995', url: 'https://proceedings.mlr.press/r0/' },
]

const source = (overrides = {}) => ({
  id: 'pmlr', kind: 'pmlr', title: 'PMLR', url: 'https://proceedings.mlr.press/',
  recentVolumes: -1, volumes: [], keywords: [], includeAbstracts: true, ...overrides,
})

test('the full sweep covers both PMLR series', () => {
  const selected = selectVolumes(volumes, source(), [])
  assert.deepEqual(selected.map((volume) => volume.id).sort(), ['r0', 'r1', 'r16', 'v340', 'v348', 'v350'])
})

test('a full sweep never drops an unnumbered reissue', () => {
  // `parseVolumeIndex` yields number: null for every reissue; the old selector
  // filtered those out, which is how 17 reissue volumes went unindexed.
  const selected = selectVolumes(volumes, source(), [])
  const reissues = selected.filter((volume) => volume.series === 'reissue')
  assert.equal(reissues.length, 3)
})

test('a narrow window applies per series, not across both', () => {
  const selected = selectVolumes(volumes, source({ recentVolumes: 2 }), [])
  const ids = selected.map((volume) => volume.id).sort()
  // The newest 2 numbered volumes plus the newest 2 reissues.
  assert.deepEqual(ids, ['r1', 'r16', 'v348', 'v350'])
})

test('explicitly listed volumes are always included', () => {
  const selected = selectVolumes(volumes, source({ recentVolumes: 1, volumes: ['v340', 'r0'] }), [])
  const ids = selected.map((volume) => volume.id).sort()
  assert.ok(ids.includes('v340'), 'explicit volume missing')
  assert.ok(ids.includes('r0'), 'explicit reissue missing')
})

test('already-tracked volumes stay in scope outside the window', () => {
  const selected = selectVolumes(volumes, source({ recentVolumes: 1 }), ['v340', 'r0'])
  const ids = selected.map((volume) => volume.id)
  assert.ok(ids.includes('v340'))
  assert.ok(ids.includes('r0'))
})

test('an empty model yields no targets', () => {
  assert.deepEqual(selectVolumes([], source(), []), [])
})

console.log(`\n${passed} selection tests passed`)
