import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ademark, benchApp, benchCell } from '../src/lib/benchmarks.ts'
import type { BenchTest } from '../src/lib/benchmarks.ts'

test('an omitted test is not measured, while an absent app is not benchmarked', () => {
  const build: BenchTest = { id: 'C1/shipped', group: 'Build', label: 'Hidden tests passed', better: 'higher' }
  assert.equal(benchApp('capy')!.tests[build.id], undefined, 'the snapshot has an omitted test')
  assert.deepEqual(benchCell('capy', build), { text: 'Not measured', kind: 'gap' })
  assert.deepEqual(benchCell('not-a-benchmarked-product', build), { text: 'Not benchmarked', kind: 'none' })
})

test('explicit gaps retain their status and cause without a rank', t => {
  const benchmark: BenchTest = { id: 'regression/gap', group: 'Speed', label: 'Gap', better: 'lower' }
  const app = benchApp('bb')!
  t.after(() => { delete app.tests[benchmark.id] })
  for (const result of ['not measured', 'did not finish'] as const) {
    app.tests[benchmark.id] = { result, cause: 'Fixture cause from the benchmark' }
    assert.deepEqual(benchCell('bb', benchmark), {
      text: result === 'not measured' ? 'Not measured' : 'Did not finish', kind: 'gap', cause: 'Fixture cause from the benchmark',
    })
  }
})

test('measured zeroes rank normally, with missing results, gaps and the control excluded', t => {
  const benchmark: BenchTest = { id: 'regression/ranking', group: 'Tokens', label: 'Tokens', better: 'lower' }
  const zero = benchApp('bb')!, positive = benchApp('cloudroom')!, gap = benchApp('capy')!
  const control = ademark.results.apps.find(a => ademark.mapping[a.id] === null)!
  t.after(() => { for (const app of [zero, positive, gap, control]) delete app.tests[benchmark.id] })
  zero.tests[benchmark.id] = { median: 0, min: 0, max: 0, runs: 1, unit: 'tokens' }
  positive.tests[benchmark.id] = { median: 10, min: 10, max: 10, runs: 1, unit: 'tokens' }
  gap.tests[benchmark.id] = { result: 'did not finish', cause: 'Fixture timeout' }
  control.tests[benchmark.id] = { median: 0, min: 0, max: 0, runs: 1, unit: 'tokens' }

  const cell = benchCell('bb', benchmark)
  assert.equal(cell.kind, 'value')
  assert.equal(cell.text, '0 tokens')
  assert.equal(cell.rank, 1)
  assert.equal(cell.of, 2)
  assert.equal(cell.control, '0 tokens')
  assert.equal(benchCell('cloudroom', benchmark).rank, 2)
  assert.deepEqual(benchCell('emdash', benchmark), { text: 'Not measured', kind: 'gap' })
  assert.equal(benchCell('capy', benchmark).rank, undefined)
})

test('missing extra measurements and control results do not invent values', t => {
  const benchmark: BenchTest = { id: 'regression/build', group: 'Build', label: 'Hidden tests passed', better: 'higher', extra: 'regression/time' }
  const app = benchApp('bb')!
  t.after(() => { delete app.tests[benchmark.id] })
  app.tests[benchmark.id] = { median: 5, min: 5, max: 5, runs: 1, unit: 'hidden test groups of 5' }
  const cell = benchCell('bb', benchmark)
  assert.equal(cell.text, '5 of 5')
  assert.equal(cell.of, 1)
  assert.equal(cell.control, undefined)
})
