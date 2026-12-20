import { restExample } from './docs/request.mjs'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseLines, score } from './docs/score.mjs'
import { audit } from './docs/argument-audit/experiment.mjs'

const cases = parseLines(readFileSync('docs/cases.jsonl', 'utf8'))
const tools = JSON.parse(readFileSync('docs/tools.json', 'utf8'))
const reference = cases.map(({ id, expected }) => ({ id, ...expected }))
const run = rows => score(cases, rows, tools)

test('the argument audit distinguishes lost values from scoring differences', () => {
  for (const [rule, modified, correct, both] of [
    ['falsy', 15, 86, 40], ['shallow', 10, 91, 43], ['zero', 12, 88, 42],
    ['false', 3, 98, 48], ['preserve', 0, 100, 50]
  ]) {
    const result = audit(cases, tools, rule)
    assert.deepEqual([result.actions, result.modified, result.correct, result.both], [100, modified, correct, both])
  }
  const { dropped } = audit(cases, tools, 'falsy')
  assert.deepEqual(dropped.filter(d => d.passed).map(d => d.id), ['26b'])
  assert.equal(dropped.find(d => d.id === '35b').field, 'legs[1].max_stops')
})

test('every pair has two different decisions and both score correctly', () => {
  for (let i = 0; i < cases.length; i += 2) {
    const a = cases[i], b = cases[i + 1]
    assert.equal(a.pair, b.pair)
    assert.notDeepEqual(a.expected, b.expected)
  }
  assert.deepEqual(run(reference), {
    total: 100, submitted: 100, actions: 100, correct: 100, pairs: 50, both: 50, misses: []
  })
})

test('equivalent shorthand, leg overrides and airline ordering are accepted', () => {
  const predictions = structuredClone(reference)
  const args = id => predictions.find(row => row.id === id).arguments
  args('01a').market = 'US'
  args('01a').checked_bags = 0
  args('25a').airlines_exclude.reverse()
  const flight = args('31a')
  const { origin, destination, departure_date, return_date } = flight
  predictions.find(row => row.id === '31a').arguments = { legs: [
    { origin, destination, departure_date },
    { origin: destination, destination: origin, departure_date: return_date }
  ] }
  const trip = args('35b')
  delete trip.max_stops
  trip.legs[0].max_stops = 1
  trip.legs[2].max_stops = 1
  assert.equal(run(predictions).both, 50)
})

test('false and zero are meaningful, leg order matters and missing predictions fail', () => {
  const rows = structuredClone(reference.slice(0, -1))
  const args = id => rows.find(row => row.id === id).arguments
  delete args('01a').max_stops
  delete args('11b').stay_days
  args('32a').legs.reverse()
  args('43b').allow_third_party = true
  args('46a').reason = 'preselection_intended'
  rows[1].name = 'search_flights'
  const result = run(rows)
  assert.equal(result.actions, 98)
  assert.equal(result.correct, 93)
  assert.equal(result.both, 44)
  assert.deepEqual(result.misses.map(m => m.id), ['01a', '01b', '11b', '32a', '43b', '46a', '50b'])
})

test('mistyped fields, extra arguments and mixed route forms do not get credit', () => {
  const rows = structuredClone(reference)
  rows[0].arguments.adults = '2'
  rows[1].arguments.currency = 'USD'
  rows.find(row => row.id === '31b').arguments.origin = 'JFK'
  assert.equal(run(rows).correct, 97)
})

test('bad JSON, unknown IDs and duplicate submissions produce clear errors', () => {
  assert.throws(() => parseLines('abc'), /Line 1/)
  assert.throws(() => parseLines('{"id":"a"}\n{"id":"a"}'), /Duplicate/)
  assert.throws(() => run([{ id: 'wrong' }]), /Unknown/)
  assert.throws(() => run([{ id: '01a', name: 'test', arguments: [] }]), /arguments/)
  assert.throws(() => run([reference[0], reference[0]]), /Duplicate/)
})

test('REST uses q, drops the MCP result cap and never sends a local action', () => {
  const rest = id => restExample(cases.find(c => c.id === id).expected)
  assert.deepEqual(rest('06a'), { method: 'GET', path: '/api/airports', query: { q: 'Portland', limit: 3 } })
  assert.equal(rest('29a').body.max_results, undefined)
  assert.equal(rest('29a').body.cabin_class, 'premium_economy')
  assert.equal(rest('46a'), null)
})
