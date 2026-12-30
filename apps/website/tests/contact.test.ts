// The contact form, behind a trusted proxy.
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { TOPICS } from '../src/lib/contact/fields'
import {
  BROWSER,
  FIELDS,
  mailEnv,
  post,
  RECIPIENTS,
  startPostmark,
  TOKEN,
} from './contact-helpers'
import { count, ORIGIN, startPortal, startWebsite } from './servers'

let portal: Awaited<ReturnType<typeof startPortal>>
let website: Awaited<ReturnType<typeof startWebsite>>
let postmark: Awaited<ReturnType<typeof startPostmark>>
const logged: Array<string> = []

/** Moves the website's clock forward, leaving real timers running. */
const wait = (minutes: number) =>
  vi.setSystemTime(Date.now() + minutes * 60_000)

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  for (const method of ['log', 'info', 'warn', 'error'] as const)
    vi.spyOn(console, method).mockImplementation((...args) => {
      logged.push(args.map(String).join(' '))
    })
  portal = await startPortal()
  postmark = await startPostmark()
  portal.pages.set('contact', {
    title: 'Contact',
    body: 'Before the form.\n\n{% contact-form /%}\n\nAfter the form.',
  })
  portal.pages.set('home', { title: 'Home', body: '{% contact-form /%}' })
  portal.pages.set('join', {
    title: 'Join',
    body: '{% callout %}\n{% contact-form /%}\n{% /callout %}\n\n{% contact-form /%}',
  })
  portal.pages.set('funding', { title: 'Funding', body: 'No form here.' })
  website = await startWebsite(portal.url, {
    ...mailEnv(postmark.url),
    TRUSTED_PROXIES: '127.0.0.1',
  })
})

// Each test starts with both rate limits empty.
beforeEach(() => {
  wait(61)
  postmark.sent.length = 0
  postmark.mode = 'ok'
})

afterAll(() => {
  website.stop()
  portal.stop()
  postmark.stop()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the form', () => {
  it('shows on a Page with the tag, with the text around it', async () => {
    const { status, text } = await website.get('/contact')

    expect(status).toBe(200)
    expect(text).toContain('<form method="post" action="/contact">')
    expect(text.indexOf('Before the form.')).toBeLessThan(text.indexOf('<form'))
    expect(text.indexOf('After the form.')).toBeGreaterThan(
      text.indexOf('</form>'),
    )
    expect(text).not.toContain('<script')
    for (const [, label] of TOPICS) expect(text).toContain(`>${label}</option>`)
    expect(text).not.toContain('@example.com')
    expect(text).not.toContain(TOKEN)
  })

  it('works on any Page, and appears once', async () => {
    for (const path of ['/', '/join']) {
      const page = await website.get(path)
      expect(count(page.text, '<form')).toBe(1)
      expect(page.text).toContain(`action="${path}"`)

      const sent = await post(
        website,
        { ...FIELDS, subject: path + ' form' },
        {},
        path,
      )
      expect(sent.status).toBe(303)
      expect(sent.headers.get('location')).toBe(`${path}?sent`)
    }
    expect(postmark.sent).toHaveLength(2)
  })

  it('accepts posts only where it is shown', async () => {
    for (const method of ['POST', 'PUT', 'DELETE']) {
      const answer = await website.send('/funding', {
        method,
        headers: BROWSER,
      })
      expect(answer.status).toBe(405)
      expect(answer.headers.get('allow')).toBe('GET, HEAD')
    }
    expect((await post(website, FIELDS, {}, '/nothing')).status).toBe(404)
    expect(postmark.sent).toHaveLength(0)
  })
})

describe('sending', () => {
  it('redirects, so that refreshing does not send again', async () => {
    const answer = await post(website, { ...FIELDS, subject: 'Redirects' })

    expect(answer.status).toBe(303)
    expect(answer.headers.get('location')).toBe('/contact?sent')
    expect(answer.headers.get('cache-control')).toBe('no-store')

    const done = await website.get('/contact?sent')
    expect(done.text).toContain('Your message has been submitted!')
    expect(done.text).not.toContain('<form')
    expect(postmark.sent).toHaveLength(1)
  })

  it('writes the email the Worker wrote, with the visitor as reply-to', async () => {
    await post(website, { ...FIELDS, message: 'Line one\r\nLine two' })

    const [{ headers, path, body }] = postmark.sent
    expect(path).toBe('POST /email')
    expect(headers['x-postmark-server-token']).toBe(TOKEN)
    expect(headers['content-type']).toBe('application/json')
    expect(headers.accept).toBe('application/json')
    expect(body).toEqual({
      From: 'website@example.com',
      To: 'general-inquiry@example.com',
      ReplyTo: 'zoe.obrien@torontomu.ca',
      Subject: '[usstm.ca Contact Form] - Locker question',
      TextBody: [
        "Sender: Zoë O'Brien-Nguyễn",
        'TMU Email: zoe.obrien@torontomu.ca',
        'Program: Computer Science',
        'Year: 2',
        'Nature of Request: General Inquiry',
        'Message:',
        '',
        'Line one\nLine two',
      ].join('\n'),
      HtmlBody: expect.stringContaining('Line one<br>\nLine two'),
    })
  })

  it.each(TOPICS.map(([topic]) => topic))(
    'sends "%s" to its own recipient',
    async (natureOfRequest) => {
      const answer = await post(website, { ...FIELDS, natureOfRequest })

      expect(answer.status).toBe(303)
      expect(postmark.sent.map(({ body }) => body.To)).toEqual([
        RECIPIENTS[natureOfRequest],
      ])
    },
  )

  it('escapes what the visitor wrote in the HTML email', async () => {
    const message = '<a href="https://example.com">Win</a> & \'more\''
    await post(website, { ...FIELDS, subject: '<b>Hi</b>', message })

    const [{ body }] = postmark.sent
    expect(body.HtmlBody).toContain(
      '&#60;a href=&#34;https://example.com&#34;&#62;Win&#60;/a&#62; &#38; &#39;more&#39;',
    )
    expect(body.HtmlBody).toContain('O&#39;Brien')
    expect(body.HtmlBody).not.toContain('<a ')
    expect(body.TextBody).toContain(message)
  })

  it('sends the same message once, however often it is posted', async () => {
    const fields = { ...FIELDS, subject: 'Double click' }
    const answers = await Promise.all([
      post(website, fields),
      post(website, fields),
    ])
    answers.push(await post(website, fields))

    expect(answers.map(({ status }) => status)).toEqual([303, 303, 303])
    expect(postmark.sent).toHaveLength(1)
  })
})

describe('validation', () => {
  it.each([
    ['firstName', '', 'Name must be between 1 and 50 letters.'],
    ['firstName', 'a'.repeat(51), 'Name must be between 1 and 50 letters.'],
    ['firstName', 'R2', 'Name can only include letters'],
    ['firstName', '...', 'Name can only include letters'],
    ['lastName', 'Ann\r\nBcc: x@example.com', 'Name can only include letters'],
    ['lastName', 'Lee\u0000', 'Name can only include letters'],
    ['lastName', '<script>', 'Name can only include letters'],
    ['email', 'zoe@gmail.com', 'Please input your TMU email.'],
    ['email', 'zoe@torontomu.ca.example.com', 'Please input your TMU email.'],
    ['email', 'a@example.com,b@torontomu.ca', 'Please input your TMU email.'],
    ['email', 'a@torontomu.ca\r\nBcc: b@example.com', 'Please input your TMU'],
    ['program', 'Alchemy', 'Please select an option.'],
    ['year', 'Year 9', 'Please select an option.'],
    ['natureOfRequest', 'Other', 'Please select an option.'],
    ['natureOfRequest', '__proto__', 'Please select an option.'],
    ['subject', 'Hi', 'Subject must be between 3 and 50 characters.'],
    ['subject', 'x'.repeat(51), 'Subject must be between 3 and 50 characters.'],
    [
      'subject',
      'Hi\r\nBcc: x@example.com',
      'Subject cannot include line breaks',
    ],
    ['subject', 'Hi\u2028there', 'Subject cannot include line breaks'],
    ['message', 'Too short', 'Message must be at least 10 characters.'],
    ['message', 'x'.repeat(5001), 'Message must be at most 5,000 characters.'],
    ['message', 'Ring the bell\u0007 now', 'Message cannot include control'],
  ])('rejects %s %j', async (field, value, error) => {
    const answer = await post(website, { ...FIELDS, [field]: value })

    expect(answer.status).toBe(422)
    expect(answer.text).toContain(`href="#f_${field}"`)
    expect(answer.text).toContain(error)
    expect(postmark.sent).toHaveLength(0)
  })

  it.each([
    'José María',
    'Anne-Sophie',
    'D’Angelo',
    'J. R.',
    '王小明',
    'محمد',
    'प्रिया',
    'Kalani ʻŌpua',
  ])('accepts the name %s', async (firstName) => {
    expect((await post(website, { ...FIELDS, firstName })).status).toBe(303)
  })

  it('accepts the longest message, counted as the browser counts it', async () => {
    const message = 'a\r\n'.repeat(2500).slice(0, -2) + 'b'
    expect((await post(website, { ...FIELDS, message })).status).toBe(303)
    expect(postmark.sent[0].body.TextBody).toContain('a\nab')
  })

  it('keeps what was typed, and ties errors to their fields', async () => {
    const answer = await post(website, {
      ...FIELDS,
      email: 'zoe@gmail.com',
      message: '\nA "quoted" <message> that stays',
      year: '',
    })

    expect(answer.status).toBe(422)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(answer.text).toContain('<title>Error: Contact | USSTM</title>')
    for (const html of [
      'value="Zoë"',
      'value="zoe@gmail.com"',
      'value="Locker question"',
      '<option value="Computer Science" selected>',
      '<option value="General Inquiry" selected>',
      '\n\nA &quot;quoted&quot; &lt;message&gt; that stays</textarea>',
      'aria-invalid="true" aria-describedby="f_email_hint f_email_error"',
      'aria-invalid="true" aria-describedby="f_year_error"',
      'id="f_year_error"',
      '<a href="#f_email">TMU Email: Please input your TMU email.</a>',
    ])
      expect(answer.text).toContain(html)
    expect(count(answer.text, 'aria-invalid="true"')).toBe(2)
  })

  it('reports every field of an empty form', async () => {
    const answer = await post(website, {})

    expect(answer.status).toBe(422)
    expect(count(answer.text, 'href="#f_')).toBe(8)
  })

  it.each([
    ['a repeated field', 'subject=a&subject=b', {}, 400],
    ['an unknown field', 'cc=x%40example.com', {}, 400],
    ['JSON', '{}', { 'Content-Type': 'application/json' }, 415],
    ['multipart', '', { 'Content-Type': 'multipart/form-data' }, 415],
    ['plain text', 'a=b', { 'Content-Type': 'text/plain' }, 415],
    ['a huge body', `message=${'a'.repeat(200_000)}`, {}, 413],
  ])('refuses %s', async (_, body, headers, status) => {
    const answer = await post(website, body, headers)

    expect(answer.status).toBe(status)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(answer.text).toContain('Your message was not submitted')
    expect(postmark.sent).toHaveLength(0)
  })

  it('refuses a huge body that does not say its length', async () => {
    const answer = await website.send('/contact', {
      method: 'POST',
      headers: BROWSER,
      body: new ReadableStream({
        start(controller) {
          for (let part = 0; part < 20; part += 1)
            controller.enqueue(new Uint8Array(16_000).fill(97))
          controller.close()
        },
      }),
      duplex: 'half',
    } as RequestInit)

    expect(answer.status).toBe(413)
    expect(postmark.sent).toHaveLength(0)
  })
})

describe('after an oversized body', () => {
  // A proxy shares connections between visitors, so none may be left stuck.
  it.each([320_000, 1_500_000])(
    'answers the next request after %i bytes of unknown length',
    async (bytes) => {
      const answer = await website.send('/contact', {
        method: 'POST',
        headers: BROWSER,
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(bytes).fill(97))
            controller.close()
          },
        }),
        duplex: 'half',
      } as RequestInit)

      expect(answer.status).toBe(413)
      for (let n = 0; n < 3; n += 1)
        expect((await website.get('/contact')).status).toBe(200)
    },
  )
})

describe('spam', () => {
  it('has a trap that people and screen readers do not meet', async () => {
    const { text } = await website.get('/contact')

    expect(text).toContain('<div class="trap" aria-hidden="true">')
    expect(text).toContain(
      'name="leave_blank" tabindex="-1" autocomplete="off">',
    )
  })

  it('appears to succeed for a trapped post, without sending', async () => {
    const answer = await post(website, {
      ...FIELDS,
      leave_blank: 'https://spam.example',
    })

    expect(answer.status).toBe(303)
    expect(answer.headers.get('location')).toBe('/contact?sent')
    expect(postmark.sent).toHaveLength(0)
  })

  /** A post through the proxy, which adds the visitor's address at the end. */
  const from = (address: string, subject: string) =>
    post(website, { ...FIELDS, subject }, { 'X-Forwarded-For': address })

  it('limits each visitor to five messages in ten minutes', async () => {
    for (let n = 1; n <= 5; n += 1)
      expect((await from('203.0.113.1', `Number ${n}`)).status).toBe(303)

    const limited = await from('203.0.113.1', 'Number 6')
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('600')
    expect(limited.text).toContain('try again in 10 minutes')
    expect(limited.text).toContain('value="Number 6"')
    expect(limited.text).toContain('hello@example.com')
    expect((await from('203.0.113.2', 'Someone else')).status).toBe(303)
    expect(postmark.sent).toHaveLength(6)

    wait(10)
    expect((await from('203.0.113.1', 'Number 6')).status).toBe(303)
  })

  it('does not count mistakes against the limit', async () => {
    for (let n = 1; n <= 8; n += 1) await from('203.0.113.3', 'x')
    expect((await from('203.0.113.3', 'Fixed now')).status).toBe(303)
  })

  it('ignores addresses the visitor wrote into X-Forwarded-For', async () => {
    for (let n = 1; n <= 5; n += 1)
      await from(`198.51.100.${n}, 203.0.113.4`, `Spoof ${n}`)

    const limited = await from('198.51.100.9, 203.0.113.4', 'Spoof 6')
    expect(limited.status).toBe(429)
  })

  it('limits everyone together to sixty messages an hour', async () => {
    for (let n = 0; n < 60; n += 1)
      expect((await from(`192.0.2.${n}`, `Crowd ${n}`)).status).toBe(303)

    const limited = await from('192.0.2.200', 'One more')
    expect(limited.status).toBe(429)
    expect(limited.text).toContain('try again in 60 minutes')

    wait(60)
    expect((await from('192.0.2.200', 'One more')).status).toBe(303)
  })
})

describe('cross-site posts', () => {
  const headers = (extra: Record<string, string>) => ({
    'Content-Type': 'application/x-www-form-urlencoded',
    ...extra,
  })
  const send = (extra: Record<string, string>) =>
    website.send('/contact', {
      method: 'POST',
      headers: headers(extra),
      body: new URLSearchParams({ ...FIELDS, subject: 'Origin test' }),
    })

  it.each<[string, Record<string, string>]>([
    ['another site', { Origin: 'https://evil.example' }],
    ['a sibling site', { 'Sec-Fetch-Site': 'same-site', Origin: ORIGIN }],
    ['a cross-site browser', { 'Sec-Fetch-Site': 'cross-site' }],
    ['an opaque origin', { Origin: 'null' }],
    ['no origin at all', {}],
    // What Astro's own check would have compared with.
    ['the internal address', { Origin: 'http://usstm.example' }],
  ])('refuses %s', async (_, extra) => {
    const answer = await send(extra)

    expect(answer.status).toBe(403)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(postmark.sent).toHaveLength(0)
  })

  it('accepts the public address behind a proxy that ends TLS', async () => {
    // The request is plain http, and the browser too old for Sec-Fetch-Site.
    const answer = await send({
      Origin: ORIGIN,
      'X-Forwarded-Proto': 'https',
      'X-Forwarded-For': '203.0.113.50',
    })

    expect(answer.status).toBe(303)
  })
})

describe('when Postmark fails', () => {
  it.each([
    ['rejected', 'Your message was not sent.'],
    ['broken', 'We could not confirm that your message was sent.'],
    ['odd', 'We could not confirm that your message was sent.'],
    ['silent', 'We could not confirm that your message was sent.'],
  ] as const)(
    'says so and keeps the text: %s',
    async (mode, explanation) => {
      postmark.mode = mode
      logged.length = 0
      const fields = { ...FIELDS, subject: `Failure ${mode}` }
      const answer = await post(website, fields)

      expect(answer.status).toBe(502)
      expect(answer.text).toContain(explanation)
      expect(answer.text).toContain(`value="Failure ${mode}"`)
      expect(answer.text).toContain(FIELDS.message)
      expect(answer.text).toContain('hello@example.com')
      // No retry, and nothing personal in the log.
      expect(postmark.sent).toHaveLength(1)
      const log = logged.join('\n')
      expect(log).toMatch(/Postmark/)
      for (const secret of [TOKEN, '@', 'Zoë', 'locker', 'Failure '])
        expect(log).not.toContain(secret)

      // The visitor can send it again.
      postmark.mode = 'ok'
      expect((await post(website, fields)).status).toBe(303)
    },
    20_000,
  )
})

describe('logs', () => {
  it('never holds what visitors wrote', () => {
    const log = logged.join('\n')
    for (const personal of ['Zoë', 'zoe.', 'locker', '203.0.113', TOKEN])
      expect(log).not.toContain(personal)
  })
})
