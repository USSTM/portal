import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { count, ORIGIN, startPortal, startWebsite } from './servers'

let portal: Awaited<ReturnType<typeof startPortal>>
let website: Awaited<ReturnType<typeof startWebsite>>

const body = `## Conference funding

Some *emphasis*, **strong**, ~~gone~~, \`code\`, and a [link](/funding).

- one
- two

3. three

| Name | Cost |
| ---- | ---: |
| Desk | 5    |

> Quoted

---

![A desk](/assets/desk.png)

{% button label="Apply now" href="https://example.com/apply" /%}

{% file href="/assets/budget.pdf" label="Budget" /%}

{% image src="/assets/room.png" alt="The lounge" caption="Room 369" /%}

{% callout kind="warning" %}
Deadline is Friday.
{% /callout %}

{% embed src="https://www.youtube.com/embed/abc" title="Welcome video" /%}
`

beforeAll(async () => {
  portal = await startPortal()
  portal.pages.set('home', {
    title: 'Home',
    description: 'Science students.',
    body: '## What is USSTM?\n\nWe represent science students.',
  })
  portal.pages.set('events', {
    title: 'Events',
    body: '{% events /%}',
    navigation: 'top_level',
  })
  portal.pages.set('funding', {
    title: 'Funding',
    body,
    navigation: 'top_level',
  })
  portal.pages.set('team', {
    title: 'Team',
    body: '{% board /%}\n\n{% clubs /%}\n\n{% contact-form /%}',
    navigation: 'about',
  })
  portal.pages.set('orientation', { title: 'Orientation' })
  website = await startWebsite(portal.url)
})

afterAll(() => {
  website.stop()
  portal.stop()
})

describe('rendering', () => {
  it('serves the home Page at the root', async () => {
    const { status, text, headers } = await website.get('/')

    expect(status).toBe(200)
    expect(headers.get('content-type')).toContain('text/html')
    expect(text).toContain(
      '<h1>Undergraduate Science Society of Toronto Metropolitan</h1>',
    )
    expect(text).toContain('<h2 id="what-is-usstm">What is USSTM?</h2>')
    expect(text).toContain('<p>We represent science students.</p>')
  })

  it('renders Markdown and the tags', async () => {
    const { status, text } = await website.get('/funding')

    expect(status).toBe(200)
    for (const html of [
      '<h1>Funding</h1>',
      '<h2 id="conference-funding">Conference funding</h2>',
      '<p>Some <em>emphasis</em>, <strong>strong</strong>, <s>gone</s>, <code>code</code>, and a <a href="/funding">link</a>.</p>',
      '<ul><li>one</li><li>two</li></ul>',
      '<ol start="3"><li>three</li></ol>',
      '<th>Name</th><th align="right">Cost</th>',
      '<td>Desk</td><td align="right">5</td>',
      '<blockquote><p>Quoted</p></blockquote>',
      '<hr/>',
      '<img src="/assets/desk.png" alt="A desk"/>',
      '<a class="button" href="https://example.com/apply">Apply now</a>',
      '<a class="file" href="/assets/budget.pdf">Budget</a>',
      '<img src="/assets/room.png" alt="The lounge" loading="lazy">',
      '<figcaption>Room 369</figcaption>',
      '<div class="callout warning" role="note"><strong class="kind">warning</strong><p>Deadline is Friday.</p></div>',
      '<iframe src="https://www.youtube.com/embed/abc" title="Welcome video"',
    ])
      expect(text).toContain(html)
  })

  it('works without JavaScript', async () => {
    for (const path of ['/', '/funding', '/events', '/nothing'])
      expect((await website.get(path)).text).not.toContain('<script')
  })
})

describe('layout', () => {
  it('builds the navigation from the list of Pages', async () => {
    const { text } = await website.get('/funding')
    const nav = text.slice(text.indexOf('<nav'), text.indexOf('</nav>'))

    expect(nav).toContain('<a href="/events">Events</a>')
    // The one button that holds the links on a phone.
    expect(nav).toContain('popovertarget="main-menu"')
    expect(nav).toContain('<a href="/funding" aria-current="page">Funding</a>')
    expect(nav).toMatch(
      /popovertarget="about-menu"[^>]*>\s*About\s*<\/button>.*id="about-menu" popover.*<a href="\/team">Team<\/a>/s,
    )
    // Hidden Pages, Home among them, are left out.
    expect(nav).not.toContain('Orientation')
    expect(nav).not.toContain('Home')
    expect(text).toContain('<a class="skip" href="#content">')
    expect(text).toContain('<main id="content"')
  })

  it('lists a long Page by its headings, and rules its documents', async () => {
    portal.pages.set('long', {
      title: 'Long',
      body: [
        '## Documents',
        '- {% file href="/a.pdf" label="Constitution" /%} PDF\n- [By-laws](/b.pdf)',
        '## Meetings',
        '## Your voice',
      ].join('\n\n'),
    })

    const { text } = await website.get('/long')

    expect(text).toContain('<a href="#your-voice">Your voice</a>')
    expect(text).toContain(
      '<ul class="docs"><li><a class="file" href="/a.pdf">',
    )
    expect((await website.get('/funding')).text).not.toContain('On this page')
  })

  it('describes each Page for search and social', async () => {
    const { text } = await website.get('/funding')

    for (const html of [
      '<title>Funding | USSTM</title>',
      '<meta name="description" content="About this.">',
      `<link rel="canonical" href="${ORIGIN}/funding">`,
      '<meta property="og:title" content="Funding | USSTM">',
      '<meta property="og:description" content="About this.">',
      `<meta property="og:url" content="${ORIGIN}/funding">`,
      `<meta property="og:image" content="${ORIGIN}/logo.png">`,
      '<meta name="twitter:card" content="summary">',
      '<meta name="twitter:title" content="Funding | USSTM">',
    ])
      expect(text).toContain(html)

    expect((await website.get('/')).text).toContain(
      `<link rel="canonical" href="${ORIGIN}/">`,
    )
  })

  it('serves its own styles, fonts, and icons', async () => {
    const { text } = await website.get('/')
    expect(text).not.toContain('<style')
    expect(text).not.toMatch(/fonts\.(googleapis|gstatic)/)

    const sheets = [...text.matchAll(/href="(\/_astro\/[^"]+\.css)"/g)]
    const css = (
      await Promise.all(sheets.map(([, href]) => website.get(href)))
    ).map((sheet) => sheet.text)
    expect(css.join()).toContain('Aleo')
    expect(css.join()).toContain('#002956')
    expect(css.join()).not.toMatch(/url\((data|https?):/)

    for (const path of ['/favicon.svg', '/logo.png'])
      expect((await website.get(path)).status).toBe(200)
  })
})

describe('addresses', () => {
  it('redirects /home to /', async () => {
    const { status, headers } = await website.get('/home')

    expect(status).toBe(301)
    expect(headers.get('location')).toBe('/')
  })

  it('answers 404 for a Page the Portal does not have', async () => {
    const { status, text } = await website.get('/nothing')

    expect(status).toBe(404)
    expect(text).toContain('<h1>Page not found</h1>')
    expect(text).toContain('<meta name="robots" content="noindex">')
    expect(text).not.toContain('rel="canonical"')
    expect(text).toContain('<a href="/events">Events</a>')
  })

  it.each([
    '/Events',
    '/a--b',
    '/a_b',
    '/a%20b',
    '/a%2F..%2Fadmin',
    '/%3Fx=1',
    `/${'a'.repeat(81)}`,
    '/events/extra',
  ])('answers 404 for %s without asking the Portal', async (path) => {
    const before = portal.requests.length

    expect((await website.get(path)).status).toBe(404)
    expect(
      portal.requests.slice(before).filter((url) => url !== '/api/v1/pages'),
    ).toEqual([])
  })

  it('lists every published Page in the sitemap', async () => {
    const { status, text, headers } = await website.get('/sitemap.xml')

    expect(status).toBe(200)
    expect(headers.get('content-type')).toContain('application/xml')
    expect([...text.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])).toEqual(
      [
        '/',
        '/academics/feedback-form',
        '/events',
        '/funding',
        '/orientation',
        '/team',
      ].map((path) => `${ORIGIN}${path}`),
    )
  })

  it('points robots at the sitemap', async () => {
    const { text } = await website.get('/robots.txt')

    expect(text).toBe(
      `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`,
    )
  })
})

describe('hostile content', () => {
  const attack = '"><script>alert(1)</script>'

  it('escapes raw HTML, code, and every field', async () => {
    portal.pages.set('attack', {
      title: attack,
      description: attack,
      navigation: 'top_level',
      body: [
        '<script>alert(1)</script>',
        '<img src=x onerror=alert(1)>',
        '| <iframe src="https://evil.example"> |\n| --- |\n| <b>x</b> |',
        '```html\n<script>alert(2)</script>\n```',
        `![x" onerror="alert(3)](/a.png)`,
        `{% button label="<script>alert(4)</script>" href="/a" /%}`,
        `{% embed src="https://docs.google.com/d/1" title="x\\"><script>" /%}`,
      ].join('\n\n'),
    })

    const { status, text } = await website.get('/attack')

    expect(status).toBe(200)
    // What is left without quoted values is the elements and their attributes.
    const markup = text.replace(/="[^"]*"/g, '=""')
    expect(markup).not.toMatch(/<script|<b>|<[^>]*\sonerror=/)
    expect(count(markup, '<iframe')).toBe(1)
    expect(text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(text).toContain('alt="x&quot; onerror=&quot;alert(3)"')
  })

  it.each([
    ['unknown', '{% script %}alert(1){% /script %}'],
    ['script-link', '[x](javascript:alert(1))'],
    ['bad-embed', '{% embed src="https://evil.example/" title="x" /%}'],
    ['variable', '{% $secret %}'],
  ])('refuses to render a body with %s', async (slug, source) => {
    portal.pages.set(slug, { title: 'Bad', body: source })

    const { status, text } = await website.get(`/${slug}`)

    expect(status).toBe(503)
    expect(text).not.toMatch(/alert\(1\)|evil\.example|<script/)
  })
})
