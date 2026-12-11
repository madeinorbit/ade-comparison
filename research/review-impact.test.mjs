import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { claimReviewHash, createUnknownProfile, updateClaim, validateProfile } from './lib.mjs'
import { buildPublicationFromProfiles } from './publication/build.mjs'
import { facetReviewHash } from './directory/facets.mjs'
import { reviewImpact } from './directory/impact.mjs'

const date = '2026-11-16'
const definitions = JSON.parse(readFileSync(new URL('./directory/facets.json', import.meta.url), 'utf8'))
const definition = id => definitions.facets.find(item => item.id === id)

function fixture() {
  const profile = createUnknownProfile({ id: 'fixture', name: 'Fixture',
    identity: { website: 'https://fixture.example.com' },
    surfaces: [{ id: 'desktop', name: 'Desktop', type: 'desktop' }, { id: 'web', name: 'Web', type: 'web' },
      { id: 'unused', name: 'Unused client', type: 'mobile' }],
  }, { date, researcher: 'researcher' })
  profile.evidence.push({ id: 'docs', kind: 'documented', url: 'https://fixture.example.com/docs',
    title: 'Client access', locator: 'CLI and desktop', sourceDate: null, retrievedAt: date,
    finding: 'The desktop client runs a CLI on macOS. The web client dispatches local work.', visibility: 'public', commit: null, path: null })
  const claim = updateClaim(profile, 'ACC-01', { answer: 'The desktop client runs a CLI on macOS.',
    support: 'partial', limitations: ['Other clients are unverified.'], availability: 'generally-available', delivery: 'native',
    scope: { surfaceIds: ['desktop'] }, evidenceIds: ['docs'], publication: 'public-reviewed' })
  claim.review = { reviewer: 'claim-reviewer', date, contentHash: claimReviewHash(profile, claim) }
  const other = updateClaim(profile, 'RUN-01', { answer: 'The web client dispatches local work.',
    support: 'partial', limitations: ['Other execution modes are unverified.'], availability: 'generally-available', delivery: 'native',
    scope: { surfaceIds: ['web'] }, evidenceIds: ['docs'], publication: 'public-reviewed' })
  other.review = { reviewer: 'claim-reviewer', date, contentHash: claimReviewHash(profile, other) }
  const product = buildPublicationFromProfiles([profile], { date, format: 'products', directory: true }).products[0]
  const mappings = { 'desktop-os': {}, execution: {} }
  for (const [id, option, claimId] of [['cli', null, claim.id], ['desktop-os', 'macos', claim.id], ['execution', 'local', other.id]]) {
    const entry = { value: 'yes', claimId, evidenceIds: ['fixture:docs'], checkedAt: date,
      rationale: 'Documented desktop client access.', researcher: 'mapping-researcher', contentHash: '', review: null }
    entry.contentHash = facetReviewHash(product, id, option, entry, definition(id))
    entry.review = { state: 'accepted', reviewer: 'mapping-reviewer', date, contentHash: entry.contentHash }
    if (option) mappings[id][option] = entry
    else mappings[id] = entry
  }
  return { profile, mappings, product, claim }
}

test('preflight detects resolved metadata changes despite equal legacy claim hashes', () => {
  const f = fixture(), candidate = structuredClone(f.profile)
  candidate.surfaces[0].name = 'Renamed desktop'
  const original = JSON.stringify({ before: f.profile, candidate, mappings: f.mappings })
  assert.equal(claimReviewHash(candidate, candidate.claims.find(row => row.id === f.claim.id)), f.claim.review.contentHash)
  assert.deepEqual(validateProfile(candidate), [])
  const report = reviewImpact(f.profile, candidate, f.mappings, definitions, date)
  assert.deepEqual(report.requiredReviewResets, ['fixture:ACC-01'])
  assert.deepEqual(report.claims.map(row => row.claimId), ['fixture:ACC-01'])
  const claim = report.claims[0]
  assert.equal(claim.resolvedSurfaceChanged, true)
  assert.equal(claim.before.hash, claim.candidate.hash)
  assert.notDeepEqual(claim.before.surfaces, claim.candidate.surfaces)
  assert.equal(claim.candidate.reviewMatches, true)
  assert.equal(claim.afterRequiredReviewResets.reviewPresent, false)
  assert.equal(claim.afterRequiredReviewResets.publication, 'public-candidate')
  const affected = report.mappings.filter(row => row.candidateLosesValue)
  assert.deepEqual(affected.map(row => row.key), ['cli', 'desktop-os:macos'])
  for (const row of affected) {
    assert.equal(row.before.receipt.verificationStatus, 'agent-cross-checked')
    assert.equal(row.candidate.findingEligible, true)
    assert.equal(row.candidate.bound, false)
    assert.notEqual(row.before.hash, row.candidate.hash)
    assert.notEqual(row.candidate.hash, row.afterRequiredReviewResets.hash)
    assert.equal(row.afterRequiredReviewResets.receipt.value, 'unknown')
  }
  assert.equal(report.mappings.find(row => row.key === 'execution:local').changed, false)
  assert.equal(JSON.stringify({ before: f.profile, candidate, mappings: f.mappings }), original)
})

test('unchanged legacy receipts survive unrelated surface edits and ordering', () => {
  const f = fixture(), candidate = structuredClone(f.profile)
  candidate.surfaces[0] = Object.fromEntries(Object.entries(candidate.surfaces[0]).reverse())
  candidate.surfaces[2].name = 'Unused renamed client'
  candidate.surfaces.push({ id: 'new-client', name: 'New client', type: 'web' })
  candidate.surfaces.reverse()
  candidate.context.note = 'Unrelated note'
  const report = reviewImpact(f.profile, candidate, f.mappings, definitions, date)
  assert.deepEqual(report.requiredReviewResets, [])
  assert.deepEqual(report.claims, [])
  assert.ok(report.mappings.every(row => !row.changed && !row.candidateLosesValue && !row.resetLosesValue))
  assert.deepEqual(report.validationErrors.candidate, [])
})

test('type edits and missing references report every affected claim and validation blocker', () => {
  const f = fixture()
  for (const mutate of [p => p.surfaces[0].type = 'web', p => p.surfaces.shift()]) {
    const candidate = structuredClone(f.profile); mutate(candidate)
    const report = reviewImpact(f.profile, candidate, f.mappings, definitions, date)
    assert.deepEqual(report.requiredReviewResets, ['fixture:ACC-01'])
    assert.deepEqual(report.surfaces[0].claimIds, ['fixture:ACC-01'])
    assert.deepEqual(report.mappings.filter(row => row.resetLosesValue).map(row => row.key), ['cli', 'desktop-os:macos'])
    if (candidate.surfaces.length < f.profile.surfaces.length)
      assert.match(report.validationErrors.afterRequiredReviewResets.join('\n'), /missing surface desktop/)
  }
})

test('already reset candidates and inherited rejected/stale mapping reviews stay unchanged', () => {
  const f = fixture()
  f.mappings.cli.review = { ...f.mappings.cli.review, state: 'changes-requested', note: 'Retain the scope objection.' }
  f.mappings['desktop-os'].macos.contentHash = '0'.repeat(64)
  const candidate = structuredClone(f.profile)
  candidate.surfaces[0].name = 'Actual desktop rename'
  const claim = candidate.claims.find(row => row.id === f.claim.id)
  claim.review = null; claim.publication = 'public-candidate'
  const original = JSON.stringify({ before: f.profile, candidate, mappings: f.mappings })
  const report = reviewImpact(f.profile, candidate, f.mappings, definitions, date)
  assert.deepEqual(report.requiredReviewResets, [])
  assert.ok(report.mappings.every(row => !row.candidateLosesValue && !row.resetLosesValue))
  for (const row of report.mappings) {
    assert.equal(row.before.contentHash, row.candidate.contentHash)
    assert.equal(row.before.reviewHash, row.candidate.reviewHash)
    assert.deepEqual(row.candidate, row.afterRequiredReviewResets)
  }
  assert.equal(report.mappings[0].candidate.reviewState, 'changes-requested')
  assert.equal(report.mappings[1].before.bound, false)
  assert.equal(JSON.stringify({ before: f.profile, candidate, mappings: f.mappings }), original)
})

function cliFixture(t, f) {
  const root = mkdtempSync(resolve(tmpdir(), 'ade-preflight-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  // Only the read-only CLI and its small contract modules, never a project copy.
  for (const file of ['directory/author.mjs', 'directory/impact.mjs', 'directory/facets.mjs', 'directory/facets.json',
    'lib.mjs', 'criteria.json', 'schema.json', 'publication/build.mjs', 'publication/config.json']) {
    const target = resolve(root, 'research', file)
    mkdirSync(dirname(target), { recursive: true })
    copyFileSync(new URL(file, import.meta.url), target)
  }
  const profilePath = resolve(root, 'research/products/fixture.json')
  const mappingPath = resolve(root, 'research/directory/products/fixture.json')
  const candidatePath = resolve(root, 'candidate.json')
  for (const [path, value] of [[profilePath, f.profile], [mappingPath, f.mappings]]) {
    mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
  }
  return { paths: [profilePath, mappingPath, candidatePath], run(candidate) {
    writeFileSync(candidatePath, `${JSON.stringify(candidate, null, 2)}\n`)
    return spawnSync(process.execPath, [resolve(root, 'research/directory/author.mjs'), 'preflight', 'fixture', candidatePath], {
      cwd: root, encoding: 'utf8', env: { ...process.env, ADE_COMPARISON_PUBLICATION_DATE: date },
    })
  } }
}

test('read-only preflight CLI reports loss and never rewrites canonical or candidate bytes', t => {
  const f = fixture(), cli = cliFixture(t, f)
  const noOp = cli.run(f.profile)
  assert.equal(noOp.status, 0, noOp.stderr)
  const candidate = structuredClone(f.profile)
  candidate.surfaces[0].name = 'Renamed desktop'
  const canonicalBefore = cli.paths.slice(0, 2).map(path => readFileSync(path, 'utf8'))
  const result = cli.run(candidate)
  assert.equal(result.status, 1, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.deepEqual(report.requiredReviewResets, ['fixture:ACC-01'])
  assert.deepEqual(report.mappings.filter(row => row.candidateLosesValue).map(row => row.key), ['cli', 'desktop-os:macos'])
  assert.deepEqual(cli.paths.slice(0, 2).map(path => readFileSync(path, 'utf8')), canonicalBefore)
  assert.equal(readFileSync(cli.paths[2], 'utf8'), `${JSON.stringify(candidate, null, 2)}\n`)
})
