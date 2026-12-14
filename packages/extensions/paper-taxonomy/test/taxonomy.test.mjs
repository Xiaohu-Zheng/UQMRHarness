/**
 * Tests for the shared taxonomy module: library shape, lookups, and prompt
 * rendering. The deeper scoring tests live in paper-watch's archive-analysis
 * suite, which consumes this module through its re-export.
 */
import assert from 'node:assert/strict'
import {
  CATEGORIES, DIRECTIONS, directionOf, findCategory, taxonomyForPrompt,
} from '../taxonomy.js'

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

await test('findCategory resolves real paths and rejects everything else', () => {
  assert.equal(findCategory('uncertainty_analysis/polynomial_chaos')?.zh, '多项式混沌展开')
  assert.equal(findCategory('uncertainty_analysis/not_a_category'), null)
  assert.equal(findCategory(''), null)
  assert.equal(findCategory(undefined), null)
})

await test('directionOf maps a path to its direction and rejects strangers', () => {
  assert.equal(directionOf('data_tools/data_fusion')?.id, 'data_tools')
  assert.equal(directionOf('no_such_direction/x'), null)
  assert.equal(directionOf(null), null)
})

await test('taxonomyForPrompt names every category once', () => {
  const prompt = taxonomyForPrompt()
  for (const category of CATEGORIES) {
    assert.ok(prompt.includes(category.path), `${category.path} missing from the prompt`)
  }
  assert.equal(prompt.split('\n').length, DIRECTIONS.length + CATEGORIES.length)
})

console.log(`\n${passed} test(s) passed`)
