import { claimReviewHash, validateProfile } from '../lib.mjs'
import { directoryReviewInputs } from '../publication/build.mjs'
import { facetReviewHash, publicFacet } from './facets.mjs'

const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const keys = (left, right) => [...new Set([...left.keys(), ...right.keys()])].sort()
const surfaceStates = profile => new Map(profile.surfaces.map(({ id, name, type }) => [id, { id, name, type }]))
const resolvedSurfaces = (profile, claim) => claim.scope.surfaceIds.map(id => {
  const surface = profile.surfaces.find(item => item.id === id)
  return surface ? { id: surface.id, name: surface.name, type: surface.type } : null
})
const claimStates = profile => new Map(profile.claims.map(claim => {
  const hash = claimReviewHash(profile, claim)
  return [claim.id, { hash, publication: claim.publication, reviewPresent: !!claim.review,
    reviewMatches: claim.review?.contentHash === hash, surfaces: resolvedSurfaces(profile, claim) }]
}))

function mappingStates(product, mappings, definitions, date) {
  const result = new Map()
  for (const [facetId, record] of Object.entries(mappings)) {
    const definition = definitions.facets.find(item => item.id === facetId)
    if (!definition || facetId === 'lifecycle-status') throw new Error(`Invalid authored facet ${facetId}`)
    for (const [option, entry] of definition.multiple ? Object.entries(record) : [[null, record]]) {
      if (option !== null && !definition.options.some(item => item.id === option)) throw new Error(`Invalid facet option ${facetId}:${option}`)
      const hash = facetReviewHash(product, facetId, option, entry, definition)
      result.set(option === null ? facetId : `${facetId}:${option}`, {
        claimId: entry.claimId, contentHash: entry.contentHash, hash, bound: entry.contentHash === hash,
        reviewState: entry.review?.state ?? null, reviewHash: entry.review?.contentHash ?? null,
        reviewMatches: entry.review?.contentHash === hash,
        findingEligible: product.claims.some(claim => claim.claimId === entry.claimId),
        receipt: publicFacet(product, definition, option, entry, date),
      })
    }
  }
  return result
}

// Read-only comparison. Legacy claim hashes omit resolved surface metadata, so
// detect that change explicitly and show both the raw candidate's legacy gates
// and the consequence of required claim-review resets. Never modify inputs or
// rebind mappings; the reset projection is a detached diagnostic plan only.
export function reviewImpact(before, candidate, mappings, definitions, date) {
  if (before.id !== candidate.id) throw new Error('Preflight profiles must have the same product ID')
  const beforeClaims = claimStates(before), candidateClaims = claimStates(candidate)
  const changedResolved = keys(beforeClaims, candidateClaims).filter(id =>
    !equal(beforeClaims.get(id)?.surfaces ?? [], candidateClaims.get(id)?.surfaces ?? []))
  const reset = structuredClone(candidate), requiredReviewResets = []
  for (const claim of reset.claims) if (changedResolved.includes(claim.id)) {
    if (claim.review || claim.publication === 'public-reviewed') requiredReviewResets.push(claim.id)
    claim.review = null
    if (claim.publication === 'public-reviewed') claim.publication = 'public-candidate'
  }
  const resetClaims = claimStates(reset)
  const previousSurfaces = surfaceStates(before), nextSurfaces = surfaceStates(candidate)
  const snapshots = [before, candidate, reset].map(profile =>
    mappingStates(directoryReviewInputs(profile, date), mappings, definitions, date))
  const [beforeCells, candidateCells, resetCells] = snapshots
  return { product: before.id, date,
    inspected: { claims: keys(beforeClaims, candidateClaims).length, mappings: beforeCells.size },
    requiredReviewResets: requiredReviewResets.sort(),
    surfaces: keys(previousSurfaces, nextSurfaces).flatMap(id => {
      const previous = previousSurfaces.get(id) ?? null, next = nextSurfaces.get(id) ?? null
      return equal(previous, next) ? [] : [{ id, before: previous, candidate: next,
        claimIds: [...new Set([...before.claims, ...candidate.claims]
          .filter(claim => claim.scope.surfaceIds.includes(id)).map(claim => claim.id))].sort() }]
    }),
    claims: keys(beforeClaims, candidateClaims).flatMap(claimId => {
      const previous = beforeClaims.get(claimId) ?? null, next = candidateClaims.get(claimId) ?? null
      const resolvedSurfaceChanged = changedResolved.includes(claimId)
      return !resolvedSurfaceChanged && equal(previous, next) ? [] : [{ claimId, resolvedSurfaceChanged,
        before: previous, candidate: next, afterRequiredReviewResets: resetClaims.get(claimId) ?? null }]
    }),
    mappings: [...beforeCells.keys()].sort().map(key => {
      const previous = beforeCells.get(key), next = candidateCells.get(key), planned = resetCells.get(key)
      return { key, changed: !equal(previous, next) || !equal(previous, planned),
        candidateLosesValue: previous.receipt.value !== 'unknown' && next.receipt.value === 'unknown',
        resetLosesValue: previous.receipt.value !== 'unknown' && planned.receipt.value === 'unknown',
        before: previous, candidate: next, afterRequiredReviewResets: planned }
    }),
    validationErrors: { before: validateProfile(before), candidate: validateProfile(candidate),
      afterRequiredReviewResets: validateProfile(reset) },
  }
}
