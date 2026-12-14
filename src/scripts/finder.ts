import { createFilter, emptyState, matchesProductQuery, parseProducts, parseState, promptFor, serializeState } from '../lib/filter'
import { groupLabel, groupLabels } from '../lib/view'
import type { FinderState } from '../lib/filter'
import type { Index } from '../lib/types'
import { loadFinderData } from '../lib/finder-data-client'
import type { FinderData } from '../lib/finder-data-client'
import { track, debounced } from '../lib/track'
import { entry, phoneKey } from '../lib/entry'
import { adjacentLabel } from '../lib/classification'

type Group = keyof typeof groupLabels
const MAX_COMPARE = 4
const groups = Object.keys(groupLabels) as Group[]
const list = (a: string[]) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`
function node<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.append(...kids)
  return el
}
function initializeFinder(data: FinderData) {
  const { requirements, sunsetIds, baseUrl, shortLabels, shown, seed } = data
  // Preserve bitset order, including adjacent tools and unresearched listings.
  const index: Index = { ...data.index, products: data.products.map(p => ({ id: p.id, name: p.name, website: null,
    ...(p.kind ? { kind: p.kind } : {}), ...(p.former ? { formerNames: p.former } : {}), researchStatus: p.card ? 'covered' as const : 'not-researched' as const })) }
  const stars = Object.fromEntries(data.products.flatMap(p => p.card?.stars ? [[p.id, p.card.stars[0]]] : []))
  const filter = createFilter(index, requirements, sunsetIds, stars, seed)
  const label = (key: string) => shortLabels[key] || key
  const comparable = index.products.filter(p => p.researchStatus === 'covered')
  const nameOf = new Map(index.products.map(p => [p.id, p.name]))
  let state: FinderState = parseState(location.search, requirements)
  let compared = parseProducts(location.search, comparable)
  const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!
  const words = [...document.querySelectorAll<HTMLButtonElement>('[data-word]')]
  const query = $<HTMLInputElement>('#find-name')
  const status = $('#finder-status')
  const tray = $('#compare-tray')
  function href() {
    const p = new URLSearchParams(serializeState(state))
    if (compared.length) p.set('products', compared.join(','))
    return `${location.pathname}${p.size ? '?' + p : ''}`
  }
  function save(push = false) {
    const url = href() + location.hash
    if (url !== location.pathname + location.search + location.hash) history[push ? 'pushState' : 'replaceState'](null, '', url)
  }
  // The selection travels to an ADE sheet and to Compare, so they can light up what you asked for.
  const selection = () => {
    const p = new URLSearchParams()
    if (state.must.length) p.set('must', state.must.join(','))
    if (state.nice.length) p.set('nice', state.nice.join(','))
    return p
  }

  function updateCompare() {
    const full = compared.length >= MAX_COMPARE
    for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-compare]')) {
      const on = compared.includes(btn.dataset.compare!)
      btn.setAttribute('aria-pressed', String(on))
      if (full && !on) btn.setAttribute('aria-disabled', 'true'); else btn.removeAttribute('aria-disabled')
    }
    tray.dataset.on = String(compared.length > 0)
    $('#compare-count .tray-n').textContent = `${compared.length} of ${MAX_COMPARE}`
    $('#compare-names').textContent = compared.length ? list(compared.map(id => nameOf.get(id) || id)) : 'Pick up to 4 products'
    const go = $<HTMLAnchorElement>('#compare-link')
    const p = selection(); p.set('products', compared.join(','))
    go.href = `/compare/?${p}`
    nav.href = compared.length ? go.href : '/compare/'
    nav.dataset.picks = compared.length ? String(compared.length) : ''
    nav.setAttribute('aria-label', compared.length ? `Compare (${compared.length})` : 'Compare')
    if (compared.length < 2) { go.setAttribute('aria-disabled', 'true'); go.textContent = 'Pick one more' }
    else { go.removeAttribute('aria-disabled'); go.textContent = `Compare ${compared.length}` }
  }

  let active: Group = 'fits'
  let limit = shown
  const preset = $<HTMLSelectElement>('#preset')
  const sort = $<HTMLSelectElement>('#finder-sort')
  const partial = $<HTMLInputElement>('#partial')
  const more = $<HTMLButtonElement>('#more')
  const results = $('#result-list')
  const editor = $('#finder-controls')
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[data-tab]')]
  const nav = $<HTMLAnchorElement>('.bar nav a[href="/compare/"]')
  const picks = [...document.querySelectorAll<HTMLButtonElement>('[data-preset]')]

  const smallScreen = matchMedia('(max-width:860px)')
  function reflectSetup() {
    const featured = picks.some(button => button.dataset.preset === state.preset)
    preset.value = featured && !smallScreen.matches ? '' : state.preset || ''
    preset.options[0].text = !state.preset && (state.must.length || state.nice.length) ? 'Custom setup'
      : smallScreen.matches ? 'Choose a setup' : 'More setups'
  }
  smallScreen.addEventListener('change', reflectSetup)
  function render(reset = true, append = false) {
    if (reset) { limit = shown; active = 'fits'; partial.checked = false }
    const rows = filter.run(state)
    const keys = [...state.must, ...state.nice]
    const counts = { fits: 0, 'kind-of': 0, conflicts: 0, 'shutting-down': 0 }
    for (const r of rows) counts[r.group]++
    if (reset && !counts.fits) active = groups.find(group => counts[group]) || 'fits'
    const main = state.must.length ? groupLabel('fits') : 'ADEs'
    $('[data-group-label=fits]').textContent = main
    for (const t of tabs) {
      const group = t.dataset.tab as Group
      t.hidden = !state.must.length && ['kind-of','conflicts'].includes(group)
      t.classList.toggle('active', group === active)
      t.setAttribute('aria-pressed', String(group === active))
      t.querySelector('[data-count]')!.textContent = String(counts[group])
    }
    const details = {
      fits: state.must.length > 1 ? 'Each feature is confirmed separately. Check whether they work together in one setup.' : state.must.length ? 'This feature is confirmed.' : 'Choose a must-have to check fit.',
      'kind-of': 'At least one must-have is unknown, with no known conflict.',
      conflicts: 'At least one must-have has an explicit no.',
      'shutting-down': 'Published shutdown notices, regardless of fit.',
    }
    const order = state.sort === 'stars' ? 'Stars measure repository attention. Counts are dated.'
      : state.sort === 'name' ? 'A to Z.' : 'Ties shuffle daily.'
    $('#order-note').textContent = `${details[active]} ${order}`
    $('#partial-label').hidden = active !== 'kind-of' || state.must.length < 2
    const scope = $('#scope-note')
    scope.textContent = state.must.includes('execution:own-server') ? 'Your own server can be a home machine or a cloud host. Check VPS compatibility and whether phone approvals need an awake desktop.'
      : keys.some(phoneKey) ? 'Phone access can depend on an awake desktop. Check where approvals happen and what keeps running when you disconnect.'
      : keys.includes('laptop-independent') ? 'Work can continue remotely while your laptop sleeps. Check which machine needs to stay online.' : ''
    scope.hidden = !scope.textContent
    const current = rows.filter(r => r.group === active && (active !== 'kind-of' || !partial.checked || r.mustMet > 0))
    const sel = new URLSearchParams(serializeState(state))
    if (compared.length) sel.set('products', compared.join(','))
    const html = current.slice(append ? limit - shown : 0, limit).map(r =>
      entry(data.products[r.index], state, sel.toString(), key => filter.answer(r.index, key), shortLabels)).join('')
    results.dataset.group = active
    if (append) results.insertAdjacentHTML('beforeend', html)
    else results.innerHTML = html
    $('#empty').hidden = current.length > 0
    $('#empty').textContent = active === 'fits' && state.must.length ? 'No confirmed matches. Check the other groups or relax a must-have.' : 'No ADEs in this group for your selection.'
    more.hidden = limit >= current.length
    more.textContent = `Show ${Math.min(shown, Math.max(0, current.length - limit))} more · ${Math.min(limit, current.length)} of ${current.length}`
    status.textContent = `${current.length} results in ${active === 'fits' ? main : groupLabel(active)}.`
    for (const w of words) {
      const k = w.dataset.word!
      const kind = state.must.includes(k) ? 'must' : state.nice.includes(k) ? 'nice' : 'off'
      if (w.dataset.kind === kind) continue
      w.dataset.kind = kind
      w.setAttribute('aria-pressed', kind === 'must' ? 'true' : kind === 'nice' ? 'mixed' : 'false')
      w.querySelector('[data-word-state]')!.textContent = kind === 'must' ? ', must have' : kind === 'nice' ? ', prefer' : ''
    }
    for (const el of picks) {
      const on = el.dataset.preset === state.preset
      el.classList.toggle('active', on)
      el.setAttribute('aria-pressed', String(on))
    }
    reflectSetup()
    if (query.value !== state.query) query.value = state.query
    sort.value = state.sort
    const directory = $('#name-matches')
    directory.hidden = !state.query
    const matches = state.query ? index.products.filter(p => matchesProductQuery(p, state.query, sunsetIds.includes(p.id))) : []
    $('#directory-search-results').replaceChildren(...matches.map(p => {
      const item = document.createElement('li'), link = document.createElement('a')
      link.href = `/ade/${p.id}/${sel.size ? '?' + sel : ''}`; link.textContent = p.name; item.append(link)
      if (p.researchStatus === 'not-researched') item.append(' · Listing only')
      if (p.kind === 'adjacent') item.append(node('span', { class: 'product-kind' }, ` · ${adjacentLabel}`))
      if (sunsetIds.includes(p.id)) item.append(document.createTextNode(' · shutting down'))
      return item
    }))
    $('#name-empty').hidden = matches.length > 0
    $<HTMLTextAreaElement>('#agent-prompt').value = promptFor(state, requirements, baseUrl)
    $('#prompt-picks').textContent = [state.must.length ? `must-have ${list(state.must.map(label))}` : '', state.nice.length ? `nice-to-have ${list(state.nice.map(label))}` : ''].filter(Boolean).join('; ') || 'nothing picked yet, so it asks about every product'
    updateCompare()
  }
  // One event per settled selection: which needs people combine, and how many ADEs meet them.
  const sendSelection = debounced((params: Record<string, string | number | undefined>) => track('selection', params), 2500)
  const trackSelection = () => {
    if (!state.must.length && !state.nice.length) return
    sendSelection({ must: [...state.must].sort().join(','), nice: [...state.nice].sort().join(','), must_count: state.must.length, nice_count: state.nice.length,
      preset: state.preset || undefined, fits_count: Number($('[data-count=fits]').textContent), kind_of_count: Number($('[data-count=kind-of]').textContent) })
  }
  const trackSearch = debounced(() => {
    if (state.query.trim().length < 2) return
    const n = $('#directory-search-results').childElementCount
    track('name_search', { search_term: state.query.trim().toLowerCase().slice(0, 60), results_count: n, found: n > 0 })
  }, 1500)
  function use(id: string) {
    if (!id) return
    state = { ...parseState('?use=' + id, requirements), query: state.query, sort: state.sort }
    save(true); render()
    track('preset_select', { preset: id }); trackSelection()
  }
  preset.addEventListener('change', () => use(preset.value))
  partial.addEventListener('change', () => { limit = shown; render(false) })
  sort.addEventListener('change', () => {
    state.sort = sort.value === 'stars' || sort.value === 'name' ? sort.value : 'fit'
    limit = shown; save(); render(false)
    track('sort_change', { sort: state.sort, has_picks: !!(state.must.length + state.nice.length) })
  })
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !document.querySelector('dialog[open]') && !(e.target as Element).closest('input,textarea,select')) {
      e.preventDefault(); query.focus()
    }
  })
  document.addEventListener('click', e => {
    const target = e.target as HTMLElement
    if (target.closest('#expand')) {
      const compact = editor.classList.toggle('compact')
      $('#expand').setAttribute('aria-expanded', String(!compact))
      return
    }
    if (target.closest('#definitions')) { $<HTMLDialogElement>('#glossary').showModal(); return }
    const tab = target.closest<HTMLElement>('[data-tab]')
    if (tab) { active = tab.dataset.tab as Group; limit = shown; render(false); return }
    const setup = target.closest<HTMLElement>('[data-preset]')
    if (setup) { use(setup.dataset.preset!); return }
    if (target.closest('#more')) {
      const first = limit
      limit += shown; render(false, true)
      results.children[first]?.querySelector<HTMLElement>('h3 a')?.focus({ preventScroll: true })
      track('show_more', { group: active }); return
    }
    if (target.closest('#compare-link[aria-disabled=true]')) { e.preventDefault(); return }
    if (target.closest('#reset-finder')) { state = emptyState(); save(true); render(); track('filters_reset'); return }
    const word = target.closest<HTMLButtonElement>('[data-word]')
    if (word) {
      const key = word.dataset.word!
      // One press makes a must-have, a second a nice-to-have, a third clears it.
      if (state.must.includes(key)) { state.must = state.must.filter(k => k !== key); state.nice = [...state.nice, key] }
      else if (state.nice.includes(key)) state.nice = state.nice.filter(k => k !== key)
      else state.must = [...state.must, key]
      state.preset = null
      save(); render()
      const now = state.must.includes(key) ? 'a must-have' : state.nice.includes(key) ? 'a nice-to-have' : 'off'
      track('filter_toggle', { filter_key: key, filter_label: label(key), filter_group: word.closest('.group')?.querySelector('h3')?.textContent || '', filter_state: now === 'off' ? 'off' : now === 'a must-have' ? 'must' : 'nice', picks_count: state.must.length + state.nice.length })
      trackSelection()
      status.textContent = `${label(key)} is ${now}. ${$('[data-count=fits]').textContent} fit, ${$('[data-count=kind-of]').textContent} need checking.`
      return
    }
    const add = target.closest<HTMLButtonElement>('[data-compare]')
    if (add) {
      const id = add.dataset.compare!
      if (compared.includes(id)) compared = compared.filter(x => x !== id)
      else if (compared.length >= MAX_COMPARE) { status.textContent = `You can compare ${MAX_COMPARE} at a time. Remove one first.`; return }
      else compared = [...compared, id]
      save(); updateCompare()
      // Keep native links usable in a new tab as well as a normal navigation.
      for (const link of document.querySelectorAll<HTMLAnchorElement>('#result-list a[href^="/ade/"], #directory-search-results a')) {
        const url = new URL(link.href)
        if (compared.length) url.searchParams.set('products', compared.join(','))
        else url.searchParams.delete('products')
        link.href = url.pathname + url.search + url.hash
      }
      track(compared.includes(id) ? 'compare_add' : 'compare_remove', { ade_id: id, compare_count: compared.length, location: 'finder_card' })
      return
    }
    const go = target.closest<HTMLAnchorElement>('#compare-link')
    if (go && compared.length > 1) track('compare_start', { ade_ids: [...compared].sort().join(','), compare_count: compared.length, location: 'tray' })
    const open = target.closest<HTMLAnchorElement>('a[data-open]')
    if (open) {
      const card = open.closest<HTMLElement>('.e'), list = card?.parentElement
      if (card && list) track('detail_open', { ade_id: card.dataset.productId, group: list.dataset.group, position: [...list.children].indexOf(card) + 1, sort: state.sort, has_picks: state.must.length + state.nice.length > 0 })
    }
    if (target.closest('#compare-clear')) { compared = []; save(); updateCompare(); status.textContent = 'Compare cleared.'; return }
  })
  query.addEventListener('input', () => { state.query = query.value; save(); render(); trackSearch() })
  // Browsers can evict the Finder from the back/forward cache. Rebuild the same
  // result group and row count before returning focus to the link that was used.
  document.addEventListener('click', event => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="/ade/"]')
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return
    history.replaceState({ group: link.closest('#result-list') ? '#result-list' : link.closest('#directory-search-results') ? '#directory-search-results' : '.queue', active, limit, partial: partial.checked, url: link.href, y: scrollY,
      expanded: !editor.classList.contains('compact'), queue: document.querySelector('.queue-rest[open]') !== null }, '')
  })
  function restore() {
    const saved = history.state
    if (!saved?.url || !groups.includes(saved.active)) { render(); return }
    active = saved.active
    limit = saved.limit
    partial.checked = saved.partial
    editor.classList.toggle('compact', !saved.expanded)
    $('#expand').setAttribute('aria-expanded', String(saved.expanded))
    if (saved.queue) document.querySelector('details.queue-rest')?.setAttribute('open', '')
    render(false)
    delete document.documentElement.dataset.statePending
    const links = document.querySelectorAll<HTMLAnchorElement>(`${saved.group} a[href^="/ade/"]:not(.photo)`)
    const link = [...links].find(a => a.href === saved.url)
    link?.focus({ preventScroll: true })
    scrollTo(0, saved.y)
  }
  addEventListener('popstate', () => {
    state = parseState(location.search, requirements)
    compared = parseProducts(location.search, comparable)
    restore()
  })
  if (location.search || history.state?.url) restore()
  else reflectSetup()
  delete document.documentElement.dataset.statePending
}

// Queue early interactions, including two rapid presses on the same word. A
// cold cache must never silently turn a preference into a requirement.
const region = document.querySelector<HTMLElement>('[data-finder-src]')!
const events = ['click', 'input', 'change']
const queued: (() => void)[] = []
let started = false
function hold(event: Event) {
  const target = event.target as HTMLElement
  if (target.closest('a')) return
  const type = event.type
  const value = (target as HTMLInputElement).value
  if (type !== 'click' || target.closest('button')) {
    queued.push(() => {
      if (type === 'click') target.click()
      else {
        (target as HTMLInputElement).value = value
        target.dispatchEvent(new Event(type, { bubbles: true }))
      }
    })
  }
  start()
}
function start() {
  if (started) return
  started = true
  loadFinderData().then(data => {
    events.forEach(type => region.removeEventListener(type, hold, true))
    initializeFinder(data)
    for (const replay of queued.splice(0)) replay()
    document.querySelector<HTMLElement>('#finder-error')!.hidden = true
    region.dataset.ready = 'true'
  }, () => {
    started = false
    delete document.documentElement.dataset.statePending
    document.querySelector<HTMLElement>('#finder-error')!.hidden = false
  })
}
events.forEach(type => region.addEventListener(type, hold, true))
if (location.search || document.readyState === 'complete') start()
else addEventListener('load', start, { once: true })
