import type { Product } from './types.ts'
import { adjacentLabel } from './classification.ts'
import { absolute } from '../../config.mjs'
import { methodology, notices } from './data.ts'
import { productLinks } from './links.ts'
import { ademarkMeasured, ademarkSetup, ademarkSource, benchApp, benchCell, benchTests, ordinal } from './benchmarks.ts'
export function productMarkdown(product: Product): string {
  const { repository, homepage } = productLinks(product)
  // Each address once: a website that is the repository is listed as the repository.
  const outside = `${repository ? `Repository: ${repository}\n` : ''}${homepage || !repository ? `Website: ${homepage || 'Not supplied'}\n` : ''}`
  const intro = `# ${product.name}\n\n${methodology.publisher.disclosure}\n\nPage: ${absolute(`/ade/${product.id}/`)}\n${outside}${product.kind === 'adjacent' ? `Classification: ${adjacentLabel}\n` : ''}Research: ${product.researchStatus}\n`
  const notice = notices.find(n => n.productId === product.id)
  const lifecycle = notice ? `\n## Published lifecycle notice\n\n${notice.note}\n\nScope: ${notice.scope}\nAnnouncement date: ${notice.announcementDate || 'Not specified'}\nService end date: ${notice.serviceEndDate || 'Not specified'}\nContinuation: ${notice.continuation || 'Not specified'}\nChecked: ${notice.checkedAt}\n\n${notice.sources.map(s => `Source: ${s.url}\nLocator: ${s.locator}\nFinding: ${s.finding}\nRetrieved: ${s.retrievedAt}`).join('\n\n')}\n` : ''
  const app = benchApp(product.id)
  const bench = app ? `\n## Measured by ADEMark\n\nSource: ${ademarkSource.url} (${ademarkSource.license}; credit ADEMark). ${product.name} ${app.version}, measured up to ${ademarkMeasured} on ${ademarkSetup}. Third-party measurements, not findings; no overall score. Place counts only apps with a value.\n\n${benchTests.map(t => { const c = benchCell(product.id, t); return `- ${t.label}: ${c.text}${c.rank ? ` (${ordinal(c.rank)} of ${c.of})` : ''}${c.runs ? `, ${c.runs === 1 ? '1 run' : `median of ${c.runs} runs`}` : ''}${c.cause ? `. ADEMark: ${c.cause}` : ''}` }).join('\n')}\n` : ''
  if (product.researchStatus === 'not-researched') return intro + lifecycle + bench
  return intro + lifecycle + bench + `\nMethod: ${absolute('/method/')}\n\nBest fit ranks confirmed must-haves first, then confirmed preferences. Ties shuffle daily using the UTC build date. Name order sorts each group alphabetically. Read each finding's checked date. Findings stay published after their scheduled recheck. Checks over six months old may be outdated.\n\n` + product.claims!.map(claim => `## ${claim.claimId}\n\nFinding: ${claim.answer}\n\nVerification: ${claim.verificationStatus}\nChecked: ${claim.checkedAt}\nScheduled recheck: ${claim.nextCheckAt}\nPlan: ${claim.scope.plan || 'Not specified'}\nSurface: ${claim.scope.surfaces.map(s => s.name).join('; ') || 'Not specified'}\nVersion: ${claim.scope.version || 'Not specified'}\n\n${claim.limitations.join('\n')}\n\n${product.sources!.filter(s => [...claim.evidenceIds, ...claim.questions.flatMap(q => q.evidenceIds)].includes(s.id)).map(s => `Source: ${s.url}\nLocator: ${s.locator}\nFinding: ${s.finding}\nRetrieved: ${s.retrievedAt}`).join('\n\n')}`).join('\n\n')
}
