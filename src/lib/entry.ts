import type { FinderData } from './finder-data-client'
import type { Answer, FinderState } from './filter'
import { escapeHtml as esc } from './view'

export const phoneKey = (key: string) => key === 'any-phone-client' || key.startsWith('phone-client:')
export const remoteKey = (key: string) => ['laptop-independent', 'execution:own-server', 'execution:vendor-cloud'].includes(key)

// One renderer for the ten static rows and subsequent, client-side selections.
// All catalog strings (including names and source findings) are plain text.
export function entry(p: FinderData['products'][number], state: FinderState, selection = '',
  answer?: (key: string) => Answer, labels: Record<string, string> = {}) {
  const { shot, bench, stars, sum, when, overview: f, mobile } = p.card!
  const id = esc(p.id), name = esc(p.name)
  const href = `/ade/${id}/${selection ? '?' + esc(selection) : ''}`
  const keys = [...state.must, ...state.nice]
  const phone = keys.some(phoneKey)
  const remote = phone || keys.some(remoteKey)
  const facts = [
    phone ? ['Phone access', f.phone, 'remote'] : ['Agents', f.agents, 'filters'],
    ['Execution', f.run, 'remote'],
    remote ? ['Laptop closed', f.laptop, 'remote'] : ['Desktop app', f.desktop, 'filters'],
    ['ADE price', f.price, 'pricing'],
  ]
  const chips = keys.map(k => {
    const value = answer!(k)
    const [icon, text] = value === 'yes' ? ['✓', 'Confirmed'] : value === 'no' ? ['×', 'Conflict'] : ['?', 'Unknown']
    const pref = state.nice.includes(k)
    const target = k === 'ademark' ? (bench ? href + '#ademark' : '/method/#benchmarks') : href + '#receipt-' + k.replace(/[^a-z0-9-]/g, '-')
    return `<a class="answer ${value[0]}${pref ? ' pref' : ''}" href="${target}"><span aria-hidden="true">${icon}</span><span class="vh">${text} · ${pref ? 'Prefer' : 'Must have'} </span>${esc(labels[k] || k)}</a>`
  })
  return `<li class="e entry" data-product-id="${id}"${stars ? ` data-stars="${stars[0]}"` : ''}>
    <a class="photo" href="${href}" tabindex="-1" aria-hidden="true" data-open>${shot
      ? `<img src="/thumbs/${id}.webp" width="${shot[0]}" height="${shot[1]}" loading="lazy" decoding="async" alt="">`
      : 'No screenshot'}</a>
    <div><div class="between headline"><h3><a class="name" data-product-name data-open href="${href}">${name}</a></h3>
      <button class="cmp inline needs-js" data-compare="${id}" aria-pressed="false">Compare<span class="vh"> ${name}</span></button></div>
    ${when ? `<p class="warn"><a href="${href}#lifecycle">${esc(when)}</a> · ${esc(sum)}</p>` : ''}
    ${remote && mobile ? `<a class="insight" href="${href}#receipt-any-phone-client">${esc(mobile)} ›</a>` : ''}
    <div class="facts">${facts.map(([label, value, hash]) => `<a href="${href}#${hash}"><b>${label}</b>${esc(value)}</a>`).join('')}</div>
    <div class="row flow chips">${chips.join('')}
    ${stars ? `<small>${stars[0].toLocaleString('en-GB')} GitHub stars · ${esc(stars[1])}</small>` : ''}
    ${bench && !keys.includes('ademark') ? `<a class="small" href="${href}#ademark">Benchmarked by ADEMark</a>` : ''}</div>
    </div></li>`
}
