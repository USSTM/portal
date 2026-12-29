// The rules behind the lists and the calendar, with the server in a time zone
// far from Toronto.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  byline,
  byMonth,
  dateRange,
  monthLimits,
  monthWeeks,
  past,
  readQuery,
  thisWeek,
  timeRange,
  toEvents,
  upcoming,
} from '../src/lib/events'
import { splitLinks } from '../src/lib/links'
import { dayOf, timeOf } from '../src/lib/toronto'
import { fakeClubName, fakeEvent } from './servers'

beforeAll(() => {
  vi.stubEnv('TZ', 'Pacific/Kiritimati')
})
afterAll(() => {
  vi.unstubAllEnvs()
})

const one = (startAt: string, endAt: string) =>
  toEvents([fakeEvent('e', startAt, endAt)])[0]
const days = (month: string, events: ReturnType<typeof toEvents>) =>
  monthWeeks(events, month).flatMap((week) => week.days)

describe('Toronto time', () => {
  it('does not depend on the server', () => {
    const lateEvening = new Date('2026-10-06T03:30:00Z')
    expect(dayOf(lateEvening)).toBe('2026-10-05')
    expect(timeOf(lateEvening)).toBe('11:30 pm')
  })

  it('follows daylight saving', () => {
    // 4 pm on the days either side of each change.
    for (const instant of [
      '2026-10-31T20:00:00Z',
      '2026-11-01T21:00:00Z',
      '2027-03-13T21:00:00Z',
      '2027-03-14T20:00:00Z',
    ])
      expect(timeOf(new Date(instant))).toBe('4 pm')
  })

  it('names noon and midnight', () => {
    expect(timeRange(one('2026-10-05T16:00:00Z', '2026-10-05T17:00:00Z'))).toBe(
      '12 pm to 1 pm',
    )
    expect(timeOf(new Date('2026-10-05T04:00:00Z'))).toBe('12 am')
  })
})

describe('which days an Event covers', () => {
  it('leaves out the day that begins as it ends', () => {
    const event = one('2026-10-05T22:00:00-04:00', '2026-10-06T00:00:00-04:00')
    expect([event.firstDay, event.lastDay]).toEqual([
      '2026-10-05',
      '2026-10-05',
    ])
    expect(dateRange(event)).toBeNull()
  })

  it('includes the next day after midnight', () => {
    const event = one('2026-10-05T22:00:00-04:00', '2026-10-06T00:30:00-04:00')
    expect(dateRange(event)).toBe('Oct 5 to Oct 6')
  })

  it('counts days across the change of clocks', () => {
    const event = one('2026-10-31T12:00:00-04:00', '2026-11-02T00:00:00-05:00')
    expect([event.firstDay, event.lastDay]).toEqual([
      '2026-10-31',
      '2026-11-01',
    ])
  })

  it('gives the years when they differ', () => {
    const event = one('2026-12-30T12:00:00-05:00', '2027-01-02T12:00:00-05:00')
    expect(dateRange(event)).toBe('Dec 30, 2026 to Jan 2, 2027')
  })
})

describe('upcoming and past', () => {
  const events = toEvents([
    fakeEvent(
      'later',
      '2026-10-09T12:00:00-04:00',
      '2026-10-09T13:00:00-04:00',
    ),
    fakeEvent(
      'running',
      '2026-10-05T12:00:00-04:00',
      '2026-10-07T12:00:00-04:00',
    ),
    fakeEvent('over', '2026-10-05T10:00:00-04:00', '2026-10-05T11:00:00-04:00'),
    fakeEvent('old', '2026-09-01T10:00:00-04:00', '2026-09-01T11:00:00-04:00'),
  ])
  const now = new Date('2026-10-06T12:00:00-04:00')

  it('counts an Event running now as upcoming', () => {
    expect(upcoming(events, now).map(({ id }) => id)).toEqual([
      'running',
      'later',
    ])
    expect(past(events, now).map(({ id }) => id)).toEqual(['over', 'old'])
  })

  it('groups by the month each starts in', () => {
    expect(
      byMonth(past(events, now)).map(({ month, events }) => [
        month,
        events.length,
      ]),
    ).toEqual([
      ['2026-10', 1],
      ['2026-09', 1],
    ])
  })
})

describe('this week', () => {
  const events = toEvents([
    fakeEvent('long', '2026-09-30T12:00:00-04:00', '2026-10-06T12:00:00-04:00'),
  ])

  it('runs from Monday to Sunday in Toronto', () => {
    // Sunday night in Toronto is already Monday in UTC.
    const sunday = thisWeek(events, new Date('2026-10-12T03:00:00Z'))
    expect(sunday.map(({ day }) => day)).toEqual([
      '2026-10-05',
      '2026-10-06',
      '2026-10-07',
      '2026-10-08',
      '2026-10-09',
      '2026-10-10',
      '2026-10-11',
    ])
    expect(sunday.map(({ events }) => events.length)).toEqual([
      1, 1, 0, 0, 0, 0, 0,
    ])
    expect(thisWeek(events, new Date('2026-10-12T04:00:00Z'))[0].day).toBe(
      '2026-10-12',
    )
  })
})

describe('the month grid', () => {
  const events = toEvents([
    fakeEvent('span', '2026-09-29T12:00:00-04:00', '2026-10-14T12:00:00-04:00'),
    fakeEvent('a', '2026-10-07T13:00:00-04:00', '2026-10-07T15:00:00-04:00'),
    fakeEvent('b', '2026-10-07T13:00:00-04:00', '2026-10-07T15:00:00-04:00'),
    fakeEvent('next', '2026-11-01T13:00:00-05:00', '2026-11-01T15:00:00-05:00'),
  ])

  it('starts weeks on Monday and keeps to the month', () => {
    const weeks = monthWeeks(events, '2026-10')
    expect(weeks[0].days.map(({ column }) => column)).toEqual([4, 5, 6, 7])
    expect(weeks.at(-1)!.days.at(-1)!.day).toBe('2026-10-31')
    expect(days('2027-02', events)).toHaveLength(28)
    expect(days('2028-02', events)).toHaveLength(29)
  })

  it('draws a bar in each week, marking where it carries on and ends', () => {
    const bars = monthWeeks(events, '2026-10').map((week) =>
      week.bars.find(({ event }) => event.id === 'span'),
    )
    expect(
      bars.map(
        (bar) =>
          bar && [bar.day, bar.column, bar.span, bar.continues, bar.ends],
      ),
    ).toEqual([
      ['2026-10-01', 4, 4, true, false],
      ['2026-10-05', 1, 7, true, false],
      ['2026-10-12', 1, 3, true, true],
      undefined,
      undefined,
    ])
  })

  it('puts longer bars first and keeps overlapping Events', () => {
    const week = monthWeeks(events, '2026-10')[1]
    expect(week.bars.map(({ event }) => event.id)).toEqual(['span', 'a', 'b'])
    expect(week.days[2].events).toHaveLength(3)
  })

  it('reaches from the first Event to the last, within two years', () => {
    const now = new Date('2026-10-05T12:00:00-04:00')
    expect(monthLimits(events, now)).toEqual({
      first: '2026-09',
      last: '2026-11',
    })
    expect(monthLimits([], now)).toEqual({
      first: '2026-10',
      last: '2026-10',
    })
    const far = toEvents([
      fakeEvent('x', '1990-01-01T12:00:00Z', '1990-01-01T13:00:00Z'),
      fakeEvent('y', '2090-01-01T12:00:00Z', '2090-01-01T13:00:00Z'),
    ])
    expect(monthLimits(far, now)).toEqual({
      first: '2024-10',
      last: '2028-10',
    })
  })
})

describe('the address', () => {
  const now = new Date('2026-10-05T12:00:00-04:00')
  const events = toEvents([
    fakeEvent('a', '2026-09-02T12:00:00-04:00', '2026-09-02T13:00:00-04:00'),
    fakeEvent('b', '2026-10-07T12:00:00-04:00', '2026-10-07T13:00:00-04:00'),
    fakeEvent('c', '2026-11-20T12:00:00-05:00', '2026-11-20T13:00:00-05:00'),
  ])
  const read = (query: string) =>
    readQuery(new URLSearchParams(query), events, now)

  it('chooses the view, month, and day', () => {
    expect(read('view=month')).toEqual({
      view: 'month',
      month: '2026-10',
      day: '2026-10-07',
    })
    expect(read('view=month&month=2026-11')).toMatchObject({
      day: '2026-11-20',
    })
    expect(read('view=month&month=2026-09&day=2026-09-30')).toMatchObject({
      day: '2026-09-30',
    })
    expect(read('when=past')).toEqual({ view: 'list', past: true, page: 1 })
  })

  it.each([
    'view=grid',
    'view=MONTH',
    'when=future',
    'page=9',
    'when=past&page=9',
    'when=past&page=0',
    'when=past&page=1e3',
  ])('ignores %s', (query) => {
    expect(read(query)).toMatchObject({ view: 'list', page: 1 })
  })

  it.each([
    'month=2026-08',
    'month=2026-12',
    'month=2026-13',
    'month=2026-1',
    'month=../etc',
    'day=2026-02-30',
    'day=2026-11-20',
    'day=<script>',
  ])('ignores %s in the calendar', (query) => {
    expect(read(`view=month&${query}`)).toEqual({
      view: 'month',
      month: '2026-10',
      day: '2026-10-07',
    })
  })

  it('has no day to choose in an empty month', () => {
    expect(readQuery(new URLSearchParams('view=month'), [], now)).toMatchObject(
      { day: null },
    )
  })
})

describe('Clubs', () => {
  it('names the host and the Clubs taking part', () => {
    const [event] = toEvents([
      fakeEvent('e', '2026-10-05T12:00:00Z', '2026-10-05T13:00:00Z', {
        owningClub: fakeClubName('Math Course Union'),
        organizingClubs: ['Math Course Union', 'ArtSci', 'VIRO'].map(
          fakeClubName,
        ),
      }),
    ])
    expect(byline(event)).toBe('Math Course Union, with ArtSci and VIRO')
  })
})

describe('web addresses in descriptions', () => {
  it('links only http and https, without the punctuation after', () => {
    expect(
      splitLinks(
        'See (https://a.ca/x?y=1). Not javascript:alert(1) or ftp://a',
      ).filter(({ href }) => href),
    ).toEqual([{ text: 'https://a.ca/x?y=1', href: 'https://a.ca/x?y=1' }])
    expect(splitLinks('https://')).toEqual([{ text: 'https://', href: null }])
  })
})
