import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  count,
  fakeBoardMember,
  fakeClub,
  fakeEvent,
  ORIGIN,
  startPortal,
  startWebsite,
} from './servers'

let portal: Awaited<ReturnType<typeof startPortal>>
let website: Awaited<ReturnType<typeof startWebsite>>

const body = `## Unsaved heading

{% events /%}

{% clubs /%}

{% board /%}

{% contact-form /%}

{% image src="/local-files/pages/a.webp" alt="The lounge" /%}

{% image src="/assets/b.png" decorative=true /%}

Read the {% file href="/assets/budget.pdf" label="Budget" /%}.

{% embed src="https://docs.google.com/forms/d/1" title="Sign up" /%}

<script>alert(1)</script>
`

const page = {
  slug: 'orientation',
  title: 'Unsaved title',
  description: 'Unsaved description.',
  body,
}

beforeAll(async () => {
  portal = await startPortal()
  portal.pages.set('home', { title: 'Home', body: 'Saved home.' })
  portal.pages.set('funding', {
    title: 'Funding',
    body: 'Saved words.',
    navigation: 'top_level',
  })
  portal.events.push(
    fakeEvent(
      'Trivia night',
      '2099-01-05T23:00:00.000Z',
      '2099-01-06T01:00:00.000Z',
    ),
  )
  portal.clubs.push(fakeClub('Chess Club'))
  portal.boardMembers.push(fakeBoardMember('Sam Lee'))
  website = await startWebsite(portal.url)
})

afterAll(() => {
  website?.stop()
  portal?.stop()
})

describe('a preview', () => {
  it('renders the unsaved Page with the live components and data', async () => {
    const { status, headers, text } = await website.preview(page)

    expect(status).toBe(200)
    expect(headers.get('cache-control')).toBe('no-store')
    for (const part of [
      '<title>Unsaved title | USSTM</title>',
      'Unsaved description.',
      'id="unsaved-heading"',
      'Trivia night',
      'Chess Club',
      'Sam Lee',
      'id="contact_form"',
      'alt="The lounge"',
      // An empty `alt`, as Astro writes it.
      'src="/assets/b.png" alt loading',
      'class="file" href="/assets/budget.pdf"',
      'Sign up (embedded content is not shown in previews)',
      // The current navigation.
      'href="/funding"',
    ])
      expect(text).toContain(part)
    // Its Portal copy, saved or not, is never asked for.
    expect(portal.count('/api/v1/pages/orientation')).toBe(0)
  })

  it('has no scripts, frames, or way to send anything', async () => {
    const { text } = await website.preview(page)

    expect(text).not.toContain('<script')
    expect(text).not.toContain('<iframe')
    expect(text).toContain('&lt;script&gt;alert(1)')
    // Before anything that loads a file.
    expect(text).toContain(
      `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${ORIGIN}; font-src ${ORIGIN}; img-src ${ORIGIN} https:; base-uri ${ORIGIN}; form-action 'none'"><base href="${ORIGIN}/" target="_blank">`,
    )
    expect(count(text, '<base ')).toBe(1)
  })

  it('shows Home as Home, and marks the current Page', async () => {
    const home = await website.preview({
      ...page,
      slug: 'home',
      body: '## What is USSTM?\n\nUnsaved words.',
    })
    expect(home.text).toContain('class="hero"')
    expect(home.text).toContain('Unsaved words.')
    expect(home.text).not.toContain('Saved home.')

    const funding = await website.preview({ ...page, slug: 'funding' })
    expect(funding.text).toMatch(/href="\/funding" aria-current="page"/)
    expect(funding.text).toContain(`href="${ORIGIN}/funding"`)
  })

  it('leaves the public website and its cache alone', async () => {
    expect((await website.get('/funding')).text).toContain('Saved words.')

    await website.preview({ ...page, slug: 'funding' })
    await website.preview(page)

    const after = await website.get('/funding')
    expect(after.text).toContain('Saved words.')
    expect(after.text).not.toContain('Unsaved')
    expect(after.text).not.toContain('<base ')
    expect(after.text).not.toContain('Content-Security-Policy')
    expect((await website.get('/orientation')).status).toBe(404)
  })

  it('lets the frame load the fonts', async () => {
    const { text } = await website.preview(page)
    const font = text.match(/href="(\/_astro\/[^"]+\.woff2)"/)![1]

    const response = await website.get(font)

    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(
      (await website.get('/')).headers.get('access-control-allow-origin'),
    ).toBeNull()
  })

  it.each([
    ['an invalid body', { ...page, body: '{% nope /%}' }, 422],
    ['an unknown shape', { title: 'x' }, 422],
    ['a bad address', { ...page, slug: '../x' }, 422],
    ['too much', { ...page, body: 'x'.repeat(1_100_000) }, 413],
  ])('refuses %s', async (_name, input, status) => {
    expect((await website.preview(input)).status).toBe(status)
  })
})

describe('the preview endpoint on the public website', () => {
  const forged = {
    'sec-fetch-site': 'same-origin',
    origin: ORIGIN,
    'content-type': 'application/json',
    'x-usstm-preview': 'true',
    'x-preview': '1',
    'x-forwarded-host': 'localhost:4331',
    'x-forwarded-for': '127.0.0.1',
    'x-forwarded-port': '4331',
  }

  it.each([
    '/preview',
    '/preview/',
    '/preview?preview=1',
    '/%70review',
    '//preview',
    '/Preview',
  ])('does not exist at %s', async (path) => {
    const posts = [
      await website.send(path, {
        method: 'POST',
        headers: forged,
        body: JSON.stringify(page),
      }),
      await website.send(path, {
        method: 'POST',
        body: JSON.stringify(page),
      }),
    ]
    for (const response of [...posts, await website.get(path)]) {
      // A cross-site post may be refused before there is anything to find.
      expect([403, 404]).toContain(response.status)
      expect(response.text).not.toContain('Unsaved')
      expect(response.text).not.toContain('<base ')
    }
    expect(posts[0].status).toBe(404)
  })

  it('stays closed while a preview is being rendered', async () => {
    const inFlight = Array.from({ length: 5 }, () => website.preview(page))
    const attempts = Array.from({ length: 5 }, () =>
      website.send('/preview', {
        method: 'POST',
        headers: forged,
        body: JSON.stringify(page),
      }),
    )

    for (const response of await Promise.all(attempts))
      expect(response.status).toBe(404)
    for (const response of await Promise.all(inFlight))
      expect(response.status).toBe(200)
  })

  it.each([
    ['GET', '/preview'],
    ['GET', '/'],
    ['POST', '/'],
    ['POST', '/contact'],
    ['POST', '/preview?x=1'],
  ])('keeps the preview listener to itself: %s %s', async (method, path) => {
    expect((await website.internal(path, { method })).status).toBe(404)
  })
})
