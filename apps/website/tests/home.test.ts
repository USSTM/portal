// Home and the `events` tag over HTTP. The clock only moves forwards, so that
// each step also outlives the minute for which answers are cached.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  count,
  fakeClub,
  fakeClubName,
  fakeEvent,
  startPortal,
  startWebsite,
} from './servers'

let portal: Awaited<ReturnType<typeof startPortal>>
let website: Awaited<ReturnType<typeof startWebsite>>

const at = (time: string) => vi.setSystemTime(new Date(time))
const later = (seconds = 61) => vi.setSystemTime(Date.now() + seconds * 1000)

const body = `Before the first heading.

## What is USSTM?

We represent science students.

## Questions

Can't find your answer? [Contact us](/contact).

{% question title="How is USSTM funded?" %}
Mainly through **membership fees**.
{% /question %}

## Land acknowledgement

Fixture text.`

const home = (text: string) =>
  portal.pages.set('home', { title: 'Home', body: text })

/** The part of a page from `start` to the next `end`. */
function between(text: string, start: string, end: string) {
  const from = text.indexOf(start)
  expect(from).toBeGreaterThan(-1)
  return text.slice(from, text.indexOf(end, from))
}

const week = async () =>
  between((await website.get('/')).text, 'id="home_week"', '</section>')

const events = [
  fakeEvent(
    'long-past',
    '2026-09-10T12:00:00-04:00',
    '2026-09-10T13:00:00-04:00',
  ),
  fakeEvent('beach', '2026-10-05T16:00:00-04:00', '2026-10-05T20:00:00-04:00', {
    title: 'Beach <Night>',
    location: 'Sugar Beach',
    description:
      'First line.\nSecond <script>alert(1)</script> https://example.com/rsvp. javascript:alert(2)',
    owningClub: fakeClubName('Math Course Union'),
    organizingClubs: [fakeClubName('VIRO')],
  }),
  fakeEvent('cpr', '2026-10-06T14:30:00-04:00', '2026-10-13T18:00:00-04:00', {
    title: 'CPR Training',
  }),
  fakeEvent('lab', '2026-11-02T12:00:00-05:00', '2026-11-02T13:00:00-05:00'),
]

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  at('2026-10-05T09:00:00-04:00')
  portal = await startPortal()
  portal.events = events
  portal.clubs = [
    ...Array.from({ length: 9 }, (_, index) => fakeClub(`Club ${index + 1}`)),
    fakeClub('Photos', '/logos/photos.webp'),
  ]
  home(body)
  portal.pages.set('events', {
    title: 'Events',
    description: 'Everything on.',
    body: '{% events /%}\n\n## New here?\n\nAbout orientation.',
  })
  website = await startWebsite(portal.url)
})

afterAll(() => {
  website.stop()
  portal.stop()
  vi.useRealTimers()
})

describe('Home', () => {
  it('has its sections in order', async () => {
    const { status, text } = await website.get('/')

    expect(status).toBe(200)
    const order = [
      '<strong>Our motto:</strong>',
      'This week',
      'Before the first heading.',
      'Transparency',
      'Find your people',
      'Going to a conference',
      'How is USSTM funded?',
      'Land acknowledgement',
    ].map((part) => text.indexOf(part))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(order).not.toContain(-1)
    expect(text).not.toContain('student society for everyone')
    expect(text).not.toContain('<script')
  })

  it('renders a question that opens in place', async () => {
    const { text } = await website.get('/')

    expect(text).toContain(
      '<details class="question"><summary>How is USSTM funded?</summary><div><p>Mainly through <strong>membership fees</strong>.</p></div></details>',
    )
  })

  it('shows seven days, with continuing and cross-Club Events', async () => {
    const text = await week()

    expect(count(text, '<h3')).toBe(7)
    expect(text).toContain('<b>Beach &lt;Night&gt;</b>')
    expect(text).toContain('Math Course Union, with VIRO')
    expect(text).toContain(
      'href="/events?view=month&amp;month=2026-10&amp;day=2026-10-05#event-beach"',
    )
    // CPR starts on Tuesday and carries on to Sunday.
    expect(count(text, '<b>CPR Training</b>')).toBe(6)
    expect(count(text, 'continues')).toBe(5)
  })

  it('shows some Clubs, those with logos first', async () => {
    const { text } = await website.get('/')
    const clubs = between(text, '<ul class="clubs">', '</ul>')

    expect(count(clubs, '<li')).toBe(8)
    expect(clubs.indexOf('Photos')).toBeLessThan(clubs.indexOf('Club 1'))
    expect(clubs).toContain('src="/logos/photos.webp" alt=""')
    expect(text).toContain('href="/clubs">See all clubs</a>')
  })

  it.each([
    ['', 'What is USSTM'],
    ['Only words.', 'Only words.'],
    ['## One\n\nSection.', 'Section.'],
  ])('copes with the body %j', async (source, expected) => {
    later()
    home(source)

    const { status, text } = await website.get('/')

    expect(status).toBe(200)
    expect(text).toContain(expected)
    expect(text).toContain('4,000+')
  })

  it('shows the next Event in a quiet week', async () => {
    at('2026-10-20T12:00:00-04:00')

    const text = await week()

    expect(text).toContain('Next up')
    expect(text).toContain('Mon, Nov 2')
    expect(text).toContain('href="/clubs"')
    expect(text).toContain('href="/funding"')
  })

  it('says so when nothing is scheduled', async () => {
    at('2026-11-20T12:00:00-05:00')

    const text = await week()

    expect(text).toContain('Nothing scheduled yet')
    expect(text).toContain('href="/funding"')
  })
})

describe('the events tag', () => {
  it('lists what is running or coming, by month', async () => {
    at('2026-11-30T23:00:00-05:00')
    portal.events = [
      ...events,
      fakeEvent(
        'running',
        '2026-11-30T12:00:00-05:00',
        '2026-12-02T12:00:00-05:00',
      ),
      fakeEvent(
        'winter',
        '2027-01-08T12:00:00-05:00',
        '2027-01-08T13:00:00-05:00',
      ),
    ]

    const { status, text } = await website.get('/events')

    expect(status).toBe(200)
    expect(text).toContain('<h2>November 2026</h2>')
    expect(text).toContain('<h2>January 2027</h2>')
    expect(text).toContain('id="event-running"')
    expect(text).toContain('Nov 30 to Dec 2, 12 pm to 12 pm, KHE 127')
    expect(text).not.toContain('id="event-lab"')
    expect(text).toContain('href="?when=past#events_calendar"')
    // What follows the tag stands apart.
    expect(text).toContain('<section class="band coral">')
  })

  it('keeps past Events reachable, latest first', async () => {
    const { text } = await website.get('/events?when=past')

    expect(text.indexOf('event-lab')).toBeLessThan(
      text.indexOf('event-long-past'),
    )
    expect(text).not.toContain('event-winter')
  })

  it('splits a long past into pages', async () => {
    const before = portal.events
    later()
    portal.events = Array.from({ length: 21 }, (_, index) => {
      const day = String(index + 1).padStart(2, '0')
      return fakeEvent(
        `n${day}`,
        `2026-08-${day}T12:00:00-04:00`,
        `2026-08-${day}T13:00:00-04:00`,
      )
    })

    const first = await website.get('/events?when=past')
    const second = await website.get('/events?when=past&page=2')
    portal.events = before
    later()
    await website.get('/events')

    expect(count(first.text, 'id="event-')).toBe(20)
    expect(first.text).toContain('?when=past&amp;page=2#events_calendar')
    expect(count(second.text, 'id="event-')).toBe(1)
    expect(second.text).toContain('id="event-n01"')
  })

  it('shows descriptions as plain text, linking only web addresses', async () => {
    const { text } = await website.get('/events?when=past')

    expect(text).not.toContain('<script')
    expect(text).toContain(
      'First line.\nSecond &lt;script&gt;alert(1)&lt;/script&gt; <a href="https://example.com/rsvp" rel="nofollow noopener noreferrer">https://example.com/rsvp</a>. javascript:alert(2)',
    )
    expect(text).not.toContain('href="javascript:')
  })

  it('draws a month, with bars and the chosen day', async () => {
    const { text } = await website.get(
      '/events?view=month&month=2026-10&day=2026-10-12',
    )

    expect(text).toContain('<h2>October 2026</h2>')
    expect(text).toContain('class="bar mint from-2 span-6"')
    expect(text).toContain('class="bar mint from-1 span-2 end"')
    expect(text).toContain('<h3>Monday, October 12</h3>')
    expect(text).toContain('<details open>')
    expect(text).toContain('aria-label="Monday, October 12, 1 event"')
    expect(text).toContain('aria-label="Previous month, September 2026"')
    expect(text).toContain(
      `<link rel="canonical" href="https://usstm.example/events">`,
    )
  })

  it('stops at the first and last month with Events', async () => {
    const first = await website.get('/events?view=month&month=2026-09')
    const last = await website.get('/events?view=month&month=2027-01')

    expect(first.text).toContain('<span class="step off">Previous</span>')
    expect(last.text).toContain('<span class="step off">Next</span>')
  })

  it.each([
    'view=month&month=9999-99',
    'view=month&month=2030-01&day=nope',
    'view=%3Cscript%3E&when=%3Cscript%3E&page=-1',
  ])('ignores %s', async (query) => {
    const { status, text } = await website.get(`/events?${query}`)

    expect(status).toBe(200)
    expect(text).not.toContain('<script')
    expect(text).not.toContain('9999')
  })

  it('serves the last copy, sorted as of now', async () => {
    portal.liveFails = true
    at('2026-12-03T12:00:00-05:00')

    const { text } = await website.get('/events')
    portal.liveFails = false

    expect(text).toContain('id="event-winter"')
    expect(text).not.toContain('id="event-running"')
  })

  it('says when there is nothing coming', async () => {
    at('2027-02-01T12:00:00-05:00')

    const { text } = await website.get('/events')

    expect(text).toContain('No upcoming events yet.')
  })
})
