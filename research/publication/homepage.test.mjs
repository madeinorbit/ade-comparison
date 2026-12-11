import assert from 'node:assert/strict'
import test from 'node:test'
import { claimReviewHash, createUnknownProfile, updateClaim } from '../lib.mjs'
import { buildPublicationFromProfiles } from './build.mjs'
import { buildDirectoryFromPublication, loadFacetDefinitions } from '../directory/build.mjs'
import { facetReviewHash } from '../directory/facets.mjs'

const date = '2026-12-11'
const repository = 'https://github.com/example/tool'
const homepage = 'https://tool.example.com'
const profileWebsite = 'https://profile.example.com'
const profile = () => createUnknownProfile({ id: 'tool', name: 'Tool', category: 'A',
  identity: { website: profileWebsite, repository },
}, { date, researcher: 'homepage-fixture' })
const publish = (profiles, registry, directory = true) =>
  buildPublicationFromProfiles(profiles, { date, format: 'products', registry, directory })
const directoryData = (publication, mappings = { tool: {} }) =>
  buildDirectoryFromPublication(publication, { mappings, formerNames: {} })

// Register identity and the sanitized profile are separate export records.
test('explicit register website wins over a repository-first source without rewriting profile identity', () => {
  for (const directory of [false, true]) {
    const input = profile()
    const registry = [{ id: 'tool', name: 'Tool', website: homepage,
      sources: [repository, homepage], scopeNote: 'Private register note', origin: 'private-lead' }]
    const before = structuredClone({ input, registry })
    const publication = publish([input], registry, directory)
    assert.deepEqual(publication.listings, [{ id: 'tool', name: 'Tool', website: homepage }])
    assert.equal(publication.products[0].website, profileWebsite)
    assert.equal(publication.products[0].repository, repository)
    assert.deepEqual({ input, registry }, before)
  }
})

test('register website fallback handles absent and null fields and empty source lists', () => {
  const cases = [
    { fields: { sources: [repository, homepage] }, expected: repository },
    { fields: { website: null, sources: [repository, homepage] }, expected: repository },
    { fields: { website: homepage, sources: [] }, expected: homepage },
    { fields: { website: homepage }, expected: homepage },
    { fields: { sources: [] }, expected: null },
    { fields: { website: null, sources: [] }, expected: null },
    { fields: {}, expected: null },
  ]
  for (const directory of [false, true]) for (const { fields, expected } of cases) {
    const publication = publish([], [{ id: 'listing', name: 'Listing', ...fields }], directory)
    assert.deepEqual(publication.listings, [{ id: 'listing', name: 'Listing', website: expected }])
  }
})

test('non-repository listing identities retain precedence in covered records, plain listings and index rows', () => {
  const registry = [
    { id: 'tool', name: 'Tool', website: homepage, sources: [repository] },
    { id: 'listing', name: 'Listing', website: 'https://listing.example.com', sources: [repository] },
    { id: 'fallback', name: 'Fallback', sources: [repository] },
    { id: 'empty', name: 'Empty', sources: [] },
  ]
  const publication = publish([profile()], registry)
  const before = structuredClone(publication)
  const data = directoryData(publication)
  const product = data.products.find(item => item.id === 'tool')
  assert.equal(product.researchStatus, 'covered')
  assert.equal(product.repository, repository)
  for (const [id, website] of [
    ['tool', homepage], ['listing', 'https://listing.example.com'], ['fallback', repository], ['empty', null],
  ]) {
    assert.equal(data.products.find(item => item.id === id).website, website, `${id}: product website`)
    assert.equal(data.index.products.find(item => item.id === id).website, website, `${id}: index website`)
  }
  for (const id of ['listing', 'fallback', 'empty']) {
    const listing = data.products.find(item => item.id === id)
    assert.equal(listing.researchStatus, 'not-researched')
    assert.deepEqual(Object.keys(listing).sort(), ['id', 'name', 'researchStatus', 'website'])
  }
  assert.deepEqual(publication, before)
})

test('repository matching reveals a homepage only for safe URL spelling differences', () => {
  const matching = [repository, `${repository}/`, `${repository}.git`, `${repository}.git/`,
    'https://GITHUB.COM:443/example/tool.git/']
  const different = ['http://github.com/example/tool', 'https://www.github.com/example/tool',
    'https://github.com/Example/tool', `${repository}/issues`, `${repository}?tab=readme`,
    `${repository}#readme`, 'https://gitlab.com/example/tool', 'https://github.com/example/other']
  for (const listing of [...matching, ...different]) {
    for (const explicit of [false, true]) {
      const registry = [{ id: 'tool', name: 'Tool', sources: [listing], ...(explicit ? { website: listing } : {}) }]
      const publication = publish([profile()], registry)
      const before = structuredClone(publication)
      const data = directoryData(publication)
      const expected = matching.includes(listing) ? profileWebsite : listing
      assert.equal(publication.listings[0].website, listing)
      assert.equal(data.products[0].website, expected, listing)
      assert.equal(data.index.products[0].website, expected, listing)
      assert.equal(data.products[0].repository, repository)
      assert.deepEqual(publication, before)
    }
  }
})

test('missing or repository-equivalent profile identity keeps the listing URL', () => {
  for (const identity of [
    { website: null }, { website: repository }, { website: `${repository}.git/` },
    { repository: null }, { repository: 'https://github.com/example/other' },
  ]) {
    const input = profile()
    Object.assign(input.identity, identity)
    const data = directoryData(publish([input], [{ id: 'tool', name: 'Tool', website: repository }]))
    assert.equal(data.products[0].website, repository)
    assert.equal(data.index.products[0].website, repository)
  }
  const data = directoryData(publish([], [{ id: 'listing', name: 'Listing', website: repository }]), {})
  assert.deepEqual(data.products[0], { id: 'listing', name: 'Listing', website: repository, researchStatus: 'not-researched' })
})

test('a sanitized profile can reveal a plain listing homepage while preserving its four-field shape', () => {
  const publication = publish([profile()], [{ id: 'tool', name: 'Tool', sources: [repository] }])
  const data = directoryData(publication, {})
  assert.deepEqual(data.products[0], { id: 'tool', name: 'Tool', website: profileWebsite, researchStatus: 'not-researched' })
  assert.equal(data.index.products[0].website, profileWebsite)
  assert.equal(publication.listings[0].website, repository)
})

test('profile identity still supplies register entries missing entirely', () => {
  const publication = publish([profile()], [])
  const covered = directoryData(publication).products[0]
  assert.equal(covered.website, profileWebsite)
  assert.equal(covered.repository, repository)
  const plain = directoryData(publication, {}).products[0]
  assert.deepEqual(plain, { id: 'tool', name: 'Tool', website: profileWebsite, researchStatus: 'not-researched' })
})

test('both homepage paths preserve sourced claims, typed receipts, dates and filter bitsets', () => {
  const input = profile()
  input.identity.website = null
  input.surfaces.push({ id: 'desktop', name: 'Local desktop', type: 'desktop' })
  input.evidence.push({ id: 'cli-docs', kind: 'documented', url: `${homepage}/docs`,
    title: 'Command-line client', locator: 'CLI section', sourceDate: null, retrievedAt: date,
    finding: 'The local tool exposes a command-line client.', visibility: 'public', commit: null, path: null })
  const claim = updateClaim(input, 'ACC-01', { support: 'partial', answer: 'The local tool exposes a command-line client.',
    availability: 'generally-available', delivery: 'native', scope: { surfaceIds: ['desktop'] },
    evidenceIds: ['cli-docs'], publication: 'public-candidate', checkedAt: date, nextReviewAt: '2027-04-10',
    limitations: ['Other access questions remain unknown.'] })
  claim.publication = 'public-reviewed'
  claim.review = { reviewer: 'homepage-claim-reviewer', date, contentHash: claimReviewHash(input, claim) }
  const registry = [{ id: 'tool', name: 'Tool', sources: [repository] }]
  const publication = publish([input], registry)
  const definition = loadFacetDefinitions().facets.find(facet => facet.id === 'cli')
  const entry = { value: 'yes', claimId: 'tool:ACC-01', evidenceIds: ['tool:cli-docs'],
    checkedAt: date, researcher: 'homepage-fixture', rationale: 'Documented command-line client.',
    contentHash: null, review: null }
  entry.contentHash = facetReviewHash(publication.products[0], 'cli', null, entry, definition)
  entry.review = { state: 'accepted', reviewer: 'homepage-facet-reviewer', date, contentHash: entry.contentHash }
  const mappings = { tool: { cli: entry } }
  const before = directoryData(publication, mappings)
  input.identity.website = profileWebsite
  const fromRepository = directoryData(publish([input], registry), mappings)
  registry[0].website = homepage
  const fromRegistry = directoryData(publish([input], registry), mappings)
  assert.equal(before.products[0].claims.length, 1)
  assert.equal(before.products[0].facets.cli.value, 'yes')
  assert.equal(before.products[0].facets.cli.verificationStatus, 'agent-cross-checked')
  assert.equal(before.products[0].website, repository)
  assert.equal(fromRepository.products[0].website, profileWebsite)
  assert.equal(fromRegistry.products[0].website, homepage)
  const withoutWebsite = ({ website: _website, ...record }) => record
  for (const after of [fromRepository, fromRegistry]) {
    assert.equal(after.products[0].facets.cli.value, 'yes')
    assert.equal(after.products[0].facets.cli.verificationStatus, 'agent-cross-checked')
    assert.deepEqual(after.products.map(withoutWebsite), before.products.map(withoutWebsite))
    assert.deepEqual(after.index.products.map(withoutWebsite), before.index.products.map(withoutWebsite))
    assert.deepEqual(after.index.bitsets, before.index.bitsets)
    assert.deepEqual(after.statusLog, before.statusLog)
    assert.deepEqual(after.lifecycleNotices, before.lifecycleNotices)
    assert.deepEqual(after.methodology, before.methodology)
  }
})
