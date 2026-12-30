// The `clubs` and `board` tags over HTTP. The clock only moves forwards, so
// that each step also outlives the minute for which answers are cached.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  count,
  fakeBoardMember,
  fakeClub,
  startPortal,
  startWebsite,
} from './servers'

let portal: Awaited<ReturnType<typeof startPortal>>
let website: Awaited<ReturnType<typeof startWebsite>>

const later = () => vi.setSystemTime(Date.now() + 61_000)
const attack = '"><script>alert(1)</script>'

/** The part of a page from `start` to the next `end`. */
function between(text: string, start: string, end: string) {
  const from = text.indexOf(start)
  expect(from).toBeGreaterThan(-1)
  return text.slice(from, text.indexOf(end, from))
}

const inOrder = (text: string, parts: Array<string>) => {
  const found = parts.map((part) => text.indexOf(part))
  expect(found).not.toContain(-1)
  expect(found).toEqual([...found].sort((a, b) => a - b))
}

/** What is left without quoted values is the elements and their attributes. */
const markup = (text: string) => text.replace(/="[^"]*"/g, '=""')

const clubs = [
  fakeClub('Art Group', '/logos/art.webp', {
    description: 'We paint.',
    instagramUrl: 'https://www.instagram.com/art',
    linkUrl: 'http://art.example/',
    publicEmail: 'hello@art.example',
  }),
  fakeClub('Bio Union', null, { type: 'course_union' }),
  fakeClub('Chem Union', null, { type: 'course_union' }),
  fakeClub('New Club', null, { type: null }),
]

const board = [
  fakeBoardMember('Sample Staffer', { group: 'staff', position: 'Secretary' }),
  fakeBoardMember('First Director'),
  fakeBoardMember('Ada Example', {
    group: 'executive',
    position: 'President',
    publicEmail: 'president@example.com',
  }),
  fakeBoardMember('Second Director', { photoUrl: '/photos/second.webp' }),
]

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  portal = await startPortal()
  portal.clubs = clubs
  portal.boardMembers = board
  portal.pages.set('clubs', {
    title: 'Clubs',
    body: 'Before the list.\n\n{% clubs /%}\n\n## Start your own\n\nHow to.\n\n{% button label="Get the package" href="/a.pdf" /%}',
  })
  portal.pages.set('team', {
    title: 'Team',
    body: '{% board /%}\n\n## Committees\n\nSome of them.\n\n### Finance\n\nBudgets.\n\n### Academics\n\nCrash courses.\n\n{% button label="Ask about joining" href="/contact" /%}\n\n## Past boards\n\nAs text.',
  })
  website = await startWebsite(portal.url)
})

afterAll(() => {
  website.stop()
  portal.stop()
  vi.useRealTimers()
})

describe('the clubs tag', () => {
  it('has course unions, then student groups, then the rest', async () => {
    const { status, text } = await website.get('/clubs')

    expect(status).toBe(200)
    inOrder(text, [
      'Before the list.',
      '<h2>Course unions</h2>',
      'Bio Union',
      'Chem Union',
      '<h2>Student groups</h2>',
      'Art Group',
      '<h2>Other clubs</h2>',
      'New Club',
      'Start your own',
      'Get the package',
    ])
    expect(text).toContain('<section class="band navy">')
    expect(text).not.toContain('On this page')
    expect(text).not.toContain('<script')
  })

  it('shows what a Club has', async () => {
    const { text } = await website.get('/clubs')

    for (const html of [
      'src="/logos/art.webp" alt=""',
      '<p>We paint.</p>',
      '<a href="https://www.instagram.com/art" rel="noopener noreferrer">Instagram<span class="vh"> for Art Group</span></a>',
      '<a href="http://art.example/" rel="noopener noreferrer">Website<span class="vh"> for Art Group</span></a>',
      '<a href="mailto:hello@art.example" rel="noopener noreferrer">Email<span class="vh"> for Art Group</span></a>',
    ])
      expect(text).toContain(html)
  })

  it('leaves out what a Club lacks', async () => {
    const { text } = await website.get('/clubs')
    const row = between(text, '>Bio Union<', '</li>')

    expect(row).not.toMatch(/<a |<p>|links/)
  })

  it('adds no group for untyped Clubs when there are none', async () => {
    later()
    portal.clubs = clubs.slice(0, 2)

    const { text } = await website.get('/clubs')
    portal.clubs = clubs

    expect(text).toContain('Student groups')
    expect(text).not.toContain('Other clubs')
  })

  it('escapes names and drops unsafe links', async () => {
    later()
    portal.clubs = [
      fakeClub(attack, 'javascript:alert(2)', {
        description: attack,
        instagramUrl: 'javascript:alert(3)',
        linkUrl: 'data:text/html,x',
        publicEmail: 'a@b.ca?bcc=other@example.com',
      }),
      fakeClub('Headers', '//evil.example/x.png', {
        linkUrl: '/admin',
        publicEmail: 'a@b.ca?subject=hi',
      }),
    ]

    const { status, text } = await website.get('/clubs')
    portal.clubs = clubs

    expect(status).toBe(200)
    expect(markup(text)).not.toContain('<script')
    expect(text).not.toMatch(/href="(javascript|data):|evil\.example|\/admin/)
    expect(text).not.toContain('bcc=')
    expect(text).toContain('href="mailto:a@b.ca%3Fsubject%3Dhi"')
  })

  it('serves the last copy, then says when there are none', async () => {
    later()
    await website.get('/clubs')
    later()
    portal.liveFails = true

    const stale = await website.get('/clubs')
    portal.liveFails = false
    later()
    portal.clubs = []
    const empty = await website.get('/clubs')
    portal.clubs = clubs

    expect(stale.text).toContain('Chem Union')
    expect(empty.text).toContain('No clubs are listed yet.')
    expect(empty.text).toContain('Start your own')
  })
})

describe('the board tag', () => {
  it('groups people, keeping the order they arrive in', async () => {
    later()

    const { status, text } = await website.get('/team')

    expect(status).toBe(200)
    inOrder(text, [
      '<h2>Executive</h2>',
      'Ada Example',
      '<h2>Directors</h2>',
      'First Director',
      'Second Director',
      '<h2>Staff</h2>',
      'Sample Staffer',
      'Committees',
    ])
    expect(text).not.toContain('<h2>Board members</h2>')
    expect(text).not.toContain('<script')
  })

  it('shows initials or a photo, and any public email', async () => {
    const { text } = await website.get('/team')

    expect(text).toContain(
      '<span class="face" aria-hidden="true">AE</span><b>Ada Example</b><span>President</span><a href="mailto:president@example.com">Email<span class="vh"> Ada Example</span></a>',
    )
    expect(text).toContain(
      '<img src="/photos/second.webp" alt="" loading="lazy">',
    )
    expect(count(text, 'class="face"')).toBe(3)
    expect(count(text, 'href="mailto:')).toBe(1)
  })

  it('sets out the sections after it, `###` headings as a grid', async () => {
    const { text } = await website.get('/team')

    const committees = between(text, 'id="committees"', '</section>')
    inOrder(committees, [
      'Some of them.',
      '<div class="terms">',
      'Finance',
      'Academics',
      'Crash courses.',
      'Ask about joining',
    ])
    // The closing button is not part of the last subsection.
    expect(committees).toMatch(
      /Crash courses\.<\/p><\/div><\/div><div class="prose"><a class="button"/,
    )
    expect(text).toContain('id="past-boards"')
  })

  it('leaves empty groups out, and names the ungrouped', async () => {
    later()
    portal.boardMembers = [
      fakeBoardMember(attack, {
        group: null,
        position: attack,
        photoUrl: 'javascript:alert(1)',
        publicEmail: 'not an address',
      }),
    ]

    const { text } = await website.get('/team')

    expect(text).toContain('<h2>Board members</h2>')
    expect(text).not.toMatch(/<h2>(Executive|Directors|Staff)</)
    expect(markup(text)).not.toContain('<script')
    expect(text).not.toMatch(/(href|src)="(javascript|mailto):/)
  })

  it('serves the last copy, then says when there are none', async () => {
    later()
    portal.boardMembers = board
    await website.get('/team')
    later()
    portal.liveFails = true

    const stale = await website.get('/team')
    portal.liveFails = false
    later()
    portal.boardMembers = []
    const empty = await website.get('/team')

    expect(stale.text).toContain('Ada Example')
    expect(empty.text).toContain('No board members are listed yet.')
    expect(empty.text).toContain('Committees')
  })
})
