// The rules written in both Swift and JavaScript, held to one table of cases (#999). Tests/SharedCases/
// holds the input and the result; the Swift side reads the same file (SharedCaseTests.swift).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Index } from '../search.js'

const table = (name) =>
  JSON.parse(readFileSync(new URL(`../../Tests/SharedCases/${name}.json`, import.meta.url), 'utf8'))

for (const { name, lines, query, matches } of table('search').cases) {
  test(`shared search case: ${name}`, () => {
    const { places } = new Index([{ id: 'n', name: 'n', pages: [lines] }]).find(query)
    assert.equal(
      places.reduce((sum, place) => sum + place.matches, 0),
      matches,
    )
  })
}
