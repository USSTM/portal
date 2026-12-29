import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { startPortal, startWebsite } from './servers'

let portal: Awaited<ReturnType<typeof startPortal>>
let website: Awaited<ReturnType<typeof startWebsite>>

/** Moves the website's clock forward, leaving real timers running. */
const wait = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000)

const requests = (slug: string) => portal.count(`/api/v1/pages/${slug}`)

/** Publishes a Page and lets the website take its first copy. */
async function visited(slug: string, body = 'First version.') {
  portal.pages.set(slug, { title: slug, body })
  expect((await website.get(`/${slug}`)).status).toBe(200)
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  portal = await startPortal()
  website = await startWebsite(portal.url)
})

afterAll(() => {
  website.stop()
  portal.stop()
  vi.useRealTimers()
})

// The first test needs a website that has never had a list of Pages.
describe('without the list of Pages', () => {
  it('still renders the Page, and reports no sitemap', async () => {
    portal.listFails = true
    portal.pages.set('alone', { title: 'Alone', navigation: 'top_level' })

    const page = await website.get('/alone')
    const sitemap = await website.get('/sitemap.xml')
    portal.listFails = false

    expect(page.status).toBe(200)
    expect(page.text).toContain('<h1>Alone</h1>')
    expect(page.text).not.toContain('<nav')
    expect(sitemap.status).toBe(503)
  })
})

describe('caching', () => {
  it('asks the Portal again only after a minute', async () => {
    await visited('cached')

    portal.pages.set('cached', { title: 'cached', body: 'Second version.' })
    wait(59)
    expect((await website.get('/cached')).text).toContain('First version.')
    expect(requests('cached')).toBe(1)

    wait(2)
    expect((await website.get('/cached')).text).toContain('Second version.')
    expect(requests('cached')).toBe(2)
  })

  it('shares one request between visitors who arrive together', async () => {
    portal.pages.set('busy', { title: 'busy' })

    await Promise.all(Array.from({ length: 10 }, () => website.get('/busy')))

    expect(requests('busy')).toBe(1)
  })

  it('remembers for a minute that a Page does not exist', async () => {
    await website.get('/absent')
    await website.get('/absent')
    expect(requests('absent')).toBe(1)

    portal.pages.set('absent', { title: 'absent' })
    wait(61)
    expect((await website.get('/absent')).status).toBe(200)
  })
})

describe('when the Portal fails', () => {
  it.each(['error', 'network', 'timeout', 'html', 'shape'] as const)(
    'serves the last good copy (%s)',
    async (failure) => {
      const slug = `stale-${failure}`
      await visited(slug)
      wait(61)
      portal.failure = failure

      const { status, text } = await website.get(`/${slug}`)
      portal.failure = undefined

      expect(status).toBe(200)
      expect(text).toContain('First version.')
      expect(requests(slug)).toBe(2)
    },
    10_000,
  )

  it('keeps the copy when the new body cannot be rendered', async () => {
    await visited('newer')
    wait(61)
    portal.pages.set('newer', { title: 'newer', body: '{% future /%}' })

    const { status, text } = await website.get('/newer')

    expect(status).toBe(200)
    expect(text).toContain('First version.')
  })

  it('leaves it alone for a while, then recovers', async () => {
    await visited('recover')
    wait(61)
    portal.failure = 'error'
    await website.get('/recover')
    await website.get('/recover')
    await website.get('/recover')
    expect(requests('recover')).toBe(2)

    portal.failure = undefined
    portal.pages.set('recover', { title: 'recover', body: 'Back again.' })
    wait(11)
    expect((await website.get('/recover')).text).toContain('Back again.')
  })

  it('answers 503 for a Page it has no copy of, without hammering', async () => {
    portal.failure = 'error'
    const first = await website.get('/never-seen')
    const second = await website.get('/never-seen')
    portal.failure = undefined

    for (const { status, headers, text } of [first, second]) {
      expect(status).toBe(503)
      expect(headers.get('retry-after')).toBe('60')
      expect(text).toContain('<h1>This page is unavailable</h1>')
      expect(text).toContain('<meta name="robots" content="noindex">')
    }
    expect(requests('never-seen')).toBe(1)
  })

  it('stays healthy', async () => {
    portal.failure = 'error'
    const before = portal.requests.length
    const { status, text } = await website.get('/health')
    portal.failure = undefined

    expect(status).toBe(200)
    expect(JSON.parse(text)).toEqual({ service: 'website', status: 'ok' })
    expect(portal.requests).toHaveLength(before)
  })
})

describe('unpublishing', () => {
  it('replaces the cached copy with a 404, which stays', async () => {
    await visited('withdrawn', 'Withdraw me.')
    portal.pages.delete('withdrawn')
    wait(61)

    expect((await website.get('/withdrawn')).status).toBe(404)

    // The old copy is gone, so an outage cannot bring it back.
    wait(61)
    portal.failure = 'error'
    const { status, text } = await website.get('/withdrawn')
    portal.failure = undefined

    expect(status).toBe(503)
    expect(text).not.toContain('Withdraw me.')
  })
})
