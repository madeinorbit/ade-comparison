import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createUnknownProfile } from './lib.mjs'
import { buildBatch, inspectBatch } from './directory/batch.mjs'

const fixture = t => {
  const root = mkdtempSync(join(tmpdir(), 'catalog-batch-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8' })
  const write = (file, value) => {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), JSON.stringify(value))
  }
  const read = file => readFileSync(join(root, file), 'utf8')
  const profile = (id, name) => write('research/products/' + id + '.json', createUnknownProfile({ id, name }))
  const commit = () => {
    run('git', 'add', '.')
    run('git', '-c', 'user.email=batch@example.invalid', '-c', 'user.name=Batch test', 'commit', '-qm', 'Fixture')
  }
  run('git', 'init', '-q')
  for (const id of ['one', 'two', 'other']) {
    profile(id, id)
    write('research/directory/products/' + id + '.json', {})
  }
  write('research/registry.json', { products: [] })
  write('research/directory/former-names.json', {})
  write('research/screenshots/manifest.json', { screenshots: [{ productId: 'other' }] })
  return { root, run, write, read, profile, commit }
}

test('one multi-product build matches the standard package and review summary', t => {
  const { root, run, read, profile, commit } = fixture(t)
  for (const file of ['lib.mjs', 'schema.json', 'criteria.json', 'publication/config.json',
    'publication/build.mjs', 'publication/security.mjs', 'directory/build.mjs', 'directory/batch.mjs',
    'directory/facets.mjs', 'directory/security.mjs', 'directory/facets.json', 'notes/review-summary.mjs']) {
    const target = join(root, 'research', file)
    mkdirSync(dirname(target), { recursive: true })
    copyFileSync(new URL(file, import.meta.url), target)
  }
  const node = (...args) => run(process.execPath, ...args)
  node('research/directory/build.mjs')
  node('research/notes/review-summary.mjs')
  commit()
  const other = read('data/products/other.json')
  profile('one', 'One revised')
  profile('two', 'Two revised')
  const batch = (...args) => node('research/directory/batch.mjs', ...args, 'one', 'two')
  const before = read('data/index.json')
  assert.match(batch('--check'), /Checked input scope/)
  assert.equal(read('data/index.json'), before)
  const report = batch()
  assert.match(report, /Built one catalog for one, two/)
  for (const id of ['one', 'two']) assert.ok(report.includes('data/products/' + id + '.json'))
  assert.match(report, /research\/notes\/review.json/)
  assert.equal(read('data/products/other.json'), other)
  assert.equal(run('git', 'diff', '--cached', '--name-only'), '')
  node('research/directory/build.mjs', '--check')
  node('research/notes/review-summary.mjs', '--check')
})

test('scope includes staged, unstaged, untracked and shared record edits', t => {
  const { root, run, profile, write, commit } = fixture(t)
  commit()
  const inspect = (...ids) => inspectBatch(root, ids)
  assert.throws(() => inspect(), /distinct/)
  assert.throws(() => inspect('one', 'one'), /distinct/)
  assert.throws(() => inspect('one'), /No changed inputs/)
  profile('one', 'One revised')
  run('git', 'add', 'research/products/one.json')
  profile('two', 'Two revised')
  assert.throws(() => inspect('two'), /one.json/)
  assert.throws(() => inspect('one'), /two.json/)
  assert.equal(inspect('one', 'two').files.length, 2)
  profile('one', 'Edited after staging')
  assert.throws(() => inspect('one', 'two'), /partially staged/)
  profile('one', 'One revised')
  write('research/registry.json', { products: [{ id: 'one' }] })
  assert.equal(inspect('one', 'two').files.length, 3)
  write('research/products/unexpected.json', {})
  assert.throws(() => inspect('one', 'two'), /unexpected.json/)
  rmSync(join(root, 'research/products/unexpected.json'))
  write('research/screenshots/manifest.json', { screenshots: [{ productId: 'other', changed: true }] })
  assert.throws(() => inspect('one', 'two'), /Unrelated changes/)
})

test('a shared register can change several listings without profile edits', t => {
  const { root, write, commit } = fixture(t)
  commit()
  write('research/registry.json', { updatedAt: '2026-12-14', products: [{ id: 'one' }, { id: 'two' }] })
  assert.throws(() => inspectBatch(root, ['one']), /Unrelated changes/)
  assert.deepEqual(inspectBatch(root, ['one', 'two']).files, ['research/registry.json'])
  write('research/registry.json', { products: [{ id: 'one' }], schemaVersion: 999 })
  assert.throws(() => inspectBatch(root, ['one']), /Unrelated changes/)
})

test('rejects concurrent edits, unexpected outputs and failed builds before replacing files', async t => {
  const { root, read, write, profile, commit } = fixture(t)
  write('data/products/other.json', { original: true })
  write('research/notes/review.json', {})
  commit()
  profile('one', 'Revision')
  const call = build => buildBatch(root, ['one'], build)
  const prepare = temp => {
    mkdirSync(join(temp, 'data/products'), { recursive: true })
    writeFileSync(join(temp, 'data/products/other.json'), read('data/products/other.json'))
    writeFileSync(join(temp, 'review.json'), '{"updated":true}')
  }
  await assert.rejects(call(() => { throw new Error('Rejected input') }), /Rejected input/)
  await assert.rejects(call(temp => {
    prepare(temp)
    writeFileSync(join(temp, 'data/products/other.json'), '{}')
  }), /Unexpected generated change/)
  await assert.rejects(call(temp => {
    prepare(temp)
    profile('one', 'Concurrent revision')
  }), /Inputs changed/)
  assert.equal(read('research/notes/review.json'), '{}')
  assert.equal(read('data/products/other.json'), '{"original":true}')
  assert.equal(existsSync(join(root, '.catalog-batch')), false)
  write('data/index.json', { manual: true })
  await assert.rejects(call(prepare), /Unexpected change outside batch/)
})
