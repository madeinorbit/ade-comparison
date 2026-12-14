import { markWanted } from './client'
const list = (a: string[]) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`
// Reads the visitor's selection against one ADE sheet: lights up the facts they asked for and says how it fits.
export function enhanceSheet(root: ParentNode, search: string, labels: Record<string, string>) {
  const sheet = root.querySelector<HTMLElement>('[data-sheet]')
  if (!sheet) return
  const { must, nice } = markWanted(sheet, search)
  const box = sheet.querySelector<HTMLElement>('[data-sheet-fit]')
  if (!box) return
  const answers = JSON.parse(sheet.dataset.answers || '{}') as Record<string, 'y' | 'n'>
  const keys = [...must, ...nice].filter(k => labels[k])
  box.hidden = keys.length === 0
  const picks = [...new Set((new URLSearchParams(search).get('products') || '').split(',').filter(id => /^[a-z0-9-]+$/.test(id)))].slice(0, 4)
  const id = sheet.dataset.sheet!
  if (!picks.includes(id) && picks.length < 4) picks.push(id)
  const compare = sheet.querySelector<HTMLAnchorElement>('[data-compare-link]')
  if (compare) {
    const params = new URLSearchParams({ products: picks.join(',') })
    if (must.length) params.set('must', must.join(','))
    if (nice.length) params.set('nice', nice.join(','))
    compare.href = `/compare/?${params}`
    if (!picks.includes(id)) compare.textContent = 'View 4 selected products'
    else if (picks.length > 1) compare.textContent = `Compare ${picks.length} products`
  }
  if (!keys.length) return
  const has = (k: string) => answers[k] === 'y'
  const mustHas = must.filter(has).length
  const fits = must.length > 0 && mustHas === must.length
  const conflict = must.some(k => answers[k] === 'n')
  const closing = sheet.dataset.closing === 'true'
  box.classList.toggle('is-kind', !fits || closing)
  const confirmed = must.length > 1 ? 'Confirmed separately' : 'Confirmed'
  const verdict = closing ? 'Shutdown notice' : conflict ? 'Conflicts' : fits ? confirmed : 'Needs checking'
  box.querySelector('[data-verdict]')!.textContent = [
    must.length > 1 ? `${verdict} · ${mustHas} of ${must.length} must-haves` : must.length ? verdict : '',
    nice.length ? `${nice.filter(has).length} of ${nice.length} ${nice.length === 1 ? 'preference' : 'preferences'}` : '',
  ].filter(Boolean).join(' · ')
  const ul = box.querySelector<HTMLElement>('[data-fit]')!
  ul.setAttribute('aria-label', `Your list against ${sheet.dataset.name}`)
  ul.replaceChildren(...keys.flatMap(k => {
    const a = answers[k], isNice = !must.includes(k)
    const li = document.createElement('li')
    li.className = `${a === 'y' ? 'y' : a === 'n' ? 'n' : 'u'}${isNice ? ' nice' : ''}`
    const sr = document.createElement('span'); sr.className = 'vh'; sr.textContent = a === 'y' ? 'Has ' : a === 'n' ? 'Lacks ' : 'Not stated: '
    const t = document.createElement('a'); t.textContent = labels[k]
    const hash = k === 'ademark' ? k : 'receipt-' + k.replace(/[^a-z0-9-]/g, '-')
    t.href = k === 'ademark' && !a ? '/method/#benchmarks' : `/ade/${sheet.dataset.sheet}/${search}#${hash}`
    li.append(sr, t)
    return [li]
  }))
  return { must, nice, label: list(keys.map(k => labels[k])) }
}
