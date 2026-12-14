import { test, expect } from '@playwright/test'

// Exercise the actual production-only loader without sending test traffic to GA.
// The browser sees the production origin and each request stays on this machine.
test('analytics queues early actions, loads once at low priority and respects opt-out', async ({ page, baseURL }) => {
  const tagged: string[] = []
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.hostname === 'adecomparison.com') {
      const response = await route.fetch({ url: new URL(url.pathname + url.search, baseURL).href })
      return route.fulfill({ response })
    }
    if (url.hostname === 'www.googletagmanager.com') {
      tagged.push(url.href)
      return route.fulfill({ contentType: 'text/javascript', body: 'window.loadedTag = true' })
    }
    return route.abort()
  })
  await page.addInitScript(() => {
    // Queue a user action before the first idle callback.
    window.addEventListener('DOMContentLoaded', () => (window as any).gtag('event','early_action'), {once:true})
  })
  await page.goto('https://adecomparison.com/', { referer: 'https://example.org/referrer' })
  await page.waitForFunction(() => (window as any).loadedTag)
  expect(tagged).toHaveLength(1)
  await expect(page.locator('script[src*="googletagmanager"]')).toHaveAttribute('fetchpriority', 'low')
  expect(await page.evaluate(() => (window as any).dataLayer.map((args:any) => args[0]))).toEqual(['js','config','event'])
  expect(await page.evaluate(() => document.referrer)).toBe('https://example.org/referrer')
  // Give the Finder's post-load data and image requests time to finish before
  // navigating away, and drain any remaining route.fetch calls before teardown.
  await page.waitForLoadState('networkidle')
  await page.addInitScript(() => { (window as any)['ga-disable-G-QJBYC21E74'] = true })
  await page.reload({ waitUntil: 'networkidle' })
  expect(await page.evaluate(() => (window as any).dataLayer.some((args:any) => args[0] === 'config'))).toBe(false)
  expect(tagged).toHaveLength(1)
  await page.unrouteAll({ behavior: 'wait' })
})
