// The academic feedback form, against a fake Apps Script.
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  BROWSER,
  FIELDS,
  mailEnv,
  post,
  startPostmark,
} from './contact-helpers'
import {
  answers,
  controls,
  decode,
  fixture,
  PATH,
  PRIVATE,
  startScript,
  type Mode,
  type Pairs,
} from './feedback-helpers'
import { count, ORIGIN, startPortal, startWebsite } from './servers'
import { COURSE_PATTERN, NAME_PATTERN } from '../src/lib/feedback/questions'

let portal: Awaited<ReturnType<typeof startPortal>>
let website: Awaited<ReturnType<typeof startWebsite>>
let script: Awaited<ReturnType<typeof startScript>>
let postmark: Awaited<ReturnType<typeof startPostmark>>
const logged: Array<string> = []

const wait = (minutes: number) =>
  vi.setSystemTime(Date.now() + minutes * 60_000)

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  for (const method of ['log', 'info', 'warn', 'error'] as const)
    vi.spyOn(console, method).mockImplementation((...args) => {
      logged.push(args.map(String).join(' '))
    })
  portal = await startPortal()
  script = await startScript()
  postmark = await startPostmark()
  portal.pages.set('contact', {
    title: 'Contact',
    body: '{% contact-form /%}',
    navigation: 'top_level',
  })
  portal.pages.set('academics', {
    title: 'Academics',
    navigation: 'top_level',
  })
  website = await startWebsite(portal.url, {
    ...mailEnv(postmark.url),
    FEEDBACK_TEST_SCRIPT_URL: script.url,
    TRUSTED_PROXIES: '127.0.0.1',
  })
})

// Each test starts with empty rate limits, and nothing recently sent.
beforeEach(() => {
  wait(61)
  script.requests.length = 0
  script.mode = 'success'
  logged.length = 0
})

afterAll(() => {
  website.stop()
  portal.stop()
  script.stop()
  postmark.stop()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const submit = (pairs: Pairs, headers: Record<string, string> = {}) =>
  post(website, new URLSearchParams(pairs).toString(), headers, PATH)

/** What the fake was posted, as the fields of the multipart form. */
async function received(index = 0) {
  const { body, headers } = script.posts()[index]
  const form = await new Response(new Uint8Array(body), {
    headers: { 'Content-Type': headers['content-type']! },
  }).formData()
  return [...form.entries()]
}

describe('the page', () => {
  it('has the old form’s controls, names, options, and rules, in order', async () => {
    const { status, text } = await website.get(PATH)

    expect(status).toBe(200)
    const rendered = controls(text).map(
      ({ tag, name, type, value, required, maxlength, pattern }) => ({
        name,
        type: tag === 'textarea' ? 'textarea' : type,
        ...(type === 'radio' && { value }),
        required: required !== undefined,
        ...(maxlength !== undefined && { maxlength }),
        ...(pattern !== undefined && { pattern }),
      }),
    )
    // The only rules that are not the old page's.
    const patterns: Record<string, string> = {
      Name: NAME_PATTERN,
      'Instructor Name': NAME_PATTERN,
      'Course Code and Name': COURSE_PATTERN,
    }
    expect(rendered).toEqual(
      fixture.controls.map((one) =>
        one.name in patterns ? { ...one, pattern: patterns[one.name] } : one,
      ),
    )
    expect(new Set(controls(text).map(({ id }) => id)).size).toBe(
      fixture.controls.length,
    )
  })

  it('has the old page’s wording, in order', async () => {
    const { text } = await website.get(PATH)
    const shown = decode(
      text
        .slice(text.indexOf('<main'), text.indexOf('</main>'))
        .replace(/<[^>]*>/g, ' '),
    )
      .replace(/\s+/g, ' ')
      .replace(/ \./g, '.')

    // The old page had one row of column headings over each table. Here every
    // question has its own, so they are expected after each question.
    const expected: Array<string> = []
    let columns: Array<string> = []
    for (let n = 0; n < fixture.text.length; n += 1) {
      const line = fixture.text[n]
      expected.push(line)
      if (line.startsWith('Please fill out')) {
        columns = fixture.text.slice(n + 1, n + 7)
        n += 6
      } else if (line.startsWith('Describe your feedback')) columns = []
      else if (columns.length) expected.push(...columns)
    }

    let from = 0
    for (const line of [fixture.title, ...fixture.intro, ...expected]) {
      const at = shown.indexOf(line.replace(/\s+/g, ' '), from)
      expect(at, `"${line}" is missing or out of order`).toBeGreaterThan(-1)
      from = at + line.length
    }
  })

  it('posts to itself, with no script, in the site’s layout', async () => {
    const { text } = await website.get(PATH)

    expect(text).toContain(`<form method="post" action="${PATH}">`)
    expect(text).not.toContain('<script')
    expect(text).not.toContain('script.google')
    expect(text).toContain('<title>Academic Feedback Form | USSTM</title>')
    expect(text).toContain(`<link rel="canonical" href="${ORIGIN}${PATH}">`)
    expect(text).toContain('<div class="trap" aria-hidden="true">')
    // No navigation link claims to be this page.
    expect(text).not.toContain('aria-current')
    const sitemap = await website.get('/sitemap.xml')
    expect(sitemap.text).toContain(`<loc>${ORIGIN}${PATH}</loc>`)
  })

  it('leaves other addresses alone', async () => {
    const academics = await website.get('/academics')
    expect(academics.status).toBe(200)
    expect(academics.text).not.toContain('Feedback Form')
    expect((await website.get('/academics/other')).status).toBe(404)

    const put = await website.send(PATH, { method: 'PUT', headers: BROWSER })
    expect(put.status).toBe(405)
    expect(put.headers.get('allow')).toBe('GET, HEAD, POST')
  })

  it('does not need the Portal', async () => {
    portal.failure = 'error'
    wait(2)
    expect((await website.get(PATH)).status).toBe(200)
    portal.failure = undefined
  })
})

describe('sending', () => {
  it('relays the same fields, in order, as the browser did before', async () => {
    const pairs = answers()
    const answer = await submit([...pairs, ['leave_blank', '']], {
      'User-Agent': 'Secret Browser',
      'X-Forwarded-For': '203.0.113.7',
      Cookie: 'Secret=1',
    })

    expect(answer.status).toBe(303)
    expect(answer.headers.get('location')).toBe(`${PATH}?sent`)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(await received()).toEqual(pairs)

    const [sent, reply] = script.requests
    expect(script.requests).toHaveLength(2)
    expect(sent.method).toBe('POST')
    expect(sent.path).toBe(new URL(fixture.action).pathname)
    expect(sent.headers['content-type']).toMatch(/^multipart\/form-data;/)
    // Nothing about the visitor goes with it.
    expect(JSON.stringify([sent.headers, reply.headers])).not.toMatch(
      /Secret|203\.0\.113|cookie|forwarded|referer|origin/i,
    )
    expect(reply.method).toBe('GET')
    expect(reply.path).toBe('/reply?key=one-time-secret')
    expect(reply.body).toHaveLength(0)
    expect(logged).toEqual([])

    const done = await website.get(`${PATH}?sent`)
    expect(done.text).toContain('Your feedback has been submitted.')
    expect(done.text).not.toContain('<form')
  })

  it('keeps both of a repeated name, empty boxes, and odd names', async () => {
    await submit(answers())
    const fields = await received()
    const named = (name: string) =>
      fields.filter(([one]) => one === name).map(([, value]) => value)

    expect(
      named(
        'Describe your feedback regarding course content (feel free to elaborate on the choices above).',
      ),
    ).toEqual([
      'Secretfirst grading was late.',
      'Secretsecond lectures ran over.',
    ])
    expect(
      named(
        'What is one positive aspect of the course/instructor that they should continue?',
      ),
    ).toEqual(['', 'Secretpositive: clear "slides" & <notes>'])
    expect(named(' [Assessments reflected course content]')).toEqual(['N/A'])
    expect(named('Is there anything else you would like to mention')).toEqual([
      '',
    ])
    expect(
      named(
        'Do you have additional feedback concerning course content and delivery?',
      ),
    ).toEqual([])
  })

  it('sends new lines as browsers do, and counts them as one', async () => {
    const longest = 'a\r\n'.repeat(250)
    const answer = await submit(
      answers({ 'In what manner can USSTM best support you?': longest }),
    )

    expect(answer.status).toBe(303)
    const { body } = script.posts()[0]
    expect(body.toString()).toContain(`\r\n\r\n${longest}\r\n--`)
  })

  it('does not send what only the trap catches', async () => {
    const answer = await submit([
      ...answers(),
      ['leave_blank', 'https://spam.example'],
    ])

    expect(answer.status).toBe(303)
    expect(answer.headers.get('location')).toBe(`${PATH}?sent`)
    expect(script.requests).toHaveLength(0)
  })

  it('sends the same answers once, however often they are posted', async () => {
    const pairs = answers()
    const all = await Promise.all([submit(pairs), submit(pairs)])
    all.push(await submit(pairs))

    expect(all.map(({ status }) => status)).toEqual([303, 303, 303])
    expect(script.posts()).toHaveLength(1)
  })

  it('accepts a reply that arrives without a redirect', async () => {
    script.mode = 'direct'

    expect((await submit(answers())).status).toBe(303)
    expect(logged).toEqual([])
  })

  it('counts another 2xx reply as sent, and warns without content', async () => {
    script.mode = 'html'
    expect((await submit(answers())).status).toBe(303)

    expect(logged).toHaveLength(1)
    expect(logged[0]).toContain('did not say that it succeeded')
    for (const secret of [...PRIVATE, 'one-time'])
      expect(logged[0]).not.toContain(secret)
  })

  it.each<[Mode, string]>([
    ['result-error', 'Your feedback was not submitted'],
    ['status-error', 'Your feedback was not submitted'],
    ['refused', 'Your feedback was not submitted'],
    ['broken', 'We could not confirm that your feedback was received'],
    ['lost-reply', 'We could not confirm that your feedback was received'],
    ['elsewhere', 'We could not confirm that your feedback was received'],
    ['temporary', 'We could not confirm that your feedback was received'],
    ['twice', 'We could not confirm that your feedback was received'],
    ['network', 'We could not confirm that your feedback was received'],
    ['silent', 'We could not confirm that your feedback was received'],
    ['silent-reply', 'We could not confirm that your feedback was received'],
  ])('says so and keeps the answers: %s', async (mode, heading) => {
    // The website allows 30 seconds. The test does not wait that long.
    const timeout = AbortSignal.timeout.bind(AbortSignal)
    const asked = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation((ms) => timeout(ms === 30_000 ? 500 : ms))
    script.mode = mode
    const answer = await submit(answers())

    expect(asked).toHaveBeenCalledWith(30_000)
    asked.mockRestore()
    expect(answer.status).toBe(502)
    expect(answer.text).toContain(heading)
    expect(answer.text).toContain('value="Zed Quillson"')
    expect(answer.text).toContain('Secretsecond lectures ran over.</textarea>')
    // Posted once: never retried, and the redirect is not posted to.
    expect(script.posts()).toHaveLength(1)
    expect(script.requests.length).toBeLessThanOrEqual(2)
    expect(logged).toHaveLength(1)
    for (const secret of [...PRIVATE, 'one-time'])
      expect(logged[0]).not.toContain(secret)

    // The visitor can send it again.
    script.mode = 'success'
    expect((await submit(answers())).status).toBe(303)
  })
})

describe('validation', () => {
  const describeName =
    'Describe your feedback regarding course content (feel free to elaborate on the choices above).'
  const LETTERS = 'Start with a letter, and use only letters'

  it.each<[string, string | Array<string>, string, string]>([
    ['Name', '', 'name', 'Please answer this question.'],
    ['Name', '   ', 'name', LETTERS],
    ['Name', '=A1', 'name', LETTERS],
    ['Name', '-Zed', 'name', LETTERS],
    ['Name', 'Zed <b>', 'name', LETTERS],
    ['Name', 'a'.repeat(51), 'name', 'Use at most 50 characters.'],
    ['Instructor Name', 'R2', 'instructor', LETTERS],
    ['Course Code and Name', '=CPS', 'course', 'Start with a letter or number'],
    ['Course Code and Name', '+1', 'course', 'Start with a letter or number'],
    ['Email Address', 'zed', 'email', 'Enter an email address'],
    ['Email Address', 'a b@example.com', 'email', 'Enter an email address'],
    ['TMU Email', 'zed@gmail.com', 'tmu_email', 'ending in @torontomu.ca'],
    ['TMU Email', 'zed@TorontoMU.ca', 'tmu_email', 'in lower case'],
    ['Date of Submission', '28/12/2026', 'date', 'Enter a date.'],
    ['Date of Submission', '2026-02-30', 'date', 'Enter a date.'],
    ['Program', 'Alchemy', 'program', 'Please select an option.'],
    [' [Grading of the assessments were fair]', 'Maybe', 'assessment_4', 'sel'],
    [
      describeName,
      ['fine', ''],
      'describe_content',
      'Please answer this question.',
    ],
    [
      describeName,
      ['x'.repeat(501), 'fine'],
      'describe_assessment',
      'Use at most 500 characters.',
    ],
  ])('rejects %j %j', async (name, value, id, error) => {
    const answer = await submit(answers({ [name]: value }))

    expect(answer.status).toBe(422)
    expect(answer.text).toContain(`href="#f_${id}"`)
    expect(answer.text).toContain(`id="f_${id}"`)
    expect(answer.text).toContain(error)
    expect(count(answer.text, 'href="#f_')).toBe(1)
    expect(script.requests).toHaveLength(0)
  })

  it('accepts what the browser accepts', async () => {
    const answer = await submit(
      answers({
        Name: ' Zed',
        'Email Address': '  a.b+c@localhost  ',
        [describeName]: [' ', 'x'.repeat(500)],
      }),
    )

    expect(answer.status).toBe(303)
    // A browser drops the spaces around an email address.
    expect(await received()).toContainEqual([
      'Email Address',
      'a.b+c@localhost',
    ])
  })

  it.each([
    ['Name', 'Zoë'],
    ['Name', "Siobhán O'Brien-Smith"],
    ['Name', 'D’Arcy (Dee) St. John'],
    ['Name', '李小龍'],
    ['Instructor Name', 'Dr. Ağa Núñez'],
    ['Course Code and Name', 'CPS-109'],
    ['Course Code and Name', 'CPS 109: C++ & C#, Intro/Lab (2)'],
  ])('sends %j %j as typed', async (name, value) => {
    expect((await submit(answers({ [name]: value }))).status).toBe(303)
    expect(await received()).toContainEqual([name, value])
  })

  it('names every required question of an empty form', async () => {
    const answer = await submit([])

    expect(answer.status).toBe(422)
    const required = fixture.controls.filter(
      (one, n, all) =>
        one.required && (one.type !== 'radio' || all[n - 1]?.name !== one.name),
    )
    expect(count(answer.text, 'href="#f_')).toBe(required.length)
    expect(answer.text).toContain('<title>Error: Academic Feedback Form')
    expect(answer.text).toContain('(Course Content and Delivery): Please')
  })

  it('keeps every choice and every box, each in its own place', async () => {
    const pairs = answers(
      {
        Name: 'Zoë 2',
        Program: 'Chemistry',
        ' [Assessments reflected course content]': 'Neutral',
        'Do you have additional feedback concerning course content and delivery?':
          'Yes',
      },
      [' [Grades were provided with useful feedback]'],
    )
    const answer = await submit(pairs)

    expect(answer.status).toBe(422)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    const rendered = controls(answer.text)
    const chosen = rendered
      .filter((one) => one.checked !== undefined)
      .map((one) => [one.name, one.value])
    const typed = rendered
      .filter((one) => one.tag === 'input' && one.type !== 'radio')
      .map((one) => [one.name, one.value])
    const boxes = [
      ...answer.text.matchAll(/<textarea[^>]*>\n([^<]*)<\/textarea>/g),
    ].map(([, text]) => decode(text))
    const radios = new Set(
      fixture.controls.filter((c) => c.type === 'radio').map((c) => c.name),
    )
    expect(chosen).toEqual(pairs.filter(([name]) => radios.has(name)))
    const others = pairs.filter(([name]) => !radios.has(name))
    expect(typed).toEqual(others.slice(0, typed.length))
    expect(boxes).toEqual(others.slice(typed.length).map(([, value]) => value))
    expect(boxes).toHaveLength(6)
  })

  it.each([
    ['an unknown field', [['cc', 'x@example.com']] as Pairs],
    ['a second name', [['Name', 'Again']] as Pairs],
    ['a second choice', [['Program', 'Chemistry']] as Pairs],
  ])('refuses %s', async (_, extra) => {
    const answer = await submit([...answers(), ...extra])

    expect(answer.status).toBe(400)
    expect(answer.text).toContain('Your feedback was not submitted')
    expect(script.requests).toHaveLength(0)
  })

  it('refuses other kinds of body, and huge ones', async () => {
    const huge = await submit(answers({ Name: 'a'.repeat(200_000) }))
    const json = await submit(answers(), {
      'Content-Type': 'application/json',
    })

    expect([huge.status, json.status]).toEqual([413, 415])
    expect(huge.headers.get('cache-control')).toBe('no-store')
    expect(script.requests).toHaveLength(0)
  })
})

describe('protection', () => {
  it.each<[string, Record<string, string>]>([
    ['another site', { 'Sec-Fetch-Site': 'cross-site' }],
    [
      'another origin',
      { 'Sec-Fetch-Site': '', Origin: 'https://evil.example' },
    ],
  ])('refuses a post from %s', async (_, headers) => {
    const answer = await submit(answers(), headers)

    expect(answer.status).toBe(403)
    expect(script.requests).toHaveLength(0)
  })

  it('limits each visitor, apart from the contact form', async () => {
    const from = { 'X-Forwarded-For': '203.0.113.1' }
    const feedback = (course: string) =>
      submit(answers({ 'Course Code and Name': course }), from)
    for (let n = 1; n <= 5; n += 1)
      expect((await feedback(`Number ${n}`)).status).toBe(303)

    const limited = await feedback('Number 6')
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('600')
    expect(limited.text).toContain('try again in 10 minutes')
    expect(limited.text).toContain('value="Number 6"')
    expect(script.posts()).toHaveLength(5)

    // Using up one form leaves the other.
    for (let n = 1; n <= 5; n += 1)
      expect(
        (await post(website, { ...FIELDS, subject: `Also ${n}` }, from)).status,
      ).toBe(303)
  })

  it('never logs answers, names, or addresses', async () => {
    const from = { 'X-Forwarded-For': '203.0.113.9' }
    await submit(answers(), from)
    await submit(answers({ Name: 'Zed 9' }), from)
    script.mode = 'broken'
    await submit(answers({ 'Instructor Name': 'Zed Other' }), from)

    for (const secret of PRIVATE) expect(logged.join()).not.toContain(secret)
  })
})
