import Markdoc from '@markdoc/markdoc'
import type { RenderableTreeNode } from '@markdoc/markdoc'
import { describe, expect, it } from 'vitest'

import {
  BODY_MAX_LENGTH,
  BUILT_IN_SLUGS,
  RESERVED_SLUGS,
  pagePath,
  renderContent,
  slugError,
  validateContent,
} from './index'

type Found = { name: string; attributes: Record<string, unknown> }

/** Every element of the rendered tree, in document order. */
function elements(source: string) {
  const found: Array<Found> = []
  function visit(node: RenderableTreeNode) {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!Markdoc.Tag.isTag(node)) return
    found.push({ name: node.name, attributes: node.attributes })
    node.children.forEach(visit)
  }
  visit(renderContent(source))
  return found
}

const messages = (source: string) =>
  validateContent(source).map(({ message }) => message)

describe('tags', () => {
  it.each([
    ['{% button label="Join" href="https://example.com" /%}', 'Button'],
    ['{% image src="/a.webp" alt="A lab" /%}', 'Image'],
    [
      '{% image src="https://example.com/a.webp" alt="A lab" caption="Lab" /%}',
      'Image',
    ],
    ['{% image src="/a.webp" decorative=true /%}', 'Image'],
    ['{% file href="/assets/a.pdf" label="Booklet" /%}', 'File'],
    ['{% callout %}\nRead this.\n{% /callout %}', 'Callout'],
    ['{% callout kind="warning" %}\nRead this.\n{% /callout %}', 'Callout'],
    [
      '{% embed src="https://docs.google.com/forms/d/1" title="Form" /%}',
      'Embed',
    ],
    ['{% question title="Why?" %}\nBecause.\n{% /question %}', 'Question'],
    ['{% events /%}', 'Events'],
    ['{% clubs /%}', 'Clubs'],
    ['{% board /%}', 'Board'],
    ['{% contact-form /%}', 'ContactForm'],
  ])('accepts %s', (source, name) => {
    expect(validateContent(source)).toEqual([])
    expect(elements(source).map((element) => element.name)).toContain(name)
  })

  it('keeps a question title and its Markdown answer', () => {
    const [, question, ...answer] = elements(
      '{% question title="How?" %}\nSee [events](/events).\n\n- one\n{% /question %}',
    )
    expect(question.attributes).toEqual({ title: 'How?' })
    expect(answer.map((element) => element.name)).toEqual(
      expect.arrayContaining(['p', 'a', 'ul', 'li']),
    )
  })

  it('defaults a callout to a note and keeps its content', () => {
    const [, callout, paragraph] = elements(
      '{% callout %}\nRead **this**.\n{% /callout %}',
    )
    expect(callout.attributes).toEqual({ kind: 'note' })
    expect(paragraph.name).toBe('p')
  })

  it.each([
    ['{% button href="/a" /%}', "Missing required attribute: 'label'"],
    ['{% button label="Go" /%}', "Missing required attribute: 'href'"],
    ['{% button label="  " href="/a" /%}', "'label' cannot be empty."],
    ['{% image src="/a.png" /%}', "Describe it with 'alt'"],
    ['{% image src="/a.png" decorative=false /%}', "Describe it with 'alt'"],
    ['{% image src="/a.png" alt="A" decorative=true /%}', 'has no alt text'],
    ['{% image src="/a.png" decorative="yes" /%}', 'must be type of'],
    ['{% image src="/a.png" alt="" /%}', "'alt' cannot be empty."],
    ['{% image alt="A" /%}', "Missing required attribute: 'src'"],
    ['{% file href="/a.pdf" /%}', "Missing required attribute: 'label'"],
    ['{% file label="A" /%}', "Missing required attribute: 'href'"],
    ['{% embed src="https://docs.google.com/x" /%}', "'title'"],
    ['{% callout kind="danger" %}\nx\n{% /callout %}', "'kind' must match"],
    ['{% button label=1 href="/a" /%}', 'must be type of'],
    ['{% button label="a" href="/a" target="_blank" /%}', "'target'"],
    ['{% button "Join" href="/a" label="a" /%}', "'primary'"],
    [
      '{% question %}\nx\n{% /question %}',
      "Missing required attribute: 'title'",
    ],
    [
      '{% question title=" " %}\nx\n{% /question %}',
      "'title' cannot be empty.",
    ],
    ['{% question title="Why?" %}\n{% /question %}', 'Write the answer'],
    ['{% question title="Why?" /%}', 'Write the answer'],
    ['{% events limit=3 /%}', "Invalid attribute: 'limit'"],
    ['{% events %}\nHello\n{% /events %}', 'should be self-closing'],
    ['See {% events /%} here.', 'Put {% events %} on its own line.'],
    ['{% callout %}x{% /callout %}', 'Put {% callout %} on its own line.'],
    ['{% callout %}\nx', 'missing closing'],
    ['x\n\n{% /callout %}', 'missing opening'],
    ['{% button label="a" href=/a /%}', 'Invalid tag syntax'],
  ])('rejects %s', (source, message) => {
    expect(messages(source).join('\n')).toContain(message)
  })
})

describe('unknown syntax', () => {
  it.each([
    ['{% script /%}', 'Unknown tag: {% script %}.'],
    ['{% constructor /%}', 'Unknown tag'],
    ['{% if true %}\nx\n{% /if %}', 'Unknown tag: {% if %}.'],
    ['{% partial file="x.md" /%}', 'Unknown tag: {% partial %}.'],
    ['{% table %}\n* a\n{% /table %}', 'Unknown tag: {% table %}.'],
    ['{% slot "a" /%}', 'Unknown tag: {% slot %}.'],
    ['{% $name %}', 'Variables and functions'],
    ['Hello {% $user.name %}', 'Variables and functions'],
    ['Hello {% @name %}', 'Variables and functions'],
    ['{% upper("a") %}', 'Variables and functions'],
    ['{% button label=$x href="/a" /%}', 'Variables and functions'],
    ['{% button label=upper("a") href="/a" /%}', 'Variables and functions'],
    ['## Title {% #custom %}', 'Annotations'],
    ['Text {% .big %}', 'Annotations'],
    ['```js {% process=false %}\nx\n```', 'Annotations'],
    ['{% button label="a" href="/a" .big /%}', 'ids and classes'],
    ['{% callout id="x" %}\nx\n{% /callout %}', 'ids and classes'],
    ['---\ntitle: x\n---\nBody', 'Front matter'],
    ['a\0b', 'null character'],
  ])('rejects %j', (source, message) => {
    expect(messages(source).join('\n')).toContain(message)
  })

  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    'Hi <a href="javascript:alert(1)">there</a>',
    '<!-- comment -->',
    '<iframe src="https://evil.example"></iframe>',
  ])('keeps raw HTML %j as text', (source) => {
    const names = elements(source).map((element) => element.name)
    expect(names.filter((name) => !['article', 'p'].includes(name))).toEqual([])
    expect(Markdoc.renderers.html(renderContent(source))).not.toMatch(
      /<(script|img|a[\s>]|iframe|!)/,
    )
  })

  it('shows tags inside code as written', () => {
    for (const source of [
      '`{% events /%}`',
      '```\n{% events /%}\n{% $x %}\n{% /callout %}\n```\n\nAfter',
      '```\n{% callout %}\n```\n\nAfter',
    ]) {
      expect(validateContent(source)).toEqual([])
      const names = elements(source).map((element) => element.name)
      expect(names).not.toContain('Events')
      expect(names).not.toContain('Callout')
    }
    expect(
      Markdoc.renderers.html(renderContent('```\n{% a %}\n```\n\nAfter')),
    ).toContain('<p>After</p>')
  })
})

describe('links', () => {
  const inLink = (url: string) => `[go](${url})`
  const inButton = (url: string) => `{% button label="go" href="${url}" /%}`
  const inFile = (url: string) => `{% file label="go" href="${url}" /%}`
  const inImage = (url: string) => `{% image alt="go" src="${url}" /%}`
  const inMarkdownImage = (url: string) => `![go](${url})`

  it.each([
    'https://example.com/a?b=1#c',
    'HTTPS://EXAMPLE.COM',
    'mailto:info@usstm.ca',
    'tel:+14165550100',
    '/events',
    '/assets/Housing%20Booklet.pdf',
    '#conference-funding',
  ])('allows the link %s', (url) => {
    expect(validateContent(inLink(url))).toEqual([])
    expect(validateContent(inButton(url))).toEqual([])
  })

  const unsafe = [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'data:image/png;base64,AAAA',
    'vbscript:x',
    'file:///etc/passwd',
    'http://example.com',
    'ftp://example.com',
    '//evil.com',
    '/\\evil.com',
    '\\\\evil.com',
    '/%2F/evil.com',
    '/%2fevil.com',
    '/%5Cevil.com',
    '/%09/evil.com',
    '/a%0d%0aSet-Cookie:x',
    'https:evil.com',
    'https:/evil.com',
    'https://',
    'https://user:pass@example.com',
    'evil.com',
    'relative/path',
    '',
    'mailto:',
  ]

  it.each(unsafe)('rejects the link %j everywhere', (url) => {
    expect(validateContent(inButton(url))).not.toEqual([])
    expect(validateContent(inFile(url))).not.toEqual([])
    expect(validateContent(inImage(url))).not.toEqual([])
    // Not every string is a Markdown destination, but none may become a link.
    for (const source of [inLink(url), inMarkdownImage(url)]) {
      if (validateContent(source).length) continue
      const names = elements(source).map((element) => element.name)
      expect(names).not.toContain('a')
      expect(names).not.toContain('img')
    }
  })

  it.each([
    'javascript:alert(1)',
    '&#106;avascript:alert(1)',
    'javascript&colon;alert(1)',
    'data:image/png;base64,AAAA',
    'http://example.com',
    '//evil.com',
    '</\t/evil.com>',
    '< javascript:alert(1)>',
    '<java script:alert(1)>',
    '/\\evil.com',
    '%6Aavascript:alert(1)',
  ])('reports the Markdown link %j', (url) => {
    expect(validateContent(inLink(url))).toEqual([
      expect.objectContaining({ line: 1 }),
    ])
  })

  it('reports autolinks and reference links', () => {
    expect(validateContent('<javascript:alert(1)>')).toHaveLength(1)
    expect(validateContent('[a][b]\n\n[b]: http://example.com')).toHaveLength(1)
    expect(validateContent('<info@usstm.ca>')).toEqual([])
  })

  // Tag strings understand \n, \t, and \r escapes.
  it.each([
    'java\\nscript:alert(1)',
    '/\\t/evil.com',
    ' https://example.com',
    'https://exa mple.com',
    'java\u200Bscript:alert(1)',
    '/\u00A0/evil.com',
    '/\u202Ex',
  ])('rejects hidden characters in %j', (url) => {
    expect(validateContent(inButton(url))).not.toEqual([])
  })

  it.each(['mailto:a@b.ca', 'tel:123', '#top'])(
    'only allows https and site paths for images and files, not %s',
    (url) => {
      expect(validateContent(inImage(url))).not.toEqual([])
      expect(validateContent(inFile(url))).not.toEqual([])
      expect(validateContent(inMarkdownImage(url))).not.toEqual([])
    },
  )

  it('requires Markdown images to have alt text', () => {
    expect(messages('![](/a.png)')).toEqual([
      'Describe the image between the square brackets.',
    ])
  })
})

describe('embeds', () => {
  const embed = (src: string) => `{% embed src="${src}" title="t" /%}`

  it.each([
    'https://www.youtube-nocookie.com/embed/abc',
    'https://www.youtube.com/embed/abc?start=1',
    'https://docs.google.com/forms/d/e/1/viewform?embedded=true',
    'https://calendar.google.com/calendar/embed?src=a%40b.ca',
    'https://drive.google.com/file/d/1/preview',
  ])('allows %s', (src) => {
    expect(validateContent(embed(src))).toEqual([])
    expect(elements(embed(src))[1].attributes.src).toBe(src)
  })

  it.each([
    'http://docs.google.com/x',
    '//docs.google.com/x',
    '/embed/abc',
    'https://youtube.com/embed/abc',
    'https://www.youtube.com/watch?v=abc',
    'https://www.youtube.com/embed/../watch',
    'https://www.youtube.com/embed/%2e%2e/watch',
    'https://docs.google.com.evil.com/x',
    'https://evildocs.google.com/x',
    'https://docs.google.com./x',
    'https://docs.google.com:8443/x',
    'https://docs.google.com@evil.com/x',
    'https://evil.com/?https://docs.google.com/',
    'https://evil.com\\@docs.google.com/x',
    'https://sites.google.com/x',
    'https://dосs.google.com/x', // Cyrillic letters
  ])('rejects %s', (src) => {
    expect(validateContent(embed(src))).not.toEqual([])
  })
})

describe('headings', () => {
  it.each(['# Title', 'Text\n\n#  Title', '> # Quoted'])(
    'keeps level 1 for the page title: %j',
    (source) => {
      expect(messages(source)).toEqual([
        'The page title is the only level 1 heading. Start headings with ##.',
      ])
    },
  )

  it('gives headings stable, distinct ids', () => {
    const source =
      '## Conference funding\n\n## Conference funding!\n\n### `Étude` **2**\n\n## ?\n\n## Conference funding 2'
    const ids = elements(source)
      .filter((element) => /^h\d$/.test(element.name))
      .map((element) => element.attributes.id)
    expect(ids).toEqual([
      'conference-funding',
      'conference-funding-2',
      'étude-2',
      'section',
      'conference-funding-2-2',
    ])
    expect(elements(source).map((element) => element.attributes.id)).toEqual(
      elements(source).map((element) => element.attributes.id),
    )
  })
})

describe('errors', () => {
  it('reports the 1-based line of each problem, in order', () => {
    const source = [
      '## Fine', // 1
      '', // 2
      'First line', // 3
      '[bad](http://a.ca) second line', // 4
      '', // 5
      '- item', // 6
      '- {% nope /%}', // 7
    ].join('\n')
    expect(validateContent(source)).toEqual([
      { line: 7, message: 'Unknown tag: {% nope %}.' },
    ])
    expect(
      validateContent(source.replace('{% nope /%}', 'ok\n\n# No')),
    ).toEqual([
      expect.objectContaining({ line: 4 }),
      expect.objectContaining({ line: 9 }),
    ])
  })

  it('names the tag and line inside a block', () => {
    expect(
      validateContent(
        'a\n\n{% callout %}\n\n{% button label="x" /%}\n{% /callout %}',
      ),
    ).toEqual([
      {
        line: 5,
        message: "{% button %}: Missing required attribute: 'href'",
      },
    ])
  })

  it('accepts ordinary Markdown', () => {
    expect(
      validateContent(
        '## A\n\n**Bold\nsoft** _em_ ~~no~~ `code`\n\n1. one\n2. two\n\n> quote\n\n---\n\n| a | b |\n| - | :-: |\n| 1 | 2 |\n',
      ),
    ).toEqual([])
    expect(validateContent('')).toEqual([])
    expect(validateContent('a\r\nb')).toEqual([])
  })

  it('limits the body to 100,000 characters, counting characters', () => {
    expect(BODY_MAX_LENGTH).toBe(100_000)
    expect(validateContent('é'.repeat(100_000))).toEqual([])
    expect(validateContent('😀'.repeat(100_000))).toEqual([])
    expect(messages('a'.repeat(100_001))).toEqual([
      'The body can be at most 100,000 characters.',
    ])
  })

  it('refuses bodies built to be slow or deep', () => {
    expect(messages('{%'.repeat(40_000))).toEqual([
      'A page can use at most 1000 tags.',
    ])
    expect(
      messages(
        `${'{% callout %}\n'.repeat(400)}${'{% /callout %}\n'.repeat(400)}`,
      ),
    ).toContain('Tags are nested too deeply.')
    expect(() => validateContent('>'.repeat(50_000))).not.toThrow()
    expect(() => validateContent('['.repeat(50_000))).not.toThrow()
  })

  it('refuses to render invalid content', () => {
    expect(() => renderContent('# No')).toThrow('line 1')
  })
})

describe('slugs', () => {
  it.each(['orientation', 'a', 'frosh-2027', '2027', 'a'.repeat(80)])(
    'accepts %s',
    (slug) => expect(slugError(slug)).toBeNull(),
  )

  it.each([
    '',
    'A',
    'a b',
    'a/b',
    'a--b',
    '-a',
    'a-',
    'a_b',
    'é',
    'a.pdf',
    'a\n',
    'a'.repeat(81),
  ])('rejects %j', (slug) => expect(slugError(slug)).toContain('lowercase'))

  it.each([
    ...BUILT_IN_SLUGS,
    'index',
    'api',
    'assets',
    'beta',
    'preview',
    'admin',
    'robots',
    'sitemap',
    'favicon',
    '404',
    '500',
  ])('reserves %s', (slug) => {
    expect(RESERVED_SLUGS.has(slug)).toBe(true)
    expect(slugError(slug)).toContain('used by the website')
  })

  it('serves Home at the root', () => {
    expect(BUILT_IN_SLUGS).toContain('home')
    expect(pagePath('home')).toBe('/')
    expect(pagePath('events')).toBe('/events')
  })

  it('reserves _astro, which is not a valid address anyway', () => {
    expect(RESERVED_SLUGS.has('_astro')).toBe(true)
    expect(slugError('_astro')).not.toBeNull()
  })
})
