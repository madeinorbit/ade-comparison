import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { adjacentLabel } from '../src/lib/classification.ts'
import type { Identity } from '../src/lib/types.ts'
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const index = JSON.parse(read('data/index.json'))
const identities = index.products as Identity[]
const home = read('dist/index.html')
const finderPath = home.match(/data-finder-src="([^"]+)"/)![1]
const fetched = JSON.parse(read(`dist${finderPath}`))
const adjacent = identities.filter(p => p.kind === 'adjacent')
const covered = identities.filter(p => p.researchStatus === 'covered')

test('adjacent labels survive agent exports, profile pages, directory rows and fetched Finder data', () => {
  assert.ok(adjacent.some(p => p.researchStatus === 'covered'), 'exercise a real covered adjacent product')
  for (const p of identities) {
    const raw = JSON.parse(read(`data/products/${p.id}.json`))
    const agent = JSON.parse(read(`dist/products/${p.id}.json`))
    assert.equal(raw.kind, undefined, `${p.id}: canonical findings stay unchanged`)
    assert.equal(agent.kind, p.kind, p.id)
    assert.equal(fetched.products.find((row: Identity) => row.id === p.id).kind, p.kind, p.id)
    const page = read(`dist/ade/${p.id}/index.html`)
    const md = read(`dist/products/${p.id}.md`)
    assert.equal(page.includes(`<p class="product-kind">${adjacentLabel}</p>`), p.kind === 'adjacent', p.id)
    assert.equal(md.includes(`Classification: ${adjacentLabel}\n`), p.kind === 'adjacent', p.id)
    if (p.kind !== 'adjacent') continue
    const row = identities.findIndex(row => row.id === p.id)
    const listing = home.match(new RegExp(`<li data-index-row="${row}"[^>]*>[\\s\\S]*?</li>`))![0]
    assert.ok(listing.includes(adjacentLabel), p.id)
    if (p.researchStatus === 'covered') {
      assert.equal(JSON.parse(read(`dist/compare/columns/${p.id}.json`)).kind, 'adjacent', p.id)
      const header = read('dist/matrix/index.html').match(new RegExp(`<th[^>]*data-column-id="${p.id}"[^>]*>[\\s\\S]*?</th>`))![0]
      assert.ok(header.includes(adjacentLabel), p.id)
      assert.ok(fetched.products.find((row: Identity) => row.id === p.id).card, p.id)
    }
  }
})

test('ADE counts exclude adjacent products while research totals keep both', () => {
  const ades = covered.filter(p => p.kind !== 'adjacent').length
  const tools = covered.length - ades
  const toolLabel = tools === 1 ? 'tool' : 'tools'
  assert.ok(home.includes(`${ades} agent development environments</span> and ${tools} adjacent ${toolLabel}`))
  assert.ok(home.includes(`${covered.length} products so far: ${ades} ADEs and ${tools} adjacent ${toolLabel}`))
  assert.ok(read('dist/method/index.html').includes(`${ades} researched ADEs and ${tools} researched adjacent ${toolLabel}`))
  assert.ok(home.includes(`of ${identities.length} products researched`))
})
